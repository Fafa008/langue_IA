"""Paquetage Ateliers : Atelier (« animé par » un Formateur, dans une Langue, à un Niveau requis) et Reservation.

Ateliers de conversation en présentiel (8 à 10 places). Une réservation est imputée à l'abonnement actif de
l'apprenant ; les règles de gestion (chevauchements, quota, niveau, 24 h) sont dans ``app.services.ateliers``.
"""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.enums import CODES, EnumEntier, StatutAtelier, StatutReservation
from app.models.pedagogie import Langue, Niveau

_ANNULEE = CODES[StatutReservation][StatutReservation.ANNULEE]


class Atelier(Base):
    __tablename__ = "atelier"
    __table_args__ = (
        CheckConstraint("duree > 0", name="ck_atelier_duree_positive"),
        CheckConstraint("capacite_max BETWEEN 8 AND 10", name="ck_atelier_capacite_8_10"),
        CheckConstraint("length(trim(salle)) > 0", name="ck_atelier_salle_non_vide"),
        Index("ix_atelier_formateur_date", "id_formateur", "date_heure"),
        Index("ix_atelier_langue_niveau", "id_langue", "id_niveau"),
    )

    id_atelier: Mapped[int] = mapped_column(primary_key=True)
    titre: Mapped[str] = mapped_column(String(150))
    description: Mapped[str] = mapped_column(Text)
    # Début de l'atelier (UTC) ; la fin est date_heure + duree minutes
    date_heure: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    duree: Mapped[int] = mapped_column(Integer)
    capacite_max: Mapped[int] = mapped_column(Integer)
    salle: Mapped[str] = mapped_column(String(100))
    statut: Mapped[StatutAtelier] = mapped_column(EnumEntier(StatutAtelier), default=StatutAtelier.OUVERT)
    id_langue: Mapped[int] = mapped_column(ForeignKey("langue.id_langue", ondelete="RESTRICT"))
    id_formateur: Mapped[int] = mapped_column(ForeignKey("formateur.id_user", ondelete="RESTRICT"))
    # Niveau minimal requis, dans le référentiel de la langue (langue_niveau)
    id_niveau: Mapped[int] = mapped_column(ForeignKey("niveau.id_niveau", ondelete="RESTRICT"))

    langue: Mapped[Langue] = relationship(lazy="joined")
    niveau: Mapped[Niveau] = relationship(lazy="joined")
    formateur: Mapped["Formateur"] = relationship(lazy="joined")  # noqa: F821


class Reservation(Base):
    __tablename__ = "reservation"
    __table_args__ = (
        CheckConstraint(
            f"(statut = {_ANNULEE}) = (date_annulation IS NOT NULL)", name="ck_reservation_annulation_coherente"
        ),
        CheckConstraint(
            "date_annulation IS NULL OR date_annulation >= date_reservation", name="ck_reservation_dates_ordonnees"
        ),
        # R4 : une seule réservation active par apprenant et par atelier ; une nouvelle reste possible après annulation
        Index(
            "uq_reservation_active",
            "id_apprenant",
            "id_atelier",
            unique=True,
            postgresql_where=text(f"statut <> {_ANNULEE}"),
        ),
    )

    id_reservation: Mapped[int] = mapped_column(primary_key=True)
    id_apprenant: Mapped[int] = mapped_column(ForeignKey("apprenant.id_user", ondelete="CASCADE"), index=True)
    id_atelier: Mapped[int] = mapped_column(ForeignKey("atelier.id_atelier", ondelete="RESTRICT"), index=True)
    # Abonnement auquel la place est imputée (déterminé par le serveur, jamais fourni par le client)
    id_abonnement: Mapped[int] = mapped_column(ForeignKey("abonnement.id_abonnement", ondelete="RESTRICT"))
    date_reservation: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    date_annulation: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # D-AT-4 : auteur de l'annulation (l'apprenant lui-même, ou l'administrateur qui annule l'atelier)
    annulee_par: Mapped[int | None] = mapped_column(
        ForeignKey("utilisateur.id_user", ondelete="SET NULL"), nullable=True
    )
    statut: Mapped[StatutReservation] = mapped_column(
        EnumEntier(StatutReservation), default=StatutReservation.CONFIRMEE
    )

    atelier: Mapped[Atelier] = relationship(lazy="joined")
