"""Tests d'accès, de journalisation et de décompte des heures IA (US176)."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.expiration_abonnements import expirer_abonnements
from app.models import Abonnement, LogIA, StatutAbonnement
from app.models.chatbot import QuotaChatbot
from app.schemas.ia import (
    ChargeMemoireLongTermeIA,
    CorrectionDetailleeChatbotIA,
    ErreurRecurrenteIA,
    MetaExecutionIA,
    ProfilMemoireIA,
    ReponseClotureIA,
    ReponseCorrectionChatbotIA,
    ResultatCorrectionChatbotIA,
    SessionMemoireIA,
)
from app.services.ia import ErreurServiceIA
from app.services.quota_ia import (
    CodeErreurQuotaIA,
    ErreurQuotaIA,
    journaliser_appel_ia,
    verifier_acces_heures,
)
from app.services.regles_heures import MODULES_GRATUITS
from tests.conftest import creer_utilisateur, entete
from tests.fabriques_ateliers import ajouter_abonnement
from tests.fabriques_parcours import creer_parcours_vide


def _compter(db: Session, modele) -> int:
    db.expire_all()
    return db.scalar(select(func.count()).select_from(modele))


def _abonnement(db: Session, apprenant, *, quota_heures: int = 12) -> Abonnement:
    abonnement = ajouter_abonnement(db, apprenant)
    abonnement.quota_heures = quota_heures
    db.commit()
    db.refresh(abonnement)
    return abonnement


def _appel_interdit(_requete) -> None:
    raise AssertionError("Aucun appel IA ne doit être fait en cas de refus")


def _enveloppe_correction(message: str = "I go yesterday") -> ReponseCorrectionChatbotIA:
    return ReponseCorrectionChatbotIA(
        request_id=uuid4(),
        agent="chatbot-correction",
        version_agent="1.0.0",
        version_prompt="chatbot/correction@1.0.0",
        resultat=ResultatCorrectionChatbotIA(
            phrase_originale=f"{message} with my sister",
            corrections=[
                CorrectionDetailleeChatbotIA(
                    type="grammaire",
                    erreur=message,
                    correction="I went yesterday",
                    explication="Le repère temporel impose le prétérit.",
                )
            ],
        ),
        meta=MetaExecutionIA(
            duree_ms=15,
            fournisseur="factice",
            modele="modele-test",
            empreinte_prompt="sha256:test",
        ),
    )


def _enveloppe_cloture() -> ReponseClotureIA:
    return ReponseClotureIA(
        request_id=uuid4(),
        agent="chatbot-memoire",
        version_agent="1.0.0",
        version_prompt="chatbot/memoire@1.0.0",
        resultat=ChargeMemoireLongTermeIA(
            profil=ProfilMemoireIA(profil_id="profil-pseudonyme", code_langue="en", niveau_effectif="A1"),
            erreurs=[
                ErreurRecurrenteIA(
                    type="grammaire",
                    erreur="I go yesterday",
                    frequence=1,
                    derniere_occurrence="2026-12-31T10:00:00+00:00",
                )
            ],
            session=SessionMemoireIA(
                identifiant_session="session-a",
                nombre_tours=2,
                phase_atteinte="activation",
                resume="L'apprenant a travaillé le passé.",
            ),
        ),
        meta=MetaExecutionIA(
            duree_ms=18,
            fournisseur="factice",
            modele="modele-test",
            empreinte_prompt="sha256:test",
        ),
    )


@pytest.fixture
def apprenant_avec_parcours(db: Session):
    apprenant = creer_utilisateur(db)
    creer_parcours_vide(db, apprenant)
    db.commit()
    return apprenant


def _corps_par_route(route: str) -> dict[str, object]:
    if route == "/api/v1/chatbot/message":
        return {"message": "How long I study English?", "identifiant_session": "session-a", "historique": []}
    if route == "/api/v1/chatbot/correction":
        return {"message": "I go yesterday", "identifiant_session": "session-a", "historique": []}
    if route == "/api/v1/chatbot/traduction":
        return {
            "identifiant_session": "session-a",
            "id_message": str(uuid4()),
            "message": "I went to the market.",
        }
    return {"identifiant_session": "session-a", "type_erreur": "grammaire", "erreur": "I go yesterday"}


@pytest.mark.parametrize(
    "route",
    [
        "/api/v1/chatbot/message",
        "/api/v1/chatbot/correction",
        "/api/v1/chatbot/traduction",
        "/api/v1/chatbot/exercice",
    ],
)
def test_refus_sans_abonnement_actif_sans_appel_ni_log_ni_echange(
    client: TestClient, db: Session, apprenant_avec_parcours, monkeypatch: pytest.MonkeyPatch, route: str
) -> None:
    for fonction in (
        "envoyer_message_chatbot",
        "corriger_message_chatbot",
        "traduire_message_chatbot",
        "generer_exercice_chatbot",
    ):
        monkeypatch.setattr(f"app.services.chatbot.{fonction}", _appel_interdit)

    reponse = client.post(route, headers=entete(apprenant_avec_parcours), json=_corps_par_route(route))

    assert reponse.status_code == 422
    assert reponse.json() == {
        "detail": "Vous n'avez pas d'abonnement actif.",
        "code": "ABONNEMENT_INACTIF",
    }
    assert _compter(db, LogIA) == 0
    assert _compter(db, QuotaChatbot) == 0


def test_abonnement_expire_par_us174_refuse_pour_ia(
    client: TestClient, db: Session, apprenant_avec_parcours, monkeypatch: pytest.MonkeyPatch
) -> None:
    abonnement = _abonnement(db, apprenant_avec_parcours)
    aujourd_hui = datetime.now(UTC).date()
    abonnement.date_debut = aujourd_hui - timedelta(days=10)
    abonnement.date_fin = aujourd_hui - timedelta(days=1)
    db.commit()
    assert expirer_abonnements(db, aujourd_hui=aujourd_hui) == 1
    db.refresh(abonnement)
    assert abonnement.statut == StatutAbonnement.EXPIRE
    monkeypatch.setattr("app.services.chatbot.corriger_message_chatbot", _appel_interdit)

    reponse = client.post(
        "/api/v1/chatbot/correction",
        headers=entete(apprenant_avec_parcours),
        json=_corps_par_route("/api/v1/chatbot/correction"),
    )

    assert reponse.status_code == 422
    assert reponse.json()["code"] == CodeErreurQuotaIA.ABONNEMENT_INACTIF.value
    assert _compter(db, LogIA) == 0
    assert _compter(db, QuotaChatbot) == 0


def test_date_fin_abonnement_borne_inclusive_et_depassee_refusee(db: Session, apprenant_avec_parcours) -> None:
    abonnement = _abonnement(db, apprenant_avec_parcours)
    aujourd_hui = datetime.now(UTC).date()
    abonnement.date_debut = aujourd_hui - timedelta(days=10)
    abonnement.date_fin = aujourd_hui
    db.commit()

    verifier_acces_heures(apprenant_avec_parcours.id_user)

    abonnement.date_fin = aujourd_hui - timedelta(days=1)
    db.commit()
    with pytest.raises(ErreurQuotaIA) as erreur:
        verifier_acces_heures(apprenant_avec_parcours.id_user)
    assert erreur.value.code == CodeErreurQuotaIA.ABONNEMENT_INACTIF


def test_plusieurs_abonnements_actifs_r37_refuses(
    client: TestClient, db: Session, apprenant_avec_parcours, monkeypatch: pytest.MonkeyPatch
) -> None:
    _abonnement(db, apprenant_avec_parcours)
    _abonnement(db, apprenant_avec_parcours)
    monkeypatch.setattr("app.services.chatbot.envoyer_message_chatbot", _appel_interdit)

    reponse = client.post(
        "/api/v1/chatbot/message",
        headers=entete(apprenant_avec_parcours),
        json=_corps_par_route("/api/v1/chatbot/message"),
    )

    assert reponse.status_code == 422
    assert reponse.json()["code"] == CodeErreurQuotaIA.ABONNEMENT_INACTIF.value
    assert _compter(db, LogIA) == 0
    assert _compter(db, QuotaChatbot) == 0


def test_quota_heures_epuise_refuse_sans_appel_ni_log_ni_echange(
    client: TestClient, db: Session, apprenant_avec_parcours, monkeypatch: pytest.MonkeyPatch
) -> None:
    abonnement = _abonnement(db, apprenant_avec_parcours, quota_heures=1)
    maintenant = datetime.now(UTC)
    debut = maintenant - timedelta(minutes=60)
    db.add_all(
        LogIA(
            id_apprenant=apprenant_avec_parcours.id_user,
            module_ia="envoyer_message_chatbot",
            date_log=debut + timedelta(minutes=index),
            succes=True,
        )
        for index in range(60)
    )
    abonnement.heures_consommees = Decimal("1.00")
    db.add(
        QuotaChatbot(id_apprenant=apprenant_avec_parcours.id_user, identifiant_session="session-a", nombre_echanges=2)
    )
    db.commit()
    monkeypatch.setattr("app.services.chatbot.envoyer_message_chatbot", _appel_interdit)

    reponse = client.post(
        "/api/v1/chatbot/message",
        headers=entete(apprenant_avec_parcours),
        json=_corps_par_route("/api/v1/chatbot/message"),
    )

    assert reponse.status_code == 422
    assert reponse.json() == {
        "detail": "Vous avez utilisé toutes les heures incluses dans votre abonnement.",
        "code": "QUOTA_HEURES_EPUISE",
    }
    assert _compter(db, LogIA) == 60
    quota = db.scalar(select(QuotaChatbot).where(QuotaChatbot.identifiant_session == "session-a"))
    assert quota is not None
    assert quota.nombre_echanges == 2
    db.refresh(abonnement)
    assert abonnement.heures_consommees == Decimal("1.00")


def test_acces_autorise_a_59_minutes_puis_refuse_a_60(db: Session, apprenant_avec_parcours) -> None:
    _abonnement(db, apprenant_avec_parcours, quota_heures=1)
    debut = datetime.now(UTC) - timedelta(minutes=59)
    db.add_all(
        LogIA(
            id_apprenant=apprenant_avec_parcours.id_user,
            module_ia="envoyer_message_chatbot",
            date_log=debut + timedelta(minutes=index),
            succes=True,
        )
        for index in range(59)
    )
    db.commit()

    verifier_acces_heures(apprenant_avec_parcours.id_user)

    db.add(
        LogIA(
            id_apprenant=apprenant_avec_parcours.id_user,
            module_ia="envoyer_message_chatbot",
            date_log=debut + timedelta(minutes=59),
            succes=True,
        )
    )
    db.commit()

    with pytest.raises(ErreurQuotaIA) as erreur:
        verifier_acces_heures(apprenant_avec_parcours.id_user)
    assert erreur.value.code == CodeErreurQuotaIA.QUOTA_HEURES_EPUISE


def test_appel_reussi_decompte_et_journalise(
    client: TestClient, db: Session, apprenant_avec_parcours, monkeypatch: pytest.MonkeyPatch
) -> None:
    abonnement = _abonnement(db, apprenant_avec_parcours)
    monkeypatch.setattr("app.services.chatbot.corriger_message_chatbot", lambda requete: _enveloppe_correction())

    reponse = client.post(
        "/api/v1/chatbot/correction",
        headers=entete(apprenant_avec_parcours),
        json=_corps_par_route("/api/v1/chatbot/correction"),
    )

    assert reponse.status_code == 200
    db.expire_all()
    log = db.scalar(select(LogIA))
    assert log is not None
    assert (log.id_apprenant, log.module_ia, log.succes) == (
        apprenant_avec_parcours.id_user,
        "corriger_message_chatbot",
        True,
    )
    abonnement = db.get(Abonnement, abonnement.id_abonnement)
    assert abonnement is not None
    assert abonnement.heures_consommees == Decimal("0.02")


def test_echec_technique_journalise_en_echec_et_non_decompte(
    client: TestClient, db: Session, apprenant_avec_parcours, monkeypatch: pytest.MonkeyPatch
) -> None:
    abonnement = _abonnement(db, apprenant_avec_parcours)

    def indisponible(_requete) -> None:
        raise ErreurServiceIA("indisponible")

    monkeypatch.setattr("app.services.chatbot.envoyer_message_chatbot", indisponible)

    reponse = client.post(
        "/api/v1/chatbot/message",
        headers=entete(apprenant_avec_parcours),
        json=_corps_par_route("/api/v1/chatbot/message"),
    )

    assert reponse.status_code == 503
    db.expire_all()
    log = db.scalar(select(LogIA))
    assert log is not None
    assert (log.module_ia, log.succes) == ("envoyer_message_chatbot", False)
    abonnement = db.get(Abonnement, abonnement.id_abonnement)
    assert abonnement is not None
    assert abonnement.heures_consommees == Decimal("0.00")


def test_appel_gratuit_sans_abonnement_journalise_sans_decompte(
    client: TestClient, db: Session, apprenant_avec_parcours, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.services.chatbot.clore_session_chatbot", lambda requete: _enveloppe_cloture())

    reponse = client.delete("/api/v1/chatbot/session/session-a", headers=entete(apprenant_avec_parcours))

    assert reponse.status_code == 200
    log = db.scalar(select(LogIA))
    assert log is not None
    assert (log.id_apprenant, log.module_ia, log.succes) == (
        apprenant_avec_parcours.id_user,
        "clore_session_chatbot",
        True,
    )
    assert _compter(db, Abonnement) == 0


def test_echec_appel_gratuit_journalise_en_echec_sans_abonnement(
    client: TestClient, db: Session, apprenant_avec_parcours, monkeypatch: pytest.MonkeyPatch
) -> None:
    def indisponible(_requete) -> None:
        raise ErreurServiceIA("indisponible")

    monkeypatch.setattr("app.services.chatbot.clore_session_chatbot", indisponible)

    reponse = client.delete("/api/v1/chatbot/session/session-a", headers=entete(apprenant_avec_parcours))

    assert reponse.status_code == 200
    log = db.scalar(select(LogIA))
    assert log is not None
    assert (log.module_ia, log.succes) == ("clore_session_chatbot", False)
    assert _compter(db, Abonnement) == 0


@pytest.mark.parametrize("module", sorted(MODULES_GRATUITS))
def test_tout_module_gratuit_journalise_sans_consommer_d_heures(
    db: Session, apprenant_avec_parcours, module: str
) -> None:
    abonnement = _abonnement(db, apprenant_avec_parcours)

    journaliser_appel_ia(apprenant_avec_parcours.id_user, module, succes=True)

    db.expire_all()
    log = db.scalar(select(LogIA))
    assert log is not None
    assert log.module_ia == module
    abonnement = db.get(Abonnement, abonnement.id_abonnement)
    assert abonnement is not None
    assert abonnement.heures_consommees == Decimal("0.00")


def test_logs_hors_periode_autre_apprenant_echec_et_gratuit_ignores(db: Session, apprenant_avec_parcours) -> None:
    abonnement = _abonnement(db, apprenant_avec_parcours)
    autre = creer_utilisateur(db, email="autre-quota@exemple.com")
    maintenant = datetime.now(UTC)
    db.add_all(
        [
            LogIA(
                id_apprenant=apprenant_avec_parcours.id_user,
                module_ia="envoyer_message_chatbot",
                date_log=maintenant - timedelta(minutes=2),
                succes=True,
            ),
            LogIA(
                id_apprenant=apprenant_avec_parcours.id_user,
                module_ia="envoyer_message_chatbot",
                date_log=maintenant - timedelta(days=5),
                succes=True,
            ),
            LogIA(
                id_apprenant=apprenant_avec_parcours.id_user,
                module_ia="envoyer_message_chatbot",
                date_log=maintenant + timedelta(days=70),
                succes=True,
            ),
            LogIA(
                id_apprenant=autre.id_user,
                module_ia="envoyer_message_chatbot",
                date_log=maintenant + timedelta(minutes=10),
                succes=True,
            ),
            LogIA(
                id_apprenant=apprenant_avec_parcours.id_user,
                module_ia="envoyer_message_chatbot",
                date_log=maintenant - timedelta(minutes=10),
                succes=False,
            ),
            LogIA(
                id_apprenant=apprenant_avec_parcours.id_user,
                module_ia="evaluer_diagnostic",
                date_log=maintenant + timedelta(minutes=20),
                succes=True,
            ),
        ]
    )
    db.commit()

    journaliser_appel_ia(apprenant_avec_parcours.id_user, "envoyer_message_chatbot", succes=True, instant=maintenant)

    db.expire_all()
    abonnement = db.get(Abonnement, abonnement.id_abonnement)
    assert abonnement is not None
    # Seuls les deux appels décomptés de l'apprenant dans la période comptent : 60 s + 120 s = 3 min = 0.05 h
    assert abonnement.heures_consommees == Decimal("0.05")


def test_heures_consommees_plafonnees_au_quota(db: Session, apprenant_avec_parcours) -> None:
    abonnement = _abonnement(db, apprenant_avec_parcours, quota_heures=1)
    debut = datetime.now(UTC) - timedelta(minutes=130)
    db.add_all(
        LogIA(
            id_apprenant=apprenant_avec_parcours.id_user,
            module_ia="envoyer_message_chatbot",
            date_log=debut + timedelta(minutes=index),
            succes=True,
        )
        for index in range(122)
    )
    db.commit()

    journaliser_appel_ia(
        apprenant_avec_parcours.id_user,
        "envoyer_message_chatbot",
        succes=True,
        instant=debut + timedelta(minutes=122),
    )

    db.expire_all()
    abonnement = db.get(Abonnement, abonnement.id_abonnement)
    assert abonnement is not None
    assert abonnement.heures_consommees == Decimal("1.00")


def test_endpoint_abonnements_me_expose_compteurs_heures_et_ateliers_separes(client: TestClient, db: Session) -> None:
    from app.models import Reservation
    from tests.fabriques_ateliers import creer_apprenant_pret, creer_atelier, creer_formateur

    apprenant = creer_apprenant_pret(db)
    abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
    assert abonnement is not None
    abonnement.heures_consommees = Decimal("1.50")
    formateur = creer_formateur(db)
    for jours in (3, 4):
        atelier = creer_atelier(db, formateur, dans=timedelta(days=jours))
        db.add(
            Reservation(
                id_apprenant=apprenant.id_user,
                id_atelier=atelier.id_atelier,
                id_abonnement=abonnement.id_abonnement,
            )
        )
    db.commit()

    reponse = client.get("/api/v1/abonnements/me", headers=entete(apprenant))

    assert reponse.status_code == 200
    corps = reponse.json()
    assert corps["quota_heures"] == 12
    assert corps["heures_consommees"] == 1.5
    assert isinstance(corps["heures_consommees"], float)
    assert corps["quota_heures_restant"] == 10.5
    assert corps["quota_ateliers"] == 3
    assert corps["ateliers_consommes"] == 2
    assert corps["quota_atelier_restant"] == 1
    assert corps["formule"]["quota_ateliers"] == 3
    db.refresh(abonnement)
    assert (abonnement.quota_heures, abonnement.quota_ateliers) == (12, 3)


def test_endpoint_abonnements_me_restant_heures_jamais_negatif(client: TestClient, db: Session) -> None:
    from tests.fabriques_ateliers import creer_apprenant_pret

    apprenant = creer_apprenant_pret(db)
    abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
    assert abonnement is not None
    abonnement.quota_heures = 2
    abonnement.heures_consommees = Decimal("2.00")
    db.commit()

    reponse = client.get("/api/v1/abonnements/me", headers=entete(apprenant))

    assert reponse.status_code == 200
    corps = reponse.json()
    assert corps["heures_consommees"] == 2.0
    assert corps["quota_heures_restant"] == 0.0
    assert corps["quota_atelier_restant"] == 3


def test_endpoint_abonnements_me_garde_compteurs_apres_expiration_us174(client: TestClient, db: Session) -> None:
    from tests.fabriques_ateliers import creer_apprenant_pret

    apprenant = creer_apprenant_pret(db)
    abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
    assert abonnement is not None
    aujourd_hui = datetime.now(UTC).date()
    abonnement.date_debut = aujourd_hui - timedelta(days=10)
    abonnement.date_fin = aujourd_hui - timedelta(days=1)
    abonnement.heures_consommees = Decimal("0.75")
    db.commit()
    assert expirer_abonnements(db, aujourd_hui=aujourd_hui) == 1

    reponse = client.get("/api/v1/abonnements/me", headers=entete(apprenant))

    assert reponse.status_code == 200
    corps = reponse.json()
    assert corps["statut"] == "EXPIRE"
    assert corps["heures_consommees"] == 0.75
    assert corps["quota_heures_restant"] == 11.25
    assert corps["ateliers_consommes"] == 0
    assert corps["quota_atelier_restant"] == 3
