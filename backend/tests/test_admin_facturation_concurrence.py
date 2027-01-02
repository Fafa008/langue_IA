"""Concurrence réelle PostgreSQL de la suspension avec les réservations et les appels IA (US179)."""

import threading
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.core.database import SessionLocal
from app.models import (
    Abonnement,
    Apprenant,
    Facture,
    LogIA,
    Paiement,
    Reservation,
    Role,
    StatutAbonnement,
)
from app.services import ateliers as service_ateliers
from app.services.ateliers import ErreurAtelier
from app.services.facturation import (
    ErreurFacturation,
    payer_abonnement_simule,
    reactiver_abonnement,
    suspendre_abonnement,
)
from app.services.quota_ia import journaliser_appel_ia
from tests.conftest import creer_utilisateur
from tests.fabriques_ateliers import creer_apprenant_pret, creer_atelier, creer_formateur


def _en_parallele(appels):
    """Exécute des appels dans des sessions distinctes et renvoie leurs résultats dans l'ordre."""
    depart = threading.Barrier(len(appels))
    resultats: list[str | None] = [None] * len(appels)
    erreurs_inattendues: list[BaseException] = []
    verrou = threading.Lock()

    def travail(index: int, fonction, args, kwargs) -> None:
        with SessionLocal() as session:
            try:
                depart.wait(timeout=15)
                resultat = fonction(session, *args, **kwargs)
            except (ErreurAtelier, ErreurFacturation) as erreur:
                resultat = erreur.code.value
            except BaseException as erreur:  # capture pour échouer explicitement après jointure
                with verrou:
                    erreurs_inattendues.append(erreur)
                return
            resultats[index] = resultat

    fils = [
        threading.Thread(target=travail, args=(index, fonction, args, kwargs))
        for index, (fonction, args, kwargs) in enumerate(appels)
    ]
    for fil in fils:
        fil.start()
    for fil in fils:
        fil.join(timeout=60)
    assert all(not fil.is_alive() for fil in fils)
    assert erreurs_inattendues == []
    return resultats


def _suspendre(session, id_abonnement: int, id_admin: int, instant: datetime) -> str:
    abonnement = suspendre_abonnement(session, id_abonnement=id_abonnement, id_admin=id_admin, instant=instant)
    return f"ok:{abonnement.statut.value}"


def _reserver(session, id_apprenant: int, id_atelier: int, instant: datetime) -> str:
    reservation = service_ateliers.reserver(session, id_apprenant, id_atelier, instant=instant)
    return f"ok:{reservation.id_reservation}"


def _journaliser(session, id_apprenant: int, instant: datetime) -> str:
    journaliser_appel_ia(
        id_apprenant,
        "envoyer_message_chatbot",
        succes=True,
        instant=instant,
    )
    return "ok"


def test_suspension_et_reservation_simultanees_sans_interblocage(db) -> None:
    admin = creer_utilisateur(db, Role.ADMINISTRATEUR, email="admin.concurrent@exemple.com")
    apprenant = creer_apprenant_pret(db, email="reservation.concurrent@exemple.com")
    abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
    assert abonnement is not None
    formateur = creer_formateur(db)
    atelier = creer_atelier(db, formateur, dans=timedelta(days=3))
    instant = datetime.now(UTC)

    resultats = _en_parallele(
        [
            (_suspendre, (abonnement.id_abonnement, admin.id_user), {"instant": instant}),
            (_reserver, (apprenant.id_user, atelier.id_atelier), {"instant": instant}),
        ]
    )

    assert resultats[0] == "ok:SUSPENDU"
    assert resultats[1] == "ABONNEMENT_INACTIF" or str(resultats[1]).startswith("ok:")
    db.expire_all()
    abonnement = db.get(Abonnement, abonnement.id_abonnement)
    assert abonnement is not None
    assert abonnement.statut == StatutAbonnement.SUSPENDU
    reservations = db.scalars(select(Reservation).where(Reservation.id_atelier == atelier.id_atelier)).all()
    if str(resultats[1]).startswith("ok:"):
        assert len(reservations) == 1
        assert reservations[0].statut.value == "CONFIRMEE"
    else:
        assert reservations == []


