"""Notifications des ateliers par e-mail (US60) : atelier annulé par le centre et rappel 24 h avant la séance.

Le rappel est une tâche de fond du backend, activée par ``RAPPEL_ATELIERS_ACTIF``. Chaque envoi est d'abord réservé
en base (``reservation.rappel_envoye_le``) par une seule instruction UPDATE : deux passages, ou deux processus,
ne peuvent pas rappeler la même réservation.
"""

import asyncio
import logging
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.models import Atelier, Reservation, StatutAtelier, StatutReservation, StatutUtilisateur, Utilisateur
from app.services.ateliers import maintenant
from app.services.email import envoyer_annulation_atelier, envoyer_rappel_atelier

logger = logging.getLogger(__name__)

# Le rappel part dès que le début de l'atelier est à 24 h ou moins
DELAI_RAPPEL = timedelta(hours=24)


@dataclass(frozen=True)
class Destinataire:
    """Copie de l'identité utile à l'e-mail, utilisable après la fermeture de la session."""

    email: str
    prenom: str


def destinataires(db: Session, ids_apprenants: Sequence[int]) -> list[Destinataire]:
    lignes = db.execute(
        select(Utilisateur.email, Utilisateur.prenom)
        .where(Utilisateur.id_user.in_(ids_apprenants))
        .order_by(Utilisateur.id_user)
    )
    return [Destinataire(email, prenom) for email, prenom in lignes]


def notifier_annulation(inscrits: Sequence[Destinataire], titre: str, date_heure: datetime, motif: str) -> None:
    """Prévient chaque inscrit ; exécutée en arrière-plan, après la réponse à l'administrateur."""
    for inscrit in inscrits:
        envoyer_annulation_atelier(inscrit.email, inscrit.prenom, titre, date_heure, motif)


def envoyer_rappels(db: Session, instant: datetime | None = None) -> int:
    """Rappelle les réservations confirmées des ateliers qui commencent dans 24 h ou moins ; renvoie leur nombre.

    L'envoi est réservé (et validé) avant l'expédition : un e-mail refusé par le serveur SMTP est journalisé mais
    n'est pas renvoyé, car un doublon serait plus gênant qu'un rappel manquant.
    """
    instant = instant or maintenant()
    ids = db.scalars(
        update(Reservation)
        .where(
            Reservation.id_atelier == Atelier.id_atelier,
            Reservation.id_apprenant == Utilisateur.id_user,
            Reservation.statut == StatutReservation.CONFIRMEE,
            Reservation.rappel_envoye_le.is_(None),
            Atelier.statut != StatutAtelier.ANNULE,
            Atelier.date_heure > instant,
            Atelier.date_heure <= instant + DELAI_RAPPEL,
            Utilisateur.statut == StatutUtilisateur.ACTIF,
        )
        .values(rappel_envoye_le=instant)
        .returning(Reservation.id_reservation)
        .execution_options(synchronize_session=False)
    ).all()
    db.commit()
    rappels = db.execute(
        select(Utilisateur.email, Utilisateur.prenom, Atelier.titre, Atelier.date_heure, Atelier.salle)
        .select_from(Reservation)
        .join(Utilisateur, Utilisateur.id_user == Reservation.id_apprenant)
        .join(Atelier, Atelier.id_atelier == Reservation.id_atelier)
        .where(Reservation.id_reservation.in_(ids))
        .order_by(Reservation.id_reservation)
    ).all()
    for email, prenom, titre, date_heure, salle in rappels:
        envoyer_rappel_atelier(email, prenom, titre, date_heure, salle)
    return len(rappels)


def _passage() -> None:
    with SessionLocal() as db:
        nombre = envoyer_rappels(db)
    if nombre:
        logger.info("Rappels d'ateliers envoyés : %d", nombre)


async def boucle_rappels() -> None:
    """Un passage au démarrage puis à chaque intervalle ; une erreur est journalisée sans arrêter la boucle."""
    intervalle = get_settings().rappel_ateliers_intervalle_minutes * 60
    while True:
        try:
            await asyncio.to_thread(_passage)
        except Exception:
            logger.exception("Échec du passage des rappels d'ateliers")
        await asyncio.sleep(intervalle)
