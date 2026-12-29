from __future__ import annotations

import random
import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.deck_kinds import deck_kind
from app.errors import ApiError
from app.models import (
    Card,
    Deck,
    ReviewEvent,
    Section,
    StudySession,
    StudySessionItem,
    User,
    UserCardPreference,
    UserCardProgress,
)
from app.schemas import StudyCard, StudySessionCreate, StudySessionPublic


async def lock_learning_state(db: AsyncSession, user_id: uuid.UUID) -> None:
    """Serialize reset, session creation and reviews for a learner on PostgreSQL."""
    await db.scalar(select(User.id).where(User.id == user_id).with_for_update())


def direction_for(card: Card, setting: str) -> str:
    if setting != "mixed":
        return setting
    return "forward" if card.sort_order % 2 else "reverse"


def side_snapshot(card: Card, deck: Deck, direction: str) -> dict[str, object]:
    if direction == "forward":
        return {
            "prompt": card.front_text,
            "solution": card.back_text,
            "accepted_answers": card.back_answers,
            "prompt_language": deck.front_language,
            "answer_language": deck.back_language,
            "matcher_profile": deck.back_matcher,
        }
    return {
        "prompt": card.back_text,
        "solution": card.front_text,
        "accepted_answers": card.front_answers,
        "prompt_language": deck.back_language,
        "answer_language": deck.front_language,
        "matcher_profile": deck.front_matcher,
    }


def adaptive_weight(progress: UserCardProgress | None) -> float:
    """Favor unknown/hard cards; successful repetition lowers, never removes, probability."""
    if progress is None:
        return 4.0
    if progress.last_rating == 0:
        return 8.0
    if progress.last_rating == 1:
        return 6.0
    return max(0.25, 4.0 / (1 + progress.repetitions))


def random_selection(
    cards: list[Card],
    progress_map: dict[tuple[uuid.UUID, str], UserCardProgress],
    payload: StudySessionCreate,
    difficulties: dict[uuid.UUID, str] | None = None,
) -> list[tuple[Card, str, int]]:
    if payload.selection_mode == "random":
        selected = []
        for card in random.sample(cards, min(payload.limit, len(cards))):
            direction = (
                random.choice(["forward", "reverse"])
                if payload.direction == "mixed" else payload.direction
            )
            progress = progress_map.get((card.id, direction))
            selected.append((card, direction, progress.version if progress else 0))
        return selected

    # An exponential race samples without replacement in weighted random order.
    # In mixed mode, average both directions for card selection, then favor the
    # weaker direction. Each vocabulary appears at most once in a session.
    candidates = []
    for card in cards:
        directions = ["forward", "reverse"] if payload.direction == "mixed" else [payload.direction]
        weights = [
            adaptive_weight(progress_map.get((card.id, direction)))
            if payload.selection_mode == "adaptive"
            else 1.0
            for direction in directions
        ]
        if payload.selection_mode == "adaptive":
            multiplier = {"easy": 0.5, "normal": 1.0, "hard": 2.0}.get(
                (difficulties or {}).get(card.id, "auto"), 1.0,
            )
            weights = [weight * multiplier for weight in weights]
        direction = random.choices(directions, weights=weights, k=1)[0]
        progress = progress_map.get((card.id, direction))
        priority = random.expovariate(sum(weights) / len(weights))
        candidates.append((priority, card, direction, progress.version if progress else 0))
    candidates.sort(key=lambda candidate: candidate[0])
    return [
        (card, direction, version) for _, card, direction, version in candidates[: payload.limit]
    ]


