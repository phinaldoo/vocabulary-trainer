"""Remember the last verb collection and allow 500-card sessions."""

import sqlalchemy as sa

from alembic import op

revision = "f421b73c901a"
down_revision = "a51b6c7d8e90"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column(
        "selected_verb_deck_id", sa.Uuid(), sa.ForeignKey("decks.id", ondelete="SET NULL"),
    ))
    op.execute("""
        UPDATE users SET selected_verb_deck_id = (
            SELECT s.deck_id FROM study_sessions s JOIN decks d ON d.id = s.deck_id
            WHERE s.user_id = users.id AND d.status = 'published'
              AND d.front_matcher = 'latin-principal-parts-v1'
            ORDER BY s.started_at DESC, s.id DESC LIMIT 1
        )
    """)
    op.drop_constraint("study_sessions_target_check", "study_sessions", type_="check")
    op.create_check_constraint(
        "study_sessions_target_check", "study_sessions", "target_count BETWEEN 1 AND 500"
    )


def downgrade() -> None:
    op.execute("UPDATE study_sessions SET target_count = 50 WHERE target_count > 50")
    op.drop_constraint("study_sessions_target_check", "study_sessions", type_="check")
    op.create_check_constraint(
        "study_sessions_target_check", "study_sessions", "target_count BETWEEN 1 AND 50"
    )
    op.drop_column("users", "selected_verb_deck_id")
