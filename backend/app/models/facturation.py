"""Paquetage Facturation : formules, abonnements, factures, échéances, remises et paiements simulés.

Les montants financiers sont stockés en ``Numeric`` (devise Ariary, deux décimales de précision).
Les statuts suivent la convention du projet : code ``SMALLINT`` en base via ``EnumEntier``, énumération
texte côté Python. Les règles qui nécessitent plusieurs entités (activation, suspension après trois jours
de grâce, calcul d'un paiement) restent dans les services dédiés.
"""

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Table,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.enums import (
    CODES,
    EnumEntier,
    StatutAbonnement,
    StatutEcheance,
    StatutFacture,
    StatutPaiement,
)
from app.models.pedagogie import Langue

_FACTURE_EN_ATTENTE = CODES[StatutFacture][StatutFacture.EN_ATTENTE]
_FACTURE_PARTIELLEMENT_PAYEE = CODES[StatutFacture][StatutFacture.PARTIELLEMENT_PAYEE]
_FACTURE_PAYEE = CODES[StatutFacture][StatutFacture.PAYEE]
_FACTURE_ANNULEE = CODES[StatutFacture][StatutFacture.ANNULEE]
_PAIEMENT_VALIDE = CODES[StatutPaiement][StatutPaiement.VALIDE]

# Montants financiers : jusqu'à 9 999 999 999,99 MGA
_MONTANT = Numeric(12, 2)

# Formule.langues : aucune ligne = la formule couvre toutes les langues
formule_langue = Table(
    "formule_langue",
    Base.metadata,
    Column("id_formule", ForeignKey("formule.id_formule", ondelete="CASCADE"), primary_key=True),
    Column("id_langue", ForeignKey("langue.id_langue", ondelete="RESTRICT"), primary_key=True),
)

# Instantané des langues d'une formule au moment de la souscription (US180).
abonnement_langue = Table(
    "abonnement_langue",
    Base.metadata,
    Column("id_abonnement", ForeignKey("abonnement.id_abonnement", ondelete="CASCADE"), primary_key=True),
    Column("id_langue", ForeignKey("langue.id_langue", ondelete="RESTRICT"), primary_key=True),
)


class Formule(Base):
    __tablename__ = "formule"
    __table_args__ = (
        CheckConstraint("length(trim(libelle)) > 0", name="ck_formule_libelle_non_vide"),
        CheckConstraint("prix_mensuel >= 0", name="ck_formule_prix_non_negatif"),
        CheckConstraint("duree_mois > 0", name="ck_formule_duree_positive"),
        CheckConstraint("quota_heures >= 0", name="ck_formule_quota_heures_non_negatif"),
        CheckConstraint("quota_ateliers >= 0", name="ck_formule_quota_ateliers_non_negatif"),
    )

    id_formule: Mapped[int] = mapped_column(primary_key=True)
    libelle: Mapped[str] = mapped_column(String(100))
    prix_mensuel: Mapped[Decimal] = mapped_column(_MONTANT)
    duree_mois: Mapped[int] = mapped_column(Integer)
    quota_heures: Mapped[int] = mapped_column(Integer)
    quota_ateliers: Mapped[int] = mapped_column(Integer)
    est_actif: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))

    langues: Mapped[list[Langue]] = relationship(secondary=formule_langue, lazy="selectin", order_by=Langue.libelle)
    abonnements: Mapped[list["Abonnement"]] = relationship(back_populates="formule")  # noqa: F821
    lignes_facture: Mapped[list["LigneFacture"]] = relationship(back_populates="formule")  # noqa: F821


class Remise(Base):
    """Remise exprimée soit en pourcentage, soit en montant fixe, jamais les deux à la fois."""

    __tablename__ = "remise"
    __table_args__ = (
        CheckConstraint("length(trim(code)) > 0", name="ck_remise_code_non_vide"),
        CheckConstraint(
            "(pourcentage IS NOT NULL AND montant_fixe IS NULL) "
            "OR (pourcentage IS NULL AND montant_fixe IS NOT NULL)",
            name="ck_remise_type_unique",
        ),
        CheckConstraint(
            "pourcentage IS NULL OR (pourcentage > 0 AND pourcentage <= 100)",
            name="ck_remise_pourcentage_bornes",
        ),
        CheckConstraint("montant_fixe IS NULL OR montant_fixe > 0", name="ck_remise_montant_fixe_positif"),
        CheckConstraint("date_fin >= date_debut", name="ck_remise_dates_ordonnees"),
    )

    id_remise: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    pourcentage: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    montant_fixe: Mapped[Decimal | None] = mapped_column(_MONTANT)
    date_debut: Mapped[date] = mapped_column(Date)
    date_fin: Mapped[date] = mapped_column(Date)
    motif: Mapped[str | None] = mapped_column(String(255))

    factures: Mapped[list["Facture"]] = relationship(back_populates="remise")  # noqa: F821


