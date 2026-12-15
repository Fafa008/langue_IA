"""US60 : motif d'annulation d'un atelier et suivi du rappel e-mail envoyé la veille aux inscrits."""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261210_notif_ateliers"
down_revision: str | None = "20261209_us158_bilan_session"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("atelier", sa.Column("motif_annulation", sa.Text(), nullable=True))
    op.add_column("reservation", sa.Column("rappel_envoye_le", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("reservation", "rappel_envoye_le")
    op.drop_column("atelier", "motif_annulation")