def test_suspension_et_appel_ia_simultanes_sans_interblocage(db) -> None:
    admin = creer_utilisateur(db, Role.ADMINISTRATEUR, email="admin.ia@exemple.com")
    apprenant = creer_apprenant_pret(db, email="ia.concurrent@exemple.com")
    abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
    assert abonnement is not None
    instant = datetime.now(UTC)

    resultats = _en_parallele(
        [
            (_suspendre, (abonnement.id_abonnement, admin.id_user), {"instant": instant}),
            (_journaliser, (apprenant.id_user,), {"instant": instant}),
        ]
    )

    assert resultats == ["ok:SUSPENDU", "ok"]
    db.expire_all()
    abonnement = db.get(Abonnement, abonnement.id_abonnement)
    assert abonnement is not None
    assert abonnement.statut == StatutAbonnement.SUSPENDU
    assert abonnement.heures_consommees in {Decimal("0.00"), Decimal("0.02")}
    logs = db.scalars(select(LogIA).where(LogIA.id_apprenant == apprenant.id_user)).all()
    assert len(logs) == 1
    assert logs[0].module_ia == "envoyer_message_chatbot"


def _payer(
    session,
    id_apprenant: int,
    id_abonnement: int,
    id_formule: int,
    cle: str,
    instant: datetime,
    fournisseur=None,
) -> str:
    payer_abonnement_simule(
        session,
        id_apprenant=id_apprenant,
        id_abonnement=id_abonnement,
        id_formule=id_formule,
        cle_idempotence=cle,
        libelle_mode_paiement="MVola",
        fournisseur=fournisseur,
        instant=instant,
    )
    return "ok"


def test_paiement_seul_active_abonnement_et_cree_facture(db) -> None:
    apprenant = creer_apprenant_pret(db, email="pay.seul@exemple.com", statut=StatutAbonnement.EN_ATTENTE)
    abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
    assert abonnement is not None
    formule = abonnement.formule
    instant = datetime.now(UTC)

    with SessionLocal() as session:
        resultat = payer_abonnement_simule(
            session,
            id_apprenant=apprenant.id_user,
            id_abonnement=abonnement.id_abonnement,
            id_formule=abonnement.id_formule,
            cle_idempotence="CLE-SEUL",
            libelle_mode_paiement="MVola",
            instant=instant,
        )

    assert resultat.abonnement.id_abonnement == abonnement.id_abonnement
    assert resultat.abonnement.statut == StatutAbonnement.ACTIF
    assert resultat.paiement.statut.value == "VALIDE"
    factures = db.scalars(select(Facture).where(Facture.id_abonnement == abonnement.id_abonnement)).all()
    assert len(factures) == 1
    assert factures[0].montant_total == formule.prix_mensuel * formule.duree_mois


def test_suspension_seul_passe_en_suspendu_sans_modifier_date_fin(db) -> None:
    admin = creer_utilisateur(db, Role.ADMINISTRATEUR, email="admin.susp.seul@exemple.com")
    apprenant = creer_apprenant_pret(db, email="susp.seul@exemple.com")
    abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
    assert abonnement is not None
    date_fin = abonnement.date_fin
    instant = datetime.now(UTC)

    suspendre_abonnement(db, id_abonnement=abonnement.id_abonnement, id_admin=admin.id_user, instant=instant)

    db.expire_all()
    abonnement = db.get(Abonnement, abonnement.id_abonnement)
    assert abonnement is not None
    assert abonnement.statut == StatutAbonnement.SUSPENDU
    assert abonnement.date_fin == date_fin


def test_paiement_et_suspension_simultanes_sans_interblocage(db) -> None:
    admin = creer_utilisateur(db, Role.ADMINISTRATEUR, email="admin.pay.susp@exemple.com")
    apprenant = creer_apprenant_pret(db, email="pay.susp@exemple.com", statut=StatutAbonnement.EN_ATTENTE)
    abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
    assert abonnement is not None
    date_fin = abonnement.date_fin
    instant = datetime.now(UTC)

    resultats = _en_parallele(
        [
            (_payer, (apprenant.id_user, abonnement.id_abonnement, abonnement.id_formule, "CLE-PAY-SUSP", instant), {}),
            (_suspendre, (abonnement.id_abonnement, admin.id_user, instant), {}),
        ]
    )

    assert set(resultats) <= {"ok", "ok:SUSPENDU", "TRANSITION_ABONNEMENT_INVALIDE"}
    db.expire_all()
    abonnement_apres = db.get(Abonnement, abonnement.id_abonnement)
    assert abonnement_apres is not None
    assert abonnement_apres.statut in {StatutAbonnement.ACTIF, StatutAbonnement.SUSPENDU}
    assert abonnement_apres.date_fin == date_fin
    factures = db.scalars(select(Facture).where(Facture.id_abonnement == abonnement.id_abonnement)).all()
    if abonnement_apres.statut == StatutAbonnement.ACTIF:
        assert len(factures) == 1
        assert len(db.scalars(select(Paiement).where(Paiement.id_facture == factures[0].id_facture)).all()) == 1
    else:
        assert len(factures) == 0