class ModePaiement(Base):
    """Moyen de paiement référencé en base ; le traitement reste simulé en v1 (D-FAC-2)."""

    __tablename__ = "mode_paiement"
    __table_args__ = (CheckConstraint("length(trim(libelle)) > 0", name="ck_mode_paiement_libelle_non_vide"),)

    id_mode_paiement: Mapped[int] = mapped_column(primary_key=True)
    libelle: Mapped[str] = mapped_column(String(50), unique=True)
    est_actif: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))

    paiements: Mapped[list["Paiement"]] = relationship(back_populates="mode_paiement")  # noqa: F821


class Abonnement(Base):
    __tablename__ = "abonnement"
    __table_args__ = (
        CheckConstraint("date_fin >= date_debut", name="ck_abonnement_dates_ordonnees"),
        CheckConstraint("quota_heures >= 0", name="ck_abonnement_quota_heures_non_negatif"),
        CheckConstraint("quota_ateliers >= 0", name="ck_abonnement_quota_ateliers_non_negatif"),
        CheckConstraint(
            "heures_consommees >= 0 AND heures_consommees <= quota_heures",
            name="ck_abonnement_heures_consommees_bornes",
        ),
    )

    id_abonnement: Mapped[int] = mapped_column(primary_key=True)
    id_apprenant: Mapped[int] = mapped_column(ForeignKey("apprenant.id_user", ondelete="CASCADE"), index=True)
    id_formule: Mapped[int] = mapped_column(ForeignKey("formule.id_formule", ondelete="RESTRICT"))
    date_debut: Mapped[date] = mapped_column(Date)
    date_fin: Mapped[date] = mapped_column(Date)
    statut: Mapped[StatutAbonnement] = mapped_column(
        EnumEntier(StatutAbonnement),
        default=StatutAbonnement.EN_ATTENTE,
        server_default=text(str(CODES[StatutAbonnement][StatutAbonnement.EN_ATTENTE])),
    )
    # Quotas copiés de la formule à la souscription (une formule modifiée plus tard ne change pas l'abonnement)
    quota_heures: Mapped[int] = mapped_column(Integer)
    quota_ateliers: Mapped[int] = mapped_column(Integer)
    # Instantané de la formule (US180) : une modification ultérieure ne change ni l'abonnement ni sa facturation.
    libelle_formule: Mapped[str | None] = mapped_column(String(100), nullable=True)
    prix_mensuel_formule: Mapped[Decimal | None] = mapped_column(_MONTANT, nullable=True)
    duree_mois_formule: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Consommation en heures : le reliquat (quota_heures - heures_consommees) ne devient jamais négatif.
    heures_consommees: Mapped[Decimal] = mapped_column(Numeric(8, 2), default=Decimal("0"), server_default=text("0"))

    apprenant: Mapped["Apprenant"] = relationship(back_populates="abonnements")  # noqa: F821
    formule: Mapped[Formule] = relationship(back_populates="abonnements", lazy="joined")
    langues_formule: Mapped[list[Langue]] = relationship(
        secondary=abonnement_langue, lazy="selectin", order_by=Langue.libelle
    )
    factures: Mapped[list["Facture"]] = relationship(  # noqa: F821
        back_populates="abonnement", order_by="Facture.date_emission.desc()"
    )
    reservations: Mapped[list["Reservation"]] = relationship(back_populates="abonnement")  # noqa: F821


class CompteurFacture(Base):
    """Compteur annuel de numérotation des factures (D-FAC-1), incrémenté atomiquement en base."""

    __tablename__ = "compteur_facture"
    __table_args__ = (CheckConstraint("derniere_valeur >= 0", name="ck_compteur_facture_valeur_non_negative"),)

    annee: Mapped[int] = mapped_column(primary_key=True)
    derniere_valeur: Mapped[int] = mapped_column(Integer, default=0, server_default=text("0"))


