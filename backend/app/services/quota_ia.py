"""Contrôle d'accès et journalisation des appels IA (US176, RG-03, RG-11).

Les appels décomptés exigent un abonnement actif (R37 : plusieurs actifs = refus) dont le quota d'heures n'est pas
épuisé. Tous les appels, gratuits ou décomptés, sont journalisés dans ``log_ia`` sans contenu ni jeton. Après un
appel réussi et décompté, le journal et le recalcul de ``heures_consommees`` sont écrits dans la même transaction,
sous verrou de l'abonnement ; aucun verrou n'est tenu pendant l'appel au modèle.
"""

from datetime import UTC, date, datetime, time, timedelta
from enum import StrEnum

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models import Abonnement, LogIA
from app.services.regles_ateliers import abonnement_actif, date_utc
from app.services.regles_heures import (
    MODULES_DECOMPTES,
    heures_consommees_a_enregistrer,
    quota_heures_atteint,
)


class CodeErreurQuotaIA(StrEnum):
    ABONNEMENT_INACTIF = "ABONNEMENT_INACTIF"
    QUOTA_HEURES_EPUISE = "QUOTA_HEURES_EPUISE"


class ErreurQuotaIA(Exception):
    """Refus des appels IA décomptés, traduit en HTTP par le gestionnaire d'exceptions."""

    def __init__(self, code: CodeErreurQuotaIA) -> None:
        self.code = code
        super().__init__(code.value)


def _bornes_periode(abonnement: Abonnement) -> tuple[datetime, datetime]:
    """Période de l'abonnement en bornes UTC, dates de début et de fin incluses."""
    debut = datetime.combine(abonnement.date_debut, time.min, tzinfo=UTC)
    fin_exclue = datetime.combine(abonnement.date_fin + timedelta(days=1), time.min, tzinfo=UTC)
    return debut, fin_exclue


def _dates_appels_decomptes(db: Session, abonnement: Abonnement) -> list[datetime]:
    """Dates des appels réussis et décomptés de l'apprenant pendant la période de l'abonnement."""
    debut, fin_exclue = _bornes_periode(abonnement)
    return list(
        db.scalars(
            select(LogIA.date_log).where(
                LogIA.id_apprenant == abonnement.id_apprenant,
                LogIA.module_ia.in_(MODULES_DECOMPTES),
                LogIA.succes.is_(True),
                LogIA.date_log >= debut,
                LogIA.date_log < fin_exclue,
            )
        ).all()
    )


def _abonnement_actif(db: Session, id_apprenant: int, jour: date, *, verrou: bool = False) -> Abonnement | None:
    requete = select(Abonnement).where(Abonnement.id_apprenant == id_apprenant)
    if verrou:
        requete = requete.with_for_update(of=Abonnement)
    return abonnement_actif(db.scalars(requete).all(), jour)


def verifier_acces_heures(id_apprenant: int, instant: datetime | None = None) -> None:
    """Refuser un appel décompté sans abonnement actif ou avec le quota d'heures épuisé.

    R37 : plusieurs abonnements actifs sont une anomalie refusée comme l'absence d'abonnement actif.
    """
    instant = instant or datetime.now(UTC)
    with SessionLocal() as db:
        abonnement = _abonnement_actif(db, id_apprenant, date_utc(instant))
        if abonnement is None:
            raise ErreurQuotaIA(CodeErreurQuotaIA.ABONNEMENT_INACTIF)
        if quota_heures_atteint(abonnement, _dates_appels_decomptes(db, abonnement)):
            raise ErreurQuotaIA(CodeErreurQuotaIA.QUOTA_HEURES_EPUISE)


def journaliser_appel_ia(
    id_apprenant: int,
    module_ia: str,
    *,
    succes: bool,
    instant: datetime | None = None,
) -> None:
    """Enregistrer un appel IA dans ``log_ia`` et, s'il est réussi et décompté, recalculer les heures.

    Le verrou n'est posé sur l'abonnement qu'après l'appel au modèle, dans la même transaction que le journal.
    Un échec technique est journalisé mais n'entre jamais dans le temps consommé.
    """
    instant = instant or datetime.now(UTC)
    with SessionLocal() as db:
        db.add(
            LogIA(
                id_apprenant=id_apprenant,
                module_ia=module_ia,
                date_log=instant,
                succes=succes,
            )
        )
        if succes and module_ia in MODULES_DECOMPTES:
            db.flush()
            abonnement = _abonnement_actif(db, id_apprenant, date_utc(instant), verrou=True)
            if abonnement is not None:
                appels = _dates_appels_decomptes(db, abonnement)
                abonnement.heures_consommees = heures_consommees_a_enregistrer(appels, abonnement.quota_heures)
        db.commit()
