import copy

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from test_api_workflows import _mutation_headers, _register, _settings

from app.main import create_app
from app.models import Card, Section
from app.schemas import DeckManifest
from app.services.catalogue import card_sort_orders


def _card(key: str, section: str | None, order: int) -> dict[str, object]:
    return {
        "id": key,
        "section": section,
        "order": order,
        "front": {"text": f"front {key}", "answers": []},
        "back": {"text": f"back {key}", "answers": []},
    }


def _manifest(*cards: dict[str, object], version: int = 1) -> dict[str, object]:
    side = {"label": "Side", "language": "zxx", "matcher": "generic-v1"}
    return {
        "schemaVersion": 1,
        "id": "multisection",
        "version": version,
        "title": "Multi-section test",
        "front": side,
        "back": side,
        # Listed out of order on purpose: the order value decides, not the position.
        "sections": [
            {"id": "section-2", "title": "Section 2", "order": 2},
            {"id": "section-1", "title": "Section 1", "order": 1},
        ],
        "cards": list(cards),
    }


def _orders(*cards: dict[str, object]) -> dict[str, int]:
    return card_sort_orders(DeckManifest.model_validate(_manifest(*cards)))


def test_deck_wide_unique_orders_are_stored_as_written() -> None:
    # Deliberately not grouped by section: existing decks must not be renumbered.
    orders = _orders(_card("a", "section-2", 3), _card("b", "section-1", 10), _card("c", None, 1))
    assert orders == {"a": 3, "b": 10, "c": 1}


def test_orders_restarting_per_section_become_deck_positions() -> None:
    assert _orders(
        _card("loose", None, 1),
        _card("2a", "section-2", 1),
        _card("1b", "section-1", 5),
        _card("1a", "section-1", 1),
    ) == {"1a": 1, "1b": 2, "2a": 3, "loose": 4}


@pytest.fixture
async def admin():
    app = create_app(_settings())
    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client,
    ):
        await _register(client, "import@example.com")
        yield app, client


async def _import(client: AsyncClient, manifest: dict[str, object]):
    return await client.post(
        "/api/v1/admin/import", headers=_mutation_headers(client), json=manifest
    )


async def _active_cards(app) -> list[tuple[str, str, int]]:
    async with app.state.session_factory() as db:
        rows = await db.execute(
            select(Card.stable_key, Section.stable_key, Card.sort_order)
            .join(Section, Card.section_id == Section.id)
            .where(Card.active.is_(True))
            .order_by(Card.sort_order)
        )
        return [tuple(row) for row in rows]


async def test_import_accepts_and_updates_per_section_numbering(admin) -> None:
    app, client = admin
    manifest = _manifest(_card("card-1", "section-1", 1), _card("card-2", "section-2", 1))
    created = await _import(client, manifest)
    assert created.status_code == 200, created.text
    assert created.json()["created_sections"] == 2
    assert created.json()["created_cards"] == 2
    assert await _active_cards(app) == [("card-1", "section-1", 1), ("card-2", "section-2", 2)]

    repeated = await _import(client, manifest)
    assert repeated.json()["unchanged"] is True

    updated = copy.deepcopy(manifest)
    updated["version"] = 2
    updated["cards"].append(_card("card-3", "section-1", 2))  # type: ignore[attr-defined]
    response = await _import(client, updated)
    assert response.status_code == 200, response.text
    assert (response.json()["created_cards"], response.json()["updated_cards"]) == (1, 2)
    assert await _active_cards(app) == [
        ("card-1", "section-1", 1),
        ("card-3", "section-1", 2),
        ("card-2", "section-2", 3),
    ]


@pytest.mark.parametrize(
    ("section", "place"),
    [("section-1", "section section-1"), (None, "the cards without a section")],
)
async def test_import_names_cards_sharing_an_order(admin, section, place) -> None:
    _, client = admin
    response = await _import(client, _manifest(_card("a", section, 1), _card("b", section, 1)))
    assert response.status_code == 422
    assert response.json()["error"]["details"] == [f"Cards a and b both use order 1 in {place}"]


async def test_validation_details_locate_fields_without_echoing_values(admin) -> None:
    _, client = admin
    manifest = _manifest(_card("a", "section-1", 1))
    manifest["cards"][0]["order"] = "secret-value"  # type: ignore[index]
    response = await _import(client, manifest)
    assert response.status_code == 422
    (detail,) = response.json()["error"]["details"]
    assert detail.startswith("cards[0].order: ")
    assert "secret-value" not in response.text
