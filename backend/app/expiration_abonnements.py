"""Routine d'expiration des abonnements : `python -m app.expiration_abonnements`.

Met à jour en ``EXPIRE`` les abonnements dont le statut stocké est ``ACTIF`` et dont la
``date_fin`` est strictement antérieure à la date du jour. Idempotent.
"""

import logging
from datetime import date

from sqlalchemy import select

from app.core.database import SessionLocal
from app.models import Abonnement, StatutAbonnement

logger = logging.getLogger(__name__)


def expirer_abonnements(db, aujourd_hui: date | None = None) -> int:
    if aujourd_hui is None:
        aujourd_hui = date.today()
    abonnements = list(
        db.scalars(
            select(Abonnement).where(
                Abonnement.statut == StatutAbonnement.ACTIF,
                Abonnement.date_fin < aujourd_hui,
            )
        )
    )
    nombre = 0
    for abonnement in abonnements:
        abonnement.statut = StatutAbonnement.EXPIRE
        nombre += 1
    db.commit()
    return nombre


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    logger.info("Début de la routine d'expiration des abonnements.")
    try:
        with SessionLocal() as db:
            nombre = expirer_abonnements(db)
    except Exception:
        logger.exception("Erreur pendant la routine d'expiration des abonnements.")
        raise
    if nombre == 1:
        logger.info("1 abonnement expiré.")
    elif nombre == 0:
        logger.info("0 abonnement expiré.")
    else:
        logger.info("%d abonnements expirés.", nombre)
    logger.info("Routine terminée.")


if __name__ == "__main__":
    main()
