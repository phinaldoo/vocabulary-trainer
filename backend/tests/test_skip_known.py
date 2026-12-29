import uuid

import pytest
from httpx import ASGITransport, AsyncClient
from learner_fixtures import make_deck
from test_api_workflows import _mutation_headers, _register, _settings

from app.main import create_app


@pytest.mark.asyncio
async def test_study_filters_by_the_current_learners_review_history():
    app = create_app(_settings())
    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client,
        AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as other,
    ):
        await _register(client, "skip-known@example.com")
        await _register(other, "another-learner@example.com")
        deck, sections, cards = await make_deck(app, count=4)
        known_then_missed, known_in_reverse, missed_only, new = [str(card.id) for card in cards]
        path = "/api/v1/study-sessions"
        headers = _mutation_headers(client)
        config = {
            "deck_id": str(deck.id),
            "input_mode": "reveal",
            "direction": "forward",
            "selection_mode": "random",
            "limit": 4,
        }

        async def start(**options):
            response = await client.post(path, headers=headers, json={**config, **options})
            assert response.status_code == 200, response.text
            return response.json()

        async def review(session, card_id, answer):
            item = next(card for card in session["cards"] if card["card_id"] == card_id)
            session_path = f"{path}/{session['id']}"
            if answer["type"] == "typing":
                checked = await client.post(
                    f"{session_path}/check",
                    headers=headers,
                    json={"item_id": item["item_id"], "answer": answer["answer"]},
                )
                assert checked.status_code == 200 and checked.json()["correct"]
            else:
                revealed = await client.post(
                    f"{session_path}/items/{item['item_id']}/reveal", headers=headers,
                )
                assert revealed.status_code == 200, revealed.text
            saved = await client.post(
                f"{session_path}/reviews",
                headers=headers,
                json={
                    "idempotency_key": str(uuid.uuid4()),
                    "item_id": item["item_id"],
                    "base_version": item["state_version"],
                    "response": answer,
                },
            )
            assert saved.status_code == 200, saved.text

        await review(await start(input_mode="typing"), known_then_missed, {
            "type": "typing", "answer": cards[0].back_text, "rating": 2,
        })
        await review(await start(direction="reverse"), known_in_reverse, {
            "type": "self_assessment", "known": True,
        })
        forward = await start()
        for card_id in (known_then_missed, missed_only):
            await review(forward, card_id, {"type": "self_assessment", "known": False})

        for mode in ("scheduled", "random", "adaptive", "mistakes"):
            filtered = await start(selection_mode=mode, skip_known=True)
            expected = {missed_only} if mode == "mistakes" else {missed_only, new}
            assert {item["card_id"] for item in filtered["cards"]} == expected

        for mode, direction in (
            ("scheduled", "forward"),
            ("random", "reverse"),
            ("adaptive", "mixed"),
        ):
            filtered = await start(selection_mode=mode, direction=direction, new_only=True)
            assert [item["card_id"] for item in filtered["cards"]] == [new]

        unfiltered = await start()
        assert {item["card_id"] for item in unfiltered["cards"]} == {
            known_then_missed, known_in_reverse, missed_only, new,
        }
        known_section = {**config, "section_id": str(sections[1].id), "skip_known": True}
        empty = await client.post(path, headers=headers, json=known_section)
        assert empty.status_code == 409 and empty.json()["error"]["code"] == "all_cards_known"
        other_session = await other.post(path, headers=_mutation_headers(other), json=known_section)
        assert other_session.status_code == 200, other_session.text
        assert [item["card_id"] for item in other_session.json()["cards"]] == [known_in_reverse]

        missed_section = {**config, "section_id": str(sections[2].id), "new_only": True}
        empty = await client.post(path, headers=headers, json=missed_section)
        assert empty.status_code == 409 and empty.json()["error"]["code"] == "no_new_cards"
        other_session = await other.post(
            path, headers=_mutation_headers(other), json=missed_section,
        )
        assert other_session.status_code == 200, other_session.text
        assert [item["card_id"] for item in other_session.json()["cards"]] == [missed_only]