class Facture(Base):
    __tablename__ = "facture"
    __table_args__ = (
        CheckConstraint(
            "numero_facture ~ '^FAC/[0-9]{4}/[0-9]{5}$'",
            name="ck_facture_numero_format",
        ),
        CheckConstraint(
            "cle_idempotence IS NULL OR length(trim(cle_idempotence)) > 0",
            name="ck_facture_cle_idempotence_non_vide",
        ),
        # Une clé d'idempotence n'identifie qu'une seule facture pour un même apprenant (US172).
        Index(
            "uq_facture_apprenant_cle_idempotence",
            "id_apprenant",
            "cle_idempotence",
            unique=True,
        ),
        CheckConstraint("length(trim(devise)) > 0", name="ck_facture_devise_non_vide"),
        CheckConstraint("length(trim(type_facture)) > 0", name="ck_facture_type_non_vide"),
        CheckConstraint("date_echeance >= date_emission", name="ck_facture_dates_ordonnees"),
        CheckConstraint(
            "montant_total >= 0 AND montant_paye >= 0 AND montant_remise >= 0",
            name="ck_facture_montants_non_negatifs",
        ),
        CheckConstraint("montant_paye <= montant_total", name="ck_facture_montant_paye_plafonne"),
        CheckConstraint(
            f"(statut = {_FACTURE_EN_ATTENTE} AND montant_paye = 0) "
            f"OR (statut = {_FACTURE_PARTIELLEMENT_PAYEE} AND montant_paye > 0 AND montant_paye < montant_total) "
            f"OR (statut = {_FACTURE_PAYEE} AND montant_paye = montant_total) "
            f"OR statut = {_FACTURE_ANNULEE}",
            name="ck_facture_statut_montants_coherents",
        ),
    )

    id_facture: Mapped[int] = mapped_column(primary_key=True)
    id_apprenant: Mapped[int] = mapped_column(ForeignKey("apprenant.id_user", ondelete="RESTRICT"), index=True)
    id_abonnement: Mapped[int] = mapped_column(ForeignKey("abonnement.id_abonnement", ondelete="RESTRICT"), index=True)
    id_remise: Mapped[int | None] = mapped_column(
        ForeignKey("remise.id_remise", ondelete="SET NULL"), nullable=True, index=True
    )
    numero_facture: Mapped[str] = mapped_column(String(30), unique=True, index=True)
    # Clé fournie par le client pour rendre le paiement simulé idempotent (vide pour un ancien document).
    cle_idempotence: Mapped[str | None] = mapped_column(String(100), nullable=True)
    date_emission: Mapped[date] = mapped_column(Date, default=date.today, server_default=func.current_date())
    date_echeance: Mapped[date] = mapped_column(Date, index=True)
    # Instantané de la remise et du net : une remise modifiée plus tard ne réécrit pas l'historique.
    montant_remise: Mapped[Decimal] = mapped_column(_MONTANT, default=Decimal("0"), server_default=text("0"))
    montant_total: Mapped[Decimal] = mapped_column(_MONTANT, default=Decimal("0"), server_default=text("0"))
    montant_paye: Mapped[Decimal] = mapped_column(_MONTANT, default=Decimal("0"), server_default=text("0"))
    statut: Mapped[StatutFacture] = mapped_column(
        EnumEntier(StatutFacture),
        default=StatutFacture.EN_ATTENTE,
        server_default=text(str(CODES[StatutFacture][StatutFacture.EN_ATTENTE])),
    )
    type_facture: Mapped[str] = mapped_column(String(50), default="ABONNEMENT", server_default=text("'ABONNEMENT'"))
    devise: Mapped[str] = mapped_column(String(3), default="MGA", server_default=text("'MGA'"))

    apprenant: Mapped["Apprenant"] = relationship(back_populates="factures")  # noqa: F821
    abonnement: Mapped[Abonnement] = relationship(back_populates="factures")
    remise: Mapped[Remise | None] = relationship(back_populates="factures")
    lignes: Mapped[list["LigneFacture"]] = relationship(  # noqa: F821
        back_populates="facture",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="LigneFacture.id_ligne",
    )
    echeances: Mapped[list["Echeance"]] = relationship(  # noqa: F821
        back_populates="facture",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="Echeance.date_prevue",
    )
    paiements: Mapped[list["Paiement"]] = relationship(  # noqa: F821
        back_populates="facture", order_by="Paiement.date_paiement"
    )


