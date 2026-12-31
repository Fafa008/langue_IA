"""US176 : journal minimal des appels IA (RG-11).

Crée ``log_ia`` (identifiant, apprenant, module IA, date, succès) avec l'index ``(id_apprenant, date_log)``.
Aucune requête, réponse ou jeton n'y est stocké.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261231_us176_log_ia"
down_revision: str | None = "20261229_us172_paiement_simule"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "log_ia",
        sa.Column("id_log", sa.Integer(), nullable=False),
        sa.Column("id_apprenant", sa.Integer(), nullable=False),
        sa.Column("module_ia", sa.String(length=64), nullable=False),
        sa.Column("date_log", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("succes", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.ForeignKeyConstraint(["id_apprenant"], ["apprenant.id_user"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id_log"),
    )
    op.create_index("ix_log_ia_apprenant_date", "log_ia", ["id_apprenant", "date_log"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_log_ia_apprenant_date", table_name="log_ia")
    op.drop_table("log_ia")
