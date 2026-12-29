"""US171 : facture, lignes, échéances, remises et paiements simulés.

Ajoute les tables du module de facturation, les quotas consommés de l'abonnement et les contraintes
d'intégrité financières. Le prix mensuel de la formule passe de ``FLOAT`` à ``NUMERIC(12, 2)`` pour des
montants exacts. Les données existantes ne sont ni supprimées ni requalifiées (P-FAC-4).
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261229_us171_facturation"
down_revision: str | None = "20261210_notif_ateliers"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_CHECKS_FORMULE = (
    ("ck_formule_libelle_non_vide", "length(trim(libelle)) > 0"),
    ("ck_formule_prix_non_negatif", "prix_mensuel >= 0"),
    ("ck_formule_duree_positive", "duree_mois > 0"),
    ("ck_formule_quota_heures_non_negatif", "quota_heures >= 0"),
    ("ck_formule_quota_ateliers_non_negatif", "quota_ateliers >= 0"),
)
_CHECKS_ABONNEMENT = (
    ("ck_abonnement_dates_ordonnees", "date_fin >= date_debut"),
    ("ck_abonnement_quota_heures_non_negatif", "quota_heures >= 0"),
    ("ck_abonnement_quota_ateliers_non_negatif", "quota_ateliers >= 0"),
    ("ck_abonnement_heures_consommees_bornes", "heures_consommees >= 0 AND heures_consommees <= quota_heures"),
)


def upgrade() -> None:
    op.create_table(
        "mode_paiement",
        sa.Column("id_mode_paiement", sa.Integer(), nullable=False),
        sa.Column("libelle", sa.String(length=50), nullable=False),
        sa.Column("est_actif", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.CheckConstraint("length(trim(libelle)) > 0", name="ck_mode_paiement_libelle_non_vide"),
        sa.PrimaryKeyConstraint("id_mode_paiement"),
        sa.UniqueConstraint("libelle"),
    )
    op.create_table(
        "remise",
        sa.Column("id_remise", sa.Integer(), nullable=False),
        sa.Column("code", sa.String(length=50), nullable=False),
        sa.Column("pourcentage", sa.Numeric(precision=5, scale=2), nullable=True),
        sa.Column("montant_fixe", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("date_debut", sa.Date(), nullable=False),
        sa.Column("date_fin", sa.Date(), nullable=False),
        sa.Column("motif", sa.String(length=255), nullable=True),
        sa.CheckConstraint(
            "(pourcentage IS NOT NULL AND montant_fixe IS NULL) "
            "OR (pourcentage IS NULL AND montant_fixe IS NOT NULL)",
            name="ck_remise_type_unique",
        ),
        sa.CheckConstraint(
            "pourcentage IS NULL OR (pourcentage > 0 AND pourcentage <= 100)", name="ck_remise_pourcentage_bornes"
        ),
        sa.CheckConstraint("montant_fixe IS NULL OR montant_fixe > 0", name="ck_remise_montant_fixe_positif"),
        sa.CheckConstraint("date_fin >= date_debut", name="ck_remise_dates_ordonnees"),
        sa.CheckConstraint("length(trim(code)) > 0", name="ck_remise_code_non_vide"),
        sa.PrimaryKeyConstraint("id_remise"),
    )
    op.create_index(op.f("ix_remise_code"), "remise", ["code"], unique=True)
    op.create_table(
        "facture",
        sa.Column("id_facture", sa.Integer(), nullable=False),
        sa.Column("id_apprenant", sa.Integer(), nullable=False),
        sa.Column("id_abonnement", sa.Integer(), nullable=False),
        sa.Column("id_remise", sa.Integer(), nullable=True),
        sa.Column("numero_facture", sa.String(length=30), nullable=False),
        sa.Column("date_emission", sa.Date(), server_default=sa.text("CURRENT_DATE"), nullable=False),
        sa.Column("date_echeance", sa.Date(), nullable=False),
        sa.Column("montant_remise", sa.Numeric(precision=12, scale=2), server_default=sa.text("0"), nullable=False),
        sa.Column("montant_total", sa.Numeric(precision=12, scale=2), server_default=sa.text("0"), nullable=False),
        sa.Column("montant_paye", sa.Numeric(precision=12, scale=2), server_default=sa.text("0"), nullable=False),
        sa.Column("statut", sa.SmallInteger(), server_default=sa.text("1"), nullable=False),
        sa.Column("type_facture", sa.String(length=50), server_default=sa.text("'ABONNEMENT'"), nullable=False),
        sa.Column("devise", sa.String(length=3), server_default=sa.text("'MGA'"), nullable=False),
        sa.CheckConstraint("numero_facture ~ '^FAC/[0-9]{4}/[0-9]{5}$'", name="ck_facture_numero_format"),
        sa.CheckConstraint(
            "(statut = 1 AND montant_paye = 0) "
            "OR (statut = 2 AND montant_paye > 0 AND montant_paye < montant_total) "
            "OR (statut = 3 AND montant_paye = montant_total) "
            "OR statut = 4",
            name="ck_facture_statut_montants_coherents",
        ),
        sa.CheckConstraint("date_echeance >= date_emission", name="ck_facture_dates_ordonnees"),
        sa.CheckConstraint("length(trim(devise)) > 0", name="ck_facture_devise_non_vide"),
        sa.CheckConstraint("length(trim(type_facture)) > 0", name="ck_facture_type_non_vide"),
        sa.CheckConstraint("montant_paye <= montant_total", name="ck_facture_montant_paye_plafonne"),
        sa.CheckConstraint(
            "montant_total >= 0 AND montant_paye >= 0 AND montant_remise >= 0",
            name="ck_facture_montants_non_negatifs",
        ),
        sa.ForeignKeyConstraint(["id_apprenant"], ["apprenant.id_user"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["id_abonnement"], ["abonnement.id_abonnement"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["id_remise"], ["remise.id_remise"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id_facture"),
    )
    op.create_index(op.f("ix_facture_date_echeance"), "facture", ["date_echeance"], unique=False)
    op.create_index(op.f("ix_facture_id_abonnement"), "facture", ["id_abonnement"], unique=False)
    op.create_index(op.f("ix_facture_id_apprenant"), "facture", ["id_apprenant"], unique=False)
    op.create_index(op.f("ix_facture_id_remise"), "facture", ["id_remise"], unique=False)
    op.create_index(op.f("ix_facture_numero_facture"), "facture", ["numero_facture"], unique=True)
    op.create_table(
        "echeance",
        sa.Column("id_echeance", sa.Integer(), nullable=False),
        sa.Column("id_facture", sa.Integer(), nullable=False),
        sa.Column("date_prevue", sa.Date(), nullable=False),
        sa.Column("montant_du", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("statut", sa.SmallInteger(), server_default=sa.text("1"), nullable=False),
        sa.CheckConstraint("montant_du > 0", name="ck_echeance_montant_positif"),
        sa.ForeignKeyConstraint(["id_facture"], ["facture.id_facture"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id_echeance"),
    )
    op.create_index(op.f("ix_echeance_date_prevue"), "echeance", ["date_prevue"], unique=False)
    op.create_index(op.f("ix_echeance_id_facture"), "echeance", ["id_facture"], unique=False)
    op.create_table(
        "ligne_facture",
        sa.Column("id_ligne", sa.Integer(), nullable=False),
        sa.Column("id_facture", sa.Integer(), nullable=False),
        sa.Column("id_formule", sa.Integer(), nullable=True),
        sa.Column("designation", sa.String(length=255), nullable=False),
        sa.Column("quantite", sa.Integer(), nullable=False),
        sa.Column("prix_unitaire", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("montant", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.CheckConstraint("length(trim(designation)) > 0", name="ck_ligne_facture_designation_non_vide"),
        sa.CheckConstraint("montant = quantite * prix_unitaire", name="ck_ligne_facture_montant_coherent"),
        sa.CheckConstraint("prix_unitaire >= 0", name="ck_ligne_facture_prix_unitaire_non_negatif"),
        sa.CheckConstraint("quantite > 0", name="ck_ligne_facture_quantite_positive"),
        sa.ForeignKeyConstraint(["id_facture"], ["facture.id_facture"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["id_formule"], ["formule.id_formule"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id_ligne"),
    )
    op.create_index(op.f("ix_ligne_facture_id_facture"), "ligne_facture", ["id_facture"], unique=False)
    op.create_index(op.f("ix_ligne_facture_id_formule"), "ligne_facture", ["id_formule"], unique=False)
    op.create_table(
        "paiement",
        sa.Column("id_paiement", sa.Integer(), nullable=False),
        sa.Column("id_facture", sa.Integer(), nullable=False),
        sa.Column("id_echeance", sa.Integer(), nullable=True),
        sa.Column("id_mode_paiement", sa.Integer(), nullable=False),
        sa.Column("date_paiement", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("montant", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("reference", sa.String(length=100), nullable=False),
        sa.Column("statut", sa.SmallInteger(), server_default=sa.text("1"), nullable=False),
        sa.Column("est_simule", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.CheckConstraint("length(trim(reference)) > 0", name="ck_paiement_reference_non_vide"),
        sa.CheckConstraint("montant > 0", name="ck_paiement_montant_positif"),
        sa.ForeignKeyConstraint(["id_echeance"], ["echeance.id_echeance"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["id_facture"], ["facture.id_facture"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["id_mode_paiement"], ["mode_paiement.id_mode_paiement"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id_paiement"),
    )
    op.create_index(op.f("ix_paiement_id_echeance"), "paiement", ["id_echeance"], unique=False)
    op.create_index(op.f("ix_paiement_id_facture"), "paiement", ["id_facture"], unique=False)
    op.create_index(op.f("ix_paiement_id_mode_paiement"), "paiement", ["id_mode_paiement"], unique=False)
    op.create_index(op.f("ix_paiement_reference"), "paiement", ["reference"], unique=True)
    op.create_index(
        "uq_paiement_echeance_valide",
        "paiement",
        ["id_echeance"],
        unique=True,
        postgresql_where=sa.text("id_echeance IS NOT NULL AND statut = 2"),
    )

    op.add_column(
        "abonnement",
        sa.Column("heures_consommees", sa.Numeric(precision=8, scale=2), server_default=sa.text("0"), nullable=False),
    )
    op.alter_column(
        "abonnement", "statut", server_default=sa.text("4"), existing_type=sa.SmallInteger(), existing_nullable=False
    )
    op.alter_column(
        "formule",
        "prix_mensuel",
        existing_type=sa.DOUBLE_PRECISION(precision=53),
        type_=sa.Numeric(precision=12, scale=2),
        existing_nullable=False,
        postgresql_using="prix_mensuel::numeric(12, 2)",
    )
    for nom, condition in _CHECKS_FORMULE:
        op.create_check_constraint(nom, "formule", condition)
    for nom, condition in _CHECKS_ABONNEMENT:
        op.create_check_constraint(nom, "abonnement", condition)


def downgrade() -> None:
    for nom, _condition in _CHECKS_ABONNEMENT:
        op.drop_constraint(nom, "abonnement", type_="check")
    for nom, _condition in _CHECKS_FORMULE:
        op.drop_constraint(nom, "formule", type_="check")
    op.alter_column(
        "formule",
        "prix_mensuel",
        existing_type=sa.Numeric(precision=12, scale=2),
        type_=sa.DOUBLE_PRECISION(precision=53),
        existing_nullable=False,
        postgresql_using="prix_mensuel::double precision",
    )
    op.alter_column(
        "abonnement", "statut", server_default=None, existing_type=sa.SmallInteger(), existing_nullable=False
    )
    op.drop_column("abonnement", "heures_consommees")

    op.drop_index(
        "uq_paiement_echeance_valide",
        table_name="paiement",
        postgresql_where=sa.text("id_echeance IS NOT NULL AND statut = 2"),
    )
    op.drop_index(op.f("ix_paiement_reference"), table_name="paiement")
    op.drop_index(op.f("ix_paiement_id_mode_paiement"), table_name="paiement")
    op.drop_index(op.f("ix_paiement_id_facture"), table_name="paiement")
    op.drop_index(op.f("ix_paiement_id_echeance"), table_name="paiement")
    op.drop_table("paiement")
    op.drop_index(op.f("ix_ligne_facture_id_formule"), table_name="ligne_facture")
    op.drop_index(op.f("ix_ligne_facture_id_facture"), table_name="ligne_facture")
    op.drop_table("ligne_facture")
    op.drop_index(op.f("ix_echeance_id_facture"), table_name="echeance")
    op.drop_index(op.f("ix_echeance_date_prevue"), table_name="echeance")
    op.drop_table("echeance")
    op.drop_index(op.f("ix_facture_numero_facture"), table_name="facture")
    op.drop_index(op.f("ix_facture_id_remise"), table_name="facture")
    op.drop_index(op.f("ix_facture_id_apprenant"), table_name="facture")
    op.drop_index(op.f("ix_facture_id_abonnement"), table_name="facture")
    op.drop_index(op.f("ix_facture_date_echeance"), table_name="facture")
    op.drop_table("facture")
    op.drop_index(op.f("ix_remise_code"), table_name="remise")
    op.drop_table("remise")
    op.drop_table("mode_paiement")