class LigneFacture(Base):
    __tablename__ = "ligne_facture"
    __table_args__ = (
        CheckConstraint("length(trim(designation)) > 0", name="ck_ligne_facture_designation_non_vide"),
        CheckConstraint("quantite > 0", name="ck_ligne_facture_quantite_positive"),
        CheckConstraint("prix_unitaire >= 0", name="ck_ligne_facture_prix_unitaire_non_negatif"),
        CheckConstraint("montant = quantite * prix_unitaire", name="ck_ligne_facture_montant_coherent"),
    )

    id_ligne: Mapped[int] = mapped_column(primary_key=True)
    id_facture: Mapped[int] = mapped_column(ForeignKey("facture.id_facture", ondelete="CASCADE"), index=True)
    id_formule: Mapped[int | None] = mapped_column(
        ForeignKey("formule.id_formule", ondelete="RESTRICT"), nullable=True, index=True
    )
    designation: Mapped[str] = mapped_column(String(255))
    quantite: Mapped[int] = mapped_column(Integer)
    prix_unitaire: Mapped[Decimal] = mapped_column(_MONTANT)
    montant: Mapped[Decimal] = mapped_column(_MONTANT)

    facture: Mapped[Facture] = relationship(back_populates="lignes")
    formule: Mapped[Formule | None] = relationship(back_populates="lignes_facture")


class Echeance(Base):
    __tablename__ = "echeance"
    __table_args__ = (CheckConstraint("montant_du > 0", name="ck_echeance_montant_positif"),)

    id_echeance: Mapped[int] = mapped_column(primary_key=True)
    id_facture: Mapped[int] = mapped_column(ForeignKey("facture.id_facture", ondelete="CASCADE"), index=True)
    date_prevue: Mapped[date] = mapped_column(Date, index=True)
    montant_du: Mapped[Decimal] = mapped_column(_MONTANT)
    statut: Mapped[StatutEcheance] = mapped_column(
        EnumEntier(StatutEcheance),
        default=StatutEcheance.EN_ATTENTE,
        server_default=text(str(CODES[StatutEcheance][StatutEcheance.EN_ATTENTE])),
    )

    facture: Mapped[Facture] = relationship(back_populates="echeances")
    paiements: Mapped[list["Paiement"]] = relationship(back_populates="echeance")  # noqa: F821


class Paiement(Base):
    """Paiement simulé ou futur paiement réel : aucune donnée bancaire sensible n'est stockée."""

    __tablename__ = "paiement"
    __table_args__ = (
        CheckConstraint("montant > 0", name="ck_paiement_montant_positif"),
        CheckConstraint("length(trim(reference)) > 0", name="ck_paiement_reference_non_vide"),
        # Une échéance réglée n'a qu'un seul paiement validé ; un échec peut être retenté avec une autre référence.
        Index(
            "uq_paiement_echeance_valide",
            "id_echeance",
            unique=True,
            postgresql_where=text(f"id_echeance IS NOT NULL AND statut = {_PAIEMENT_VALIDE}"),
        ),
    )

    id_paiement: Mapped[int] = mapped_column(primary_key=True)
    id_facture: Mapped[int] = mapped_column(ForeignKey("facture.id_facture", ondelete="RESTRICT"), index=True)
    id_echeance: Mapped[int | None] = mapped_column(
        ForeignKey("echeance.id_echeance", ondelete="RESTRICT"), nullable=True, index=True
    )
    id_mode_paiement: Mapped[int] = mapped_column(
        ForeignKey("mode_paiement.id_mode_paiement", ondelete="RESTRICT"), index=True
    )
    date_paiement: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    montant: Mapped[Decimal] = mapped_column(_MONTANT)
    reference: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    statut: Mapped[StatutPaiement] = mapped_column(
        EnumEntier(StatutPaiement),
        default=StatutPaiement.EN_ATTENTE,
        server_default=text(str(CODES[StatutPaiement][StatutPaiement.EN_ATTENTE])),
    )
    est_simule: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))

    facture: Mapped[Facture] = relationship(back_populates="paiements")
    echeance: Mapped[Echeance | None] = relationship(back_populates="paiements")
    mode_paiement: Mapped[ModePaiement] = relationship(back_populates="paiements")
