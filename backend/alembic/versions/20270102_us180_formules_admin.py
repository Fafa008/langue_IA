"""US180 : administration des formules (activation et instantanés d'abonnement).

Ajoute ``formule.est_actif`` pour la désactivation ; copie le libellé, le prix, la durée et les langues
de la formule sur chaque abonnement existant ; interdit la suppression d'une formule référencée par une
ligne de facture (``RESTRICT`` au lieu de ``SET NULL``).
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20270102_us180_formules_admin"
down_revision: str | None = "20261231_us176_log_ia"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "formule",
        sa.Column("est_actif", sa.Boolean(), server_default=sa.text("true"), nullable=False),
    )

    op.add_column("abonnement", sa.Column("libelle_formule", sa.String(length=100), nullable=True))
    op.add_column("abonnement", sa.Column("prix_mensuel_formule", sa.Numeric(precision=12, scale=2), nullable=True))
    op.add_column("abonnement", sa.Column("duree_mois_formule", sa.Integer(), nullable=True))
    op.execute(
        """
        UPDATE abonnement AS a
        SET libelle_formule = f.libelle,
            prix_mensuel_formule = f.prix_mensuel,
            duree_mois_formule = f.duree_mois
        FROM formule AS f
        WHERE f.id_formule = a.id_formule
        """
    )

    op.create_table(
        "abonnement_langue",
        sa.Column("id_abonnement", sa.Integer(), nullable=False),
        sa.Column("id_langue", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["id_abonnement"], ["abonnement.id_abonnement"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["id_langue"], ["langue.id_langue"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id_abonnement", "id_langue"),
    )
    op.execute(
        """
        INSERT INTO abonnement_langue (id_abonnement, id_langue)
        SELECT a.id_abonnement, fl.id_langue
        FROM abonnement AS a
        JOIN formule_langue AS fl ON fl.id_formule = a.id_formule
        ON CONFLICT DO NOTHING
        """
    )

    op.drop_constraint("ligne_facture_id_formule_fkey", "ligne_facture", type_="foreignkey")
    op.create_foreign_key(
        "ligne_facture_id_formule_fkey",
        "ligne_facture",
        "formule",
        ["id_formule"],
        ["id_formule"],
        ondelete="RESTRICT",
    )


def downgrade() -> None:
    op.drop_constraint("ligne_facture_id_formule_fkey", "ligne_facture", type_="foreignkey")
    op.create_foreign_key(
        "ligne_facture_id_formule_fkey",
        "ligne_facture",
        "formule",
        ["id_formule"],
        ["id_formule"],
        ondelete="SET NULL",
    )

    op.drop_table("abonnement_langue")
    op.drop_column("abonnement", "duree_mois_formule")
    op.drop_column("abonnement", "prix_mensuel_formule")
    op.drop_column("abonnement", "libelle_formule")
    op.drop_column("formule", "est_actif")