def test_deux_paiements_simultanes_meme_abonnement_sans_interblocage(db) -> None:
    apprenant = creer_apprenant_pret(db, email="double.pay@exemple.com", statut=StatutAbonnement.EN_ATTENTE)
    abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
    assert abonnement is not None
    instant = datetime.now(UTC)

    resultats = _en_parallele(
        [
            (_payer, (apprenant.id_user, abonnement.id_abonnement, abonnement.id_formule, "CLE-DOUBLE-1", instant), {}),
            (_payer, (apprenant.id_user, abonnement.id_abonnement, abonnement.id_formule, "CLE-DOUBLE-2", instant), {}),
        ]
    )

    db.expire_all()
    abonnement_apres = db.get(Abonnement, abonnement.id_abonnement)
    factures = db.scalars(select(Facture).where(Facture.id_abonnement == abonnement.id_abonnement)).all()
    assert sorted(resultats) == ["ABONNEMENT_NON_PAYABLE", "ok"], resultats
    assert abonnement_apres is not None
    assert abonnement_apres.statut == StatutAbonnement.ACTIF
    assert len(factures) == 1
    assert len(db.scalars(select(Paiement).where(Paiement.id_facture == factures[0].id_facture)).all()) == 1


def test_paiement_callback_nouvelle_session_et_suspension_simultanes(db) -> None:
    admin = creer_utilisateur(db, Role.ADMINISTRATEUR, email="admin.cb.susp@exemple.com")
    apprenant = creer_apprenant_pret(db, email="cb.susp@exemple.com", statut=StatutAbonnement.EN_ATTENTE)
    abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
    assert abonnement is not None
    date_fin = abonnement.date_fin
    instant = datetime.now(UTC)

    class FournisseurNouvelleSession:
        """Callback qui ouvre une session SQLAlchemy distincte et verrouille l'apprenant."""

        def traiter(self, montant, mode):
            with SessionLocal() as session:
                session.scalar(
                    select(Apprenant).where(Apprenant.id_user == apprenant.id_user).with_for_update(of=Apprenant)
                )
                session.commit()
            return True

    resultats = _en_parallele(
        [
            (
                _payer,
                (
                    apprenant.id_user,
                    abonnement.id_abonnement,
                    abonnement.id_formule,
                    "CLE-CB-SUSP",
                    instant,
                    FournisseurNouvelleSession(),
                ),
                {},
            ),
            (_suspendre, (abonnement.id_abonnement, admin.id_user, instant), {}),
        ]
    )

    assert set(resultats) <= {"ok", "ok:SUSPENDU", "TRANSITION_ABONNEMENT_INVALIDE"}
    db.expire_all()
    abonnement_apres = db.get(Abonnement, abonnement.id_abonnement)
    assert abonnement_apres is not None
    assert abonnement_apres.statut in {StatutAbonnement.ACTIF, StatutAbonnement.SUSPENDU}
    assert abonnement_apres.date_fin == date_fin


def test_reactivation_puis_nouvelle_suspension_conserve_la_date_fin(db) -> None:
    admin = creer_utilisateur(db, Role.ADMINISTRATEUR, email="admin.react@exemple.com")
    apprenant = creer_apprenant_pret(db, email="react.concurrent@exemple.com")
    abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
    assert abonnement is not None
    date_fin = abonnement.date_fin
    instant = datetime.now(UTC)
    suspendre_abonnement(db, id_abonnement=abonnement.id_abonnement, id_admin=admin.id_user, instant=instant)
    reactiver_abonnement(db, id_abonnement=abonnement.id_abonnement, id_admin=admin.id_user, instant=instant)
    suspendre_abonnement(db, id_abonnement=abonnement.id_abonnement, id_admin=admin.id_user, instant=instant)
    db.expire_all()
    abonnement = db.get(Abonnement, abonnement.id_abonnement)
    assert abonnement is not None
    assert abonnement.statut == StatutAbonnement.SUSPENDU
    assert abonnement.date_fin == date_fin
