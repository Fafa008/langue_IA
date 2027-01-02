"""Tests du modèle minimal ``log_ia`` (US176, RG-11)."""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import LogIA
from tests.conftest import creer_utilisateur


def test_log_ia_enregistre_un_appel_minimal(db: Session) -> None:
    apprenant = creer_utilisateur(db, email="log-ia@exemple.com")
    date_log = datetime(2026, 12, 31, 10, 0, tzinfo=UTC)
    log = LogIA(id_apprenant=apprenant.id_user, module_ia="envoyer_message_chatbot", date_log=date_log)
    db.add(log)
    db.commit()
    db.refresh(log)

    assert log.id_log is not None
    assert log.succes is True
    assert log.date_log == date_log
    assert log in db.scalars(select(LogIA).where(LogIA.id_apprenant == apprenant.id_user)).all()
    assert log.apprenant.id_user == apprenant.id_user


def test_log_ia_echec_technique_est_conserve(db: Session) -> None:
    apprenant = creer_utilisateur(db, email="log-ia-echec@exemple.com")
    log = LogIA(id_apprenant=apprenant.id_user, module_ia="traduire_message_chatbot", succes=False)
    db.add(log)
    db.commit()
    db.refresh(log)

    assert log.succes is False
    assert log.date_log is not None
