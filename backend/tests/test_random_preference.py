import random

import pytest
from httpx import ASGITransport, AsyncClient
from learner_fixtures import make_deck
from sqlalchemy import select
from test_api_workflows import _mutation_headers, _register, _settings

from app.main import create_app
from app.models import Card, Section


@pytest.mark.asyncio
async def test_random_samples_all_97_chapters_and_persists_the_selection(monkeypatch):
    monkeypatch.setattr("app.services.study.random", random.Random(9731))
    app = create_app(_settings())
    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client,
    ):
        await _register(client, "random-preference@example.com")
        deck, sections, _ = await make_deck(app, count=97)
        async with app.state.session_factory() as db:
            extra = [
                Section(deck_id=deck.id, stable_key=str(i), title=f"Chapter {i}", sort_order=i)
                for i in range(4, 98)
            ]
            db.add_all(extra)
            await db.flush()
            all_sections = [*sections, *extra]
            cards = list(await db.scalars(select(Card).order_by(Card.sort_order)))
            for card, section in zip(cards, all_sections, strict=True):
                card.section_id = section.id
            await db.commit()
        headers = _mutation_headers(client)
        started = await client.post(
            "/api/v1/study-sessions",
            headers=headers,
            json={
                "deck_id": str(deck.id),
                "input_mode": "typing",
                "direction": "mixed",
                "selection_mode": "random",
                "section_ids": [],
                "limit": 50,
            },
        )
        assert started.status_code == 200, started.text
        session = started.json()
        order = {str(card.id): card.sort_order for card in cards}
        selected = [order[item["card_id"]] for item in session["cards"]]
        assert len(set(selected)) == 50
        assert max(selected) > 90 and min(selected) < 10
        assert selected != sorted(selected)
        resumed = (await client.get(f"/api/v1/study-sessions/{session['id']}")).json()
        assert resumed["cards"] == session["cards"]
        assert (await client.get("/api/v1/auth/me")).json()["selection_mode"] == "random"
        settings = {"daily_goal": 12, "input_mode": "typing", "direction": "forward"}
        legacy_update = await client.patch(
            "/api/v1/account/settings", headers=headers, json=settings
        )
        assert legacy_update.status_code == 200, legacy_update.text
        assert legacy_update.json()["selection_mode"] == "random"
        saved = await client.patch(
            "/api/v1/account/settings",
            headers=headers,
            json={**settings, "selection_mode": "adaptive"},
        )
        assert saved.json()["selection_mode"] == "adaptive"
        assert (await client.get("/api/v1/auth/me")).json()["selection_mode"] == "adaptive"


@pytest.mark.asyncio
async def test_remember_deck_before_practice_and_start_large_sessions():
    app = create_app(_settings())
    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client,
    ):
        await _register(client, "long-session@example.com")
        first, sections, _ = await make_deck(app)
        deck, _, _ = await make_deck(app, slug="second-deck", count=500)
        headers = _mutation_headers(client)
        await client.patch("/api/v1/account/settings", headers=headers, json={
            "daily_goal": 12, "input_mode": "reveal", "direction": "reverse",
            "selected_deck_id": str(first.id), "selected_section_id": str(sections[0].id),
        })
        saved = await client.put(f"/api/v1/account/selected-deck/{deck.id}", headers=headers)
        assert saved.status_code == 200, saved.text
        profile = (await client.get("/api/v1/auth/me")).json()
        assert profile["selected_deck_id"] == str(deck.id)
        assert profile["selected_section_id"] is None
        assert profile["selected_section_ids"] == []
        assert profile["direction"] == "reverse"
        payload = {"deck_id": str(deck.id), "input_mode": "reveal", "direction": "mixed"}
        for limit in (100, 250, 500):
            response = await client.post("/api/v1/study-sessions", headers=headers,
                                         json={**payload, "limit": limit})
            assert response.status_code == 200, response.text
            assert len({card["card_id"] for card in response.json()["cards"]}) == limit
        rejected = await client.post("/api/v1/study-sessions", headers=headers,
                                     json={**payload, "limit": 501})
        assert rejected.status_code == 422