async def create_study_session(
    db: AsyncSession,
    user: User,
    payload: StudySessionCreate,
) -> StudySessionPublic:
    await lock_learning_state(db, user.id)
    await db.refresh(user)
    deck = await db.scalar(
        select(Deck).where(Deck.id == payload.deck_id, Deck.status == "published")
    )
    if not deck:
        raise ApiError(404, "deck_not_found", "Dieses Deck ist nicht veröffentlicht.")
    section_ids = payload.section_ids or []
    if section_ids:
        valid_ids = set(await db.scalars(
            select(Section.id).where(
                Section.id.in_(section_ids),
                Section.deck_id == deck.id,
                Section.active.is_(True),
            )
        ))
        if valid_ids != set(section_ids):
            raise ApiError(404, "section_not_found", "Dieser Abschnitt gehört nicht zum Deck.")

    card_query = select(Card).where(Card.deck_id == deck.id, Card.active.is_(True))
    if section_ids:
        card_query = card_query.where(Card.section_id.in_(section_ids))
    eligible_cards = card_query
    if payload.new_only:
        previous_progress = select(UserCardProgress.card_id).where(
            UserCardProgress.user_id == user.id,
            UserCardProgress.card_id == Card.id,
        )
        eligible_cards = eligible_cards.where(~previous_progress.exists())
    elif payload.skip_known:
        correct_review = select(ReviewEvent.id).where(
            ReviewEvent.user_id == user.id,
            ReviewEvent.card_id == Card.id,
            ReviewEvent.was_correct.is_(True),
        )
        eligible_cards = eligible_cards.where(~correct_review.exists())
    cards = list((await db.scalars(eligible_cards.order_by(Card.sort_order))).all())
    if not cards:
        if (payload.new_only or payload.skip_known) and await db.scalar(
            card_query.with_only_columns(Card.id).limit(1)
        ):
            if payload.new_only:
                raise ApiError(409, "no_new_cards", "In dieser Auswahl gibt es keine neuen Karten.")
            raise ApiError(
                409,
                "all_cards_known",
                "Du hast alle Karten in dieser Auswahl schon einmal gewusst.",
            )
        raise ApiError(409, "no_cards", "Für diese Auswahl sind keine Karten veröffentlicht.")

    ids = [card.id for card in cards]
    progress = list(
        (
            await db.scalars(
                select(UserCardProgress).where(
                    UserCardProgress.user_id == user.id,
                    UserCardProgress.card_id.in_(ids),
                )
            )
        ).all()
    )
    progress_map = {(row.card_id, row.direction): row for row in progress}
    by_id = {card.id: card for card in cards}
    now = datetime.now(UTC)

    due = [
        row
        for row in progress
        if _aware(row.due_at) <= now
        and (payload.direction == "mixed" or row.direction == payload.direction)
    ]
    due.sort(key=lambda row: _aware(row.due_at))

    selected: list[tuple[Card, str, int]] = []
    selected_keys: set[tuple[uuid.UUID, str]] = set()
    selected_card_ids: set[uuid.UUID] = set()
    if payload.selection_mode in {"scheduled", "mistakes"}:
        mistakes = [
            row for row in progress if row.last_rating == 0
            and (payload.direction == "mixed" or row.direction == payload.direction)
        ]
        mistakes.sort(key=lambda row: (
            _aware(row.last_reviewed_at or row.due_at), str(row.card_id), row.direction,
        ))
        review_queue = mistakes + (due if payload.selection_mode == "scheduled" else [])
        for row in review_queue:
            card = by_id.get(row.card_id)
            key = (row.card_id, row.direction)
            if not card or key in selected_keys or card.id in selected_card_ids:
                continue
            selected.append((card, row.direction, row.version))
            selected_keys.add(key)
            selected_card_ids.add(card.id)
            if len(selected) == payload.limit:
                break

        if payload.selection_mode == "scheduled" and len(selected) < payload.limit:
            for card in cards:
                direction = direction_for(card, payload.direction)
                key = (card.id, direction)
                if card.id in selected_card_ids or key in selected_keys or key in progress_map:
                    continue
                selected.append((card, direction, 0))
                selected_keys.add(key)
                selected_card_ids.add(card.id)
                if len(selected) == payload.limit:
                    break
    else:
        preferences = await db.scalars(select(UserCardPreference).where(
            UserCardPreference.user_id == user.id, UserCardPreference.card_id.in_(ids),
        ))
        selected = random_selection(
            cards, progress_map, payload, {row.card_id: row.difficulty for row in preferences},
        )

    study_session = StudySession(
        user_id=user.id,
        deck_id=deck.id,
        section_id=payload.section_id,
        section_ids=[str(value) for value in section_ids],
        direction=payload.direction,
        input_mode=payload.input_mode,
        selection_mode=payload.selection_mode,
        target_count=payload.limit,
        completed_at=now if not selected else None,
    )
    db.add(study_session)
    await db.flush()

    for ordinal, (card, direction, version) in enumerate(selected, start=1):
        snapshot = side_snapshot(card, deck, direction)
        db.add(
            StudySessionItem(
                session_id=study_session.id,
                card_id=card.id,
                ordinal=ordinal,
                direction=direction,
                base_version=version,
                prompt_snapshot=str(snapshot["prompt"]),
                solution_snapshot=str(snapshot["solution"]),
                accepted_answers_snapshot=list(snapshot["accepted_answers"]),
                metadata_snapshot=card.details,
                prompt_language=str(snapshot["prompt_language"]),
                answer_language=str(snapshot["answer_language"]),
                matcher_profile=str(snapshot["matcher_profile"]),
            )
        )

    # Verb practice is independent of the ordinary vocabulary defaults, including
    # direction and selection mode. A stale/legacy client cannot overwrite them.
    if deck_kind(deck.front_matcher) == "vocabulary":
        user.selected_deck_id = deck.id
        user.selected_section_id = payload.section_id
        user.selected_section_ids = [str(value) for value in section_ids]
        user.direction = payload.direction
        user.input_mode = payload.input_mode
        user.selection_mode = payload.selection_mode
    else:
        user.selected_verb_deck_id = deck.id
    await db.commit()
    return await get_study_session(db, user.id, study_session.id)


