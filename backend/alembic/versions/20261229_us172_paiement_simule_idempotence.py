"""US172 : idempotence du paiement simulé et compteur annuel de factures.

Ajoute la clé d'idempotence sur ``facture`` (unique par apprenant) et la table ``compteur_facture``
qui fournit la séquence annuelle ``FAC/AAAA/NNNNN`` de D-FAC-1, y compris sous créations simultanées.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261229_us172_paiement_simule"
down_revision: str | None = "20261229_us171_facturation"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "compteur_facture",
        sa.Column("annee", sa.Integer(), nullable=False),
        sa.Column("derniere_valeur", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.CheckConstraint("derniere_valeur >= 0", name="ck_compteur_facture_valeur_non_negative"),
        sa.PrimaryKeyConstraint("annee"),
    )
    # Reprend les numéros déjà émis avant l'introduction du compteur
    op.execute(
        """
        INSERT INTO compteur_facture (annee, derniere_valeur)
        SELECT split_part(numero_facture, '/', 2)::integer,
               MAX(split_part(numero_facture, '/', 3)::integer)
        FROM facture
        GROUP BY 1
        """
    )
    op.add_column("facture", sa.Column("cle_idempotence", sa.String(length=100), nullable=True))
    op.create_check_constraint(
        "ck_facture_cle_idempotence_non_vide",
        "facture",
        "cle_idempotence IS NULL OR length(trim(cle_idempotence)) > 0",
    )
    op.create_index(
        "uq_facture_apprenant_cle_idempotence",
        "facture",
        ["id_apprenant", "cle_idempotence"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("uq_facture_apprenant_cle_idempotence", table_name="facture")
    op.drop_constraint("ck_facture_cle_idempotence_non_vide", "facture", type_="check")
    op.drop_column("facture", "cle_idempotence")
    op.drop_table("compteur_facture")
