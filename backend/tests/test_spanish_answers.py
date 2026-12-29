import uuid

import pytest
from httpx import ASGITransport, AsyncClient
from learner_fixtures import make_deck
from test_api_workflows import _mutation_headers, _register, _settings

from app.main import create_app
from app.services.answer_matcher import match_card_answer


@pytest.mark.parametrize(
    ("answer", "expected", "language", "correct"),
    [
        ("hola", "¡Hola!", "es", True),
        ("¡Hola!", "hola", "es", True),
        ("COMO estás", "¿Cómo estás?", "es-MX", True),
        ("pinguino", "pingüino", "ES", True),
        ("adios", "¡Adio\u0301s!", "es-419", True),
        ("ano", "año", "es", False),
        ("comó estás", "¿Cómo estás?", "es", False),
        ("holaa", "¡Hola!", "es", False),
        ("estas como", "¿Cómo estás?", "es", False),
        ("¡!", "¡Hola!", "es", False),
        ("cafe", "café", "fr", False),
        ("cafe", "café", "est", False),
    ],
)
def test_generic_matches_by_answer_language(answer, expected, language, correct):
    result = match_card_answer(
        answer, expected, [], matcher_profile="generic-v1", answer_language=language
    )
    assert result.correct is correct


def test_spanish_alternatives_prefer_exact_spelling():
    result = match_card_answer(
        "adios", "hasta luego", ["¡Adiós!"], matcher_profile="generic-v1", answer_language="es"
    )
    assert result.correct and result.omitted_accents
    assert result.matched_variant == "¡Adiós!"
    exact = match_card_answer(
        "si", "sí", ["si"], matcher_profile="generic-v1", answer_language="es"
    )
    assert exact.correct and not exact.omitted_accents
    assert exact.matched_variant == "si"


async def test_spanish_check_and_review_use_the_frozen_answer_language():
    app = create_app(_settings())
    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client,
    ):
        await _register(client, "spanish@example.com")
        headers = _mutation_headers(client)
        deck, _, cards = await make_deck(app, count=1)
        async with app.state.session_factory() as db:
            deck.front_language = "es-MX"
            cards[0].front_text = "¿Cómo estás?"
            db.add_all([deck, cards[0]])
            await db.commit()
        started = await client.post(
            "/api/v1/study-sessions",
            headers=headers,
            json={
                "deck_id": str(deck.id),
                "direction": "reverse",
                "input_mode": "typing",
                "limit": 1,
            },
        )
        assert started.status_code == 200, started.text
        session = started.json()
        item = session["cards"][0]
        assert item["answer_language"] == "es-MX"
        async with app.state.session_factory() as db:
            deck.front_language = "fr"
            db.add(deck)
            await db.commit()

        url = f"/api/v1/study-sessions/{session['id']}"
        checked = await client.post(
            f"{url}/check",
            headers=headers,
            json={"item_id": item["item_id"], "answer": "como estas"},
        )
        saved = await client.post(
            f"{url}/reviews",
            headers=headers,
            json={
                "idempotency_key": str(uuid.uuid4()),
                "item_id": item["item_id"],
                "base_version": item["state_version"],
                "response": {"type": "typing", "answer": "como estas", "rating": 2},
            },
        )
        for response in (checked, saved):
            assert response.status_code == 200, response.text
            assert response.json()["correct"] is True
            assert response.json()["match_kind"] == "omitted_accents"
            assert response.json()["solution"] == "¿Cómo estás?"
        assert saved.json()["effective_rating"] == 2
        assert saved.json()["correct_reviewed"] == 1