async def get_study_session(
    db: AsyncSession,
    user_id: uuid.UUID,
    session_id: uuid.UUID,
) -> StudySessionPublic:
    session_row = (
        await db.execute(
            select(StudySession, Deck, Section.title)
            .join(Deck, Deck.id == StudySession.deck_id)
            .outerjoin(Section, Section.id == StudySession.section_id)
            .where(StudySession.id == session_id, StudySession.user_id == user_id)
        )
    ).first()
    if not session_row:
        raise ApiError(404, "study_session_not_found", "Diese Lerneinheit gibt es nicht.")
    study_session, deck, selected_section_title = session_row

    section_ids = (
        [uuid.UUID(value) for value in study_session.section_ids]
        if study_session.section_ids is not None
        else [study_session.section_id] if study_session.section_id else []
    )
    titles = dict((await db.execute(
        select(Section.id, Section.title).where(Section.id.in_(section_ids))
    )).all())
    section_titles = [titles[value] for value in section_ids if value in titles]

    rows = (
        await db.execute(
            select(StudySessionItem, Card.section_id, Section.title)
            .join(Card, Card.id == StudySessionItem.card_id)
            .outerjoin(Section, Section.id == Card.section_id)
            .where(StudySessionItem.session_id == session_id)
            .order_by(StudySessionItem.ordinal)
        )
    ).all()
    reviewed = sum(1 for item, _, _ in rows if item.reviewed_at is not None)
    correct_reviewed = int(
        await db.scalar(
            select(func.count())
            .select_from(ReviewEvent)
            .join(StudySessionItem, StudySessionItem.id == ReviewEvent.session_item_id)
            .where(
                StudySessionItem.session_id == session_id,
                ReviewEvent.was_correct.is_(True),
            )
        )
        or 0
    )
    cards = [
        StudyCard(
            item_id=item.id,
            card_id=item.card_id,
            section_id=section_id,
            section_title=section_title,
            ordinal=item.ordinal,
            direction=item.direction,
            prompt=item.prompt_snapshot,
            prompt_language=item.prompt_language,
            answer_language=item.answer_language,
            metadata=item.metadata_snapshot,
            state_version=item.base_version,
            is_new=item.base_version == 0,
        )
        for item, section_id, section_title in rows
        if item.reviewed_at is None
    ]
    return StudySessionPublic(
        kind=deck_kind(deck.front_matcher),
        selection_mode=study_session.selection_mode,
        id=study_session.id,
        deck_id=deck.id,
        deck_title=deck.title,
        section_id=study_session.section_id,
        section_title=selected_section_title,
        section_ids=section_ids,
        section_titles=section_titles,
        front_label=deck.front_label,
        back_label=deck.back_label,
        front_language=deck.front_language,
        back_language=deck.back_language,
        direction=study_session.direction,
        input_mode=study_session.input_mode,
        total=len(rows),
        reviewed=reviewed,
        correct_reviewed=correct_reviewed,
        complete=reviewed == len(rows),
        cards=cards,
    )


async def get_owned_item(
    db: AsyncSession,
    user_id: uuid.UUID,
    session_id: uuid.UUID,
    item_id: uuid.UUID,
    *,
    for_update: bool = False,
) -> tuple[StudySession, StudySessionItem]:
    query = (
        select(StudySession, StudySessionItem)
        .join(StudySessionItem, StudySessionItem.session_id == StudySession.id)
        .where(
            StudySession.id == session_id,
            StudySession.user_id == user_id,
            StudySessionItem.id == item_id,
        )
    )
    if for_update:
        query = query.with_for_update(of=StudySessionItem)
    row = (await db.execute(query)).first()
    if not row:
        raise ApiError(404, "study_item_not_found", "Diese Lernkarte gibt es nicht.")
    return row


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)
