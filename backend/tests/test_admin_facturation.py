"""Tests des routes d'administration des abonnements et factures (US179)."""

import logging
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Abonnement,
    Facture,
    Formule,
    LigneFacture,
    LogIA,
    Reservation,
    Role,
    StatutAbonnement,
    StatutFacture,
    Utilisateur,
)
from app.services import ateliers as service_ateliers
from app.services.ateliers import CodeErreurAtelier, ErreurAtelier
from app.services.facturation import reactiver_abonnement, suspendre_abonnement
from app.services.quota_ia import CodeErreurQuotaIA, ErreurQuotaIA, verifier_acces_heures
from app.services.regles_ateliers import date_utc
from tests.conftest import creer_utilisateur, entete
from tests.fabriques_ateliers import creer_apprenant_pret, creer_atelier, creer_formateur
from tests.fabriques_facturation import creer_formule

API = "/api/v1/admin"
ROUTES_ADMIN = [
    ("GET", f"{API}/abonnements"),
    ("GET", f"{API}/factures"),
    ("GET", f"{API}/factures/999999"),
    ("POST", f"{API}/abonnements/999999/suspendre"),
    ("POST", f"{API}/abonnements/999999/reactiver"),
]


def _jour() -> date:
    return date_utc(datetime.now(UTC))


def _formule(db: Session, libelle: str = "Luxe") -> Formule:
    formule = db.scalar(select(Formule).where(Formule.libelle == libelle))
    assert formule is not None
    return formule


def _creer_abonnement(
    db: Session,
    apprenant: Utilisateur,
    *,
    statut: StatutAbonnement = StatutAbonnement.ACTIF,
    debut: date | None = None,
    fin: date | None = None,
    formule: Formule | None = None,
) -> Abonnement:
    jour = _jour()
    formule = formule or _formule(db)
    abonnement = Abonnement(
        id_apprenant=apprenant.id_user,
        id_formule=formule.id_formule,
        date_debut=debut if debut is not None else jour - timedelta(days=5),
        date_fin=fin if fin is not None else jour + timedelta(days=30),
        statut=statut,
        quota_heures=formule.quota_heures,
        quota_ateliers=formule.quota_ateliers,
    )
    db.add(abonnement)
    db.commit()
    db.refresh(abonnement)
    return abonnement


def _creer_facture(
    db: Session,
    abonnement: Abonnement,
    *,
    numero: str,
    emission: date,
    statut: StatutFacture = StatutFacture.PAYEE,
    avec_ligne: bool = False,
) -> Facture:
    total = Decimal("100000.00")
    paye = total if statut == StatutFacture.PAYEE else Decimal("0.00")
    facture = Facture(
        id_apprenant=abonnement.id_apprenant,
        id_abonnement=abonnement.id_abonnement,
        numero_facture=numero,
        date_emission=emission,
        date_echeance=emission,
        montant_remise=Decimal("0.00"),
        montant_total=total,
        montant_paye=paye,
        statut=statut,
        type_facture="ABONNEMENT",
        devise="MGA",
    )
    if avec_ligne:
        facture.lignes.append(
            LigneFacture(
                id_formule=abonnement.id_formule,
                designation="Abonnement Luxe",
                quantite=1,
                prix_unitaire=total,
                montant=total,
            )
        )
    db.add(facture)
    db.commit()
    db.refresh(facture)
    return facture


@pytest.mark.parametrize(("methode", "url"), ROUTES_ADMIN)
def test_routes_admin_sans_jeton_401(client: TestClient, methode: str, url: str) -> None:
    reponse = client.request(methode, url)
    assert reponse.status_code == 401


@pytest.mark.parametrize(
    ("methode", "gabarit"),
    [
        ("GET", f"{API}/abonnements"),
        ("GET", f"{API}/factures"),
        ("GET", f"{API}/factures/{{id_facture}}"),
        ("POST", f"{API}/abonnements/{{id_abonnement}}/suspendre"),
        ("POST", f"{API}/abonnements/{{id_abonnement}}/reactiver"),
    ],
)
def test_routes_admin_non_admin_403_sur_ses_propres_donnees(
    client: TestClient, db: Session, methode: str, gabarit: str
) -> None:
    apprenant = creer_utilisateur(db, email="proprietaire@exemple.com")
    abonnement = _creer_abonnement(db, apprenant)
    facture = _creer_facture(db, abonnement, numero="FAC/2026/00001", emission=_jour())
    formateur = creer_utilisateur(db, Role.FORMATEUR, email="formateur@exemple.com")
    url = gabarit.format(id_abonnement=abonnement.id_abonnement, id_facture=facture.id_facture)

    for utilisateur in (apprenant, formateur):
        reponse = client.request(methode, url, headers=entete(utilisateur))
        assert reponse.status_code == 403


@pytest.mark.parametrize(("methode", "url"), ROUTES_ADMIN)
def test_routes_admin_non_admin_403_meme_sur_identifiant_inconnu(
    client: TestClient, db: Session, methode: str, url: str
) -> None:
    apprenant = creer_utilisateur(db, email="apprenant@exemple.com")
    formateur = creer_utilisateur(db, Role.FORMATEUR, email="formateur@exemple.com")
    for utilisateur in (apprenant, formateur):
        reponse = client.request(methode, url, headers=entete(utilisateur))
        assert reponse.status_code == 403


def test_liste_abonnements_statut_effectif_et_filtres(client: TestClient, db: Session, admin_entete: dict) -> None:
    jour = _jour()
    luxe = _formule(db)
    autre = creer_formule(db, libelle="Admin Test")
    a = creer_utilisateur(db, email="a@exemple.com")
    b = creer_utilisateur(db, email="b@exemple.com")
    c = creer_utilisateur(db, email="c@exemple.com")
    d = creer_utilisateur(db, email="d@exemple.com")
    ab_a = _creer_abonnement(db, a, debut=jour - timedelta(days=10), fin=jour, formule=luxe)
    ab_b = _creer_abonnement(db, b, debut=jour - timedelta(days=10), fin=jour - timedelta(days=1), formule=luxe)
    ab_c = _creer_abonnement(
        db,
        c,
        statut=StatutAbonnement.SUSPENDU,
        debut=jour - timedelta(days=5),
        fin=jour + timedelta(days=10),
        formule=luxe,
    )
    ab_d = _creer_abonnement(db, d, debut=jour, fin=jour + timedelta(days=30), formule=autre)

    reponse = client.get(f"{API}/abonnements", params={"page_size": 50}, headers=admin_entete)
    assert reponse.status_code == 200
    corps = reponse.json()
    assert corps["total"] == 4
    assert (corps["page"], corps["page_size"]) == (1, 50)
    par_id = {item["id_abonnement"]: item for item in corps["items"]}
    assert par_id[ab_a.id_abonnement]["statut"] == "ACTIF"
    assert par_id[ab_b.id_abonnement]["statut"] == "EXPIRE"
    assert par_id[ab_c.id_abonnement]["statut"] == "SUSPENDU"
    assert par_id[ab_d.id_abonnement]["statut"] == "ACTIF"
    assert [item["id_abonnement"] for item in corps["items"]] == [
        ab_d.id_abonnement,
        ab_c.id_abonnement,
        ab_b.id_abonnement,
        ab_a.id_abonnement,
    ]

    actifs = client.get(f"{API}/abonnements", params={"statut": "ACTIF", "page_size": 50}, headers=admin_entete).json()
    assert {item["id_abonnement"] for item in actifs["items"]} == {ab_a.id_abonnement, ab_d.id_abonnement}
    assert actifs["total"] == 2

    expires = client.get(
        f"{API}/abonnements", params={"statut": "EXPIRE", "page_size": 50}, headers=admin_entete
    ).json()
    assert {item["id_abonnement"] for item in expires["items"]} == {ab_b.id_abonnement}
    assert expires["total"] == 1

    par_apprenant = client.get(
        f"{API}/abonnements",
        params={"id_apprenant": b.id_user, "page_size": 50},
        headers=admin_entete,
    ).json()
    assert [item["id_abonnement"] for item in par_apprenant["items"]] == [ab_b.id_abonnement]

    par_formule = client.get(
        f"{API}/abonnements",
        params={"id_formule": autre.id_formule, "page_size": 50},
        headers=admin_entete,
    ).json()
    assert [item["id_abonnement"] for item in par_formule["items"]] == [ab_d.id_abonnement]

    chevauchement_bornes = client.get(
        f"{API}/abonnements",
        params={"date_debut": jour, "date_fin": jour, "page_size": 50},
        headers=admin_entete,
    ).json()
    assert {item["id_abonnement"] for item in chevauchement_bornes["items"]} == {
        ab_a.id_abonnement,
        ab_c.id_abonnement,
        ab_d.id_abonnement,
    }
    hors_periode = client.get(
        f"{API}/abonnements",
        params={"date_debut": jour + timedelta(days=31), "date_fin": jour + timedelta(days=31)},
        headers=admin_entete,
    ).json()
    assert hors_periode["total"] == 0

    combiné = client.get(
        f"{API}/abonnements",
        params={
            "statut": "ACTIF",
            "id_apprenant": d.id_user,
            "id_formule": autre.id_formule,
            "date_debut": jour,
            "date_fin": jour,
        },
        headers=admin_entete,
    ).json()
    assert [item["id_abonnement"] for item in combiné["items"]] == [ab_d.id_abonnement]

    periode_inversee = client.get(
        f"{API}/abonnements",
        params={"date_debut": jour, "date_fin": jour - timedelta(days=1)},
        headers=admin_entete,
    )
    assert periode_inversee.status_code == 422


def test_liste_abonnements_pagination_et_liste_vide(client: TestClient, db: Session, admin_entete: dict) -> None:
    jour = _jour()
    crees = []
    for index in range(12):
        apprenant = creer_utilisateur(db, email=f"pag{index}@exemple.com")
        crees.append(
            _creer_abonnement(
                db,
                apprenant,
                debut=jour - timedelta(days=index + 1),
                fin=jour + timedelta(days=30),
            )
        )

    page1 = client.get(f"{API}/abonnements", params={"page": 1, "page_size": 10}, headers=admin_entete).json()
    page2 = client.get(f"{API}/abonnements", params={"page": 2, "page_size": 10}, headers=admin_entete).json()
    assert page1["total"] == page2["total"] == 12
    assert len(page1["items"]) == 10
    assert len(page2["items"]) == 2
    ids1 = [item["id_abonnement"] for item in page1["items"]]
    ids2 = [item["id_abonnement"] for item in page2["items"]]
    assert set(ids1).isdisjoint(ids2)
    assert ids1 + ids2 == [ab.id_abonnement for ab in crees]
    assert client.get(f"{API}/abonnements", params={"page_size": 15}, headers=admin_entete).status_code == 422
    assert client.get(f"{API}/abonnements", params={"page": 0}, headers=admin_entete).status_code == 422

    vide = client.get(
        f"{API}/abonnements",
        params={"statut": "EN_ATTENTE", "page_size": 50},
        headers=admin_entete,
    ).json()
    assert vide == {"items": [], "total": 0, "page": 1, "page_size": 50}


def test_liste_factures_filtres_periode_pagination_et_liste_vide(
    client: TestClient, db: Session, admin_entete: dict
) -> None:
    jour = _jour()
    apprenant1 = creer_utilisateur(db, email="f1@exemple.com")
    apprenant2 = creer_utilisateur(db, email="f2@exemple.com")
    ab1 = _creer_abonnement(db, apprenant1)
    ab2 = _creer_abonnement(db, apprenant2)
    f1 = _creer_facture(db, ab1, numero="FAC/2026/00001", emission=jour - timedelta(days=2))
    f2 = _creer_facture(db, ab2, numero="FAC/2026/00002", emission=jour)
    f3 = _creer_facture(
        db,
        ab1,
        numero="FAC/2026/00003",
        emission=jour - timedelta(days=1),
        statut=StatutFacture.EN_ATTENTE,
    )
    f4 = _creer_facture(db, ab2, numero="FAC/2026/00004", emission=jour - timedelta(days=10))

    reponse = client.get(f"{API}/factures", params={"page_size": 50}, headers=admin_entete)
    assert reponse.status_code == 200
    corps = reponse.json()
    assert corps["total"] == 4
    assert [item["id_facture"] for item in corps["items"]] == [
        f2.id_facture,
        f3.id_facture,
        f1.id_facture,
        f4.id_facture,
    ]
    assert {item["id_apprenant"] for item in corps["items"]} == {apprenant1.id_user, apprenant2.id_user}

    en_attente = client.get(
        f"{API}/factures", params={"statut": "EN_ATTENTE", "page_size": 50}, headers=admin_entete
    ).json()
    assert [item["id_facture"] for item in en_attente["items"]] == [f3.id_facture]

    periode = client.get(
        f"{API}/factures",
        params={
            "date_debut": jour - timedelta(days=2),
            "date_fin": jour - timedelta(days=1),
            "page_size": 50,
        },
        headers=admin_entete,
    ).json()
    assert {item["id_facture"] for item in periode["items"]} == {f1.id_facture, f3.id_facture}

    combinaison = client.get(
        f"{API}/factures",
        params={
            "statut": "PAYEE",
            "date_debut": jour - timedelta(days=2),
            "date_fin": jour,
            "page_size": 50,
        },
        headers=admin_entete,
    ).json()
    assert {item["id_facture"] for item in combinaison["items"]} == {f1.id_facture, f2.id_facture}

    page1 = client.get(f"{API}/factures", params={"page_size": 10}, headers=admin_entete).json()
    assert len(page1["items"]) == 4
    page_courte = client.get(f"{API}/factures", params={"page": 3, "page_size": 10}, headers=admin_entete)
    assert page_courte.status_code == 200
    assert page_courte.json()["items"] == []
    assert (
        client.get(
            f"{API}/factures",
            params={"date_debut": jour, "date_fin": jour - timedelta(days=1)},
            headers=admin_entete,
        ).status_code
        == 422
    )

    vide = client.get(f"{API}/factures", params={"statut": "ANNULEE", "page_size": 50}, headers=admin_entete).json()
    assert vide == {"items": [], "total": 0, "page": 1, "page_size": 50}


def test_liste_factures_pagination_stable(client: TestClient, db: Session, admin_entete: dict) -> None:
    jour = _jour()
    apprenant = creer_utilisateur(db, email="factures-pag@exemple.com")
    abonnement = _creer_abonnement(db, apprenant)
    crees = [_creer_facture(db, abonnement, numero=f"FAC/2026/{index:05d}", emission=jour) for index in range(1, 13)]

    page1 = client.get(f"{API}/factures", params={"page": 1, "page_size": 10}, headers=admin_entete).json()
    page2 = client.get(f"{API}/factures", params={"page": 2, "page_size": 10}, headers=admin_entete).json()
    assert page1["total"] == page2["total"] == 12
    assert len(page1["items"]) == 10
    assert len(page2["items"]) == 2
    ids1 = [item["id_facture"] for item in page1["items"]]
    ids2 = [item["id_facture"] for item in page2["items"]]
    assert set(ids1).isdisjoint(ids2)
    assert ids1 + ids2 == [facture.id_facture for facture in reversed(crees)]
    assert client.get(f"{API}/factures", params={"page_size": 15}, headers=admin_entete).status_code == 422


def test_detail_facture_admin_toute_facture_et_404(client: TestClient, db: Session, admin_entete: dict) -> None:
    apprenant = creer_utilisateur(db, email="facture-admin@exemple.com")
    abonnement = _creer_abonnement(db, apprenant)
    facture = _creer_facture(
        db,
        abonnement,
        numero="FAC/2026/00001",
        emission=_jour(),
        avec_ligne=True,
    )

    reponse = client.get(f"{API}/factures/{facture.id_facture}", headers=admin_entete)
    assert reponse.status_code == 200
    corps = reponse.json()
    assert corps["id_facture"] == facture.id_facture
    assert corps["id_apprenant"] == apprenant.id_user
    assert corps["numero_facture"] == "FAC/2026/00001"
    assert len(corps["lignes"]) == 1
    assert corps["lignes"][0]["designation"] == "Abonnement Luxe"

    inconnue = client.get(f"{API}/factures/999999", headers=admin_entete)
    assert inconnue.status_code == 404


def test_suspendre_actif_date_fin_aujourd_hui_et_conserver_les_champs(
    client: TestClient, db: Session, admin_entete: dict, admin: Utilisateur
) -> None:
    jour = _jour()
    apprenant = creer_utilisateur(db, email="suspension@exemple.com")
    abonnement = _creer_abonnement(db, apprenant, debut=jour - timedelta(days=5), fin=jour)
    abonnement.heures_consommees = Decimal("1.50")
    db.commit()
    date_fin = abonnement.date_fin
    quotas = (abonnement.quota_heures, abonnement.quota_ateliers)

    reponse = client.post(f"{API}/abonnements/{abonnement.id_abonnement}/suspendre", headers=admin_entete)
    assert reponse.status_code == 200
    corps = reponse.json()
    assert corps["statut"] == "SUSPENDU"
    assert corps["date_fin"] == date_fin.isoformat()
    db.expire_all()
    abonnement = db.get(Abonnement, abonnement.id_abonnement)
    assert abonnement is not None
    assert abonnement.statut == StatutAbonnement.SUSPENDU
    assert abonnement.date_fin == date_fin
    assert (abonnement.quota_heures, abonnement.quota_ateliers) == quotas
    assert abonnement.heures_consommees == Decimal("1.50")


def test_suspendre_actif_date_fin_hier_refuse_periode_terminee(
    client: TestClient, db: Session, admin_entete: dict
) -> None:
    jour = _jour()
    apprenant = creer_utilisateur(db, email="suspendu-expire@exemple.com")
    abonnement = _creer_abonnement(db, apprenant, fin=jour - timedelta(days=1))

    reponse = client.post(f"{API}/abonnements/{abonnement.id_abonnement}/suspendre", headers=admin_entete)
    assert reponse.status_code == 409
    corps = reponse.json()
    assert corps["code"] == "PERIODE_ABONNEMENT_TERMINEE"
    assert "detail" in corps
    db.expire_all()
    assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.ACTIF


@pytest.mark.parametrize(
    "statut",
    [StatutAbonnement.EN_ATTENTE, StatutAbonnement.SUSPENDU, StatutAbonnement.EXPIRE],
)
def test_suspendre_statut_non_actif_refuse_transition_invalide(
    client: TestClient, db: Session, admin_entete: dict, statut: StatutAbonnement
) -> None:
    apprenant = creer_utilisateur(db, email=f"susp-{statut.value}@exemple.com")
    abonnement = _creer_abonnement(db, apprenant, statut=statut)

    reponse = client.post(f"{API}/abonnements/{abonnement.id_abonnement}/suspendre", headers=admin_entete)
    assert reponse.status_code == 409
    assert reponse.json()["code"] == "TRANSITION_ABONNEMENT_INVALIDE"
    db.expire_all()
    assert db.get(Abonnement, abonnement.id_abonnement).statut == statut


def test_reactiver_suspendu_non_expire_date_fin_inchangee(client: TestClient, db: Session, admin_entete: dict) -> None:
    jour = _jour()
    apprenant = creer_utilisateur(db, email="reactivation@exemple.com")
    abonnement = _creer_abonnement(
        db,
        apprenant,
        statut=StatutAbonnement.SUSPENDU,
        debut=jour - timedelta(days=5),
        fin=jour,
    )
    date_fin = abonnement.date_fin

    reponse = client.post(f"{API}/abonnements/{abonnement.id_abonnement}/reactiver", headers=admin_entete)
    assert reponse.status_code == 200
    corps = reponse.json()
    assert corps["statut"] == "ACTIF"
    assert corps["date_fin"] == date_fin.isoformat()
    db.expire_all()
    abonnement = db.get(Abonnement, abonnement.id_abonnement)
    assert abonnement.statut == StatutAbonnement.ACTIF
    assert abonnement.date_fin == date_fin


def test_reactiver_suspendu_date_fin_hier_refuse_periode_terminee(
    client: TestClient, db: Session, admin_entete: dict
) -> None:
    jour = _jour()
    apprenant = creer_utilisateur(db, email="react-expire@exemple.com")
    abonnement = _creer_abonnement(
        db,
        apprenant,
        statut=StatutAbonnement.SUSPENDU,
        fin=jour - timedelta(days=1),
    )

    reponse = client.post(f"{API}/abonnements/{abonnement.id_abonnement}/reactiver", headers=admin_entete)
    assert reponse.status_code == 409
    assert reponse.json()["code"] == "PERIODE_ABONNEMENT_TERMINEE"
    db.expire_all()
    assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.SUSPENDU


@pytest.mark.parametrize(
    "statut",
    [StatutAbonnement.ACTIF, StatutAbonnement.EN_ATTENTE, StatutAbonnement.EXPIRE],
)
def test_reactiver_sans_etre_suspendu_refuse_transition_invalide(
    client: TestClient, db: Session, admin_entete: dict, statut: StatutAbonnement
) -> None:
    apprenant = creer_utilisateur(db, email=f"react-{statut.value}@exemple.com")
    abonnement = _creer_abonnement(db, apprenant, statut=statut)

    reponse = client.post(f"{API}/abonnements/{abonnement.id_abonnement}/reactiver", headers=admin_entete)
    assert reponse.status_code == 409
    assert reponse.json()["code"] == "TRANSITION_ABONNEMENT_INVALIDE"
    db.expire_all()
    assert db.get(Abonnement, abonnement.id_abonnement).statut == statut


def test_reactiver_refuse_si_un_autre_abonnement_est_actif(client: TestClient, db: Session, admin_entete: dict) -> None:
    jour = _jour()
    apprenant = creer_utilisateur(db, email="r37@exemple.com")
    suspendu = _creer_abonnement(
        db,
        apprenant,
        statut=StatutAbonnement.SUSPENDU,
        debut=jour - timedelta(days=5),
        fin=jour + timedelta(days=10),
    )
    autre_actif = _creer_abonnement(
        db,
        apprenant,
        statut=StatutAbonnement.ACTIF,
        debut=jour - timedelta(days=5),
        fin=jour + timedelta(days=10),
    )

    reponse = client.post(f"{API}/abonnements/{suspendu.id_abonnement}/reactiver", headers=admin_entete)
    assert reponse.status_code == 409
    assert reponse.json()["code"] == "ABONNEMENT_ACTIF_EXISTANT"
    db.expire_all()
    assert db.get(Abonnement, suspendu.id_abonnement).statut == StatutAbonnement.SUSPENDU
    assert db.get(Abonnement, autre_actif.id_abonnement).statut == StatutAbonnement.ACTIF


def test_reactiver_journalise_l_anomalie_r37_si_plusieurs_abonnements_actifs(
    client: TestClient,
    db: Session,
    admin_entete: dict,
    caplog: pytest.LogCaptureFixture,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    logger = logging.getLogger("app.services.facturation")
    monkeypatch.setattr(logger, "disabled", False)
    jour = _jour()
    apprenant = creer_utilisateur(db, email="r37-multiple@exemple.com")
    suspendu = _creer_abonnement(
        db,
        apprenant,
        statut=StatutAbonnement.SUSPENDU,
        debut=jour - timedelta(days=5),
        fin=jour + timedelta(days=10),
    )
    actifs = [
        _creer_abonnement(
            db,
            apprenant,
            statut=StatutAbonnement.ACTIF,
            debut=jour - timedelta(days=5),
            fin=jour + timedelta(days=10),
        )
        for _ in range(2)
    ]

    with caplog.at_level(logging.ERROR, logger="app.services.facturation"):
        reponse = client.post(f"{API}/abonnements/{suspendu.id_abonnement}/reactiver", headers=admin_entete)
    assert reponse.status_code == 409
    assert reponse.json()["code"] == "ABONNEMENT_ACTIF_EXISTANT"
    messages = [enregistrement.getMessage() for enregistrement in caplog.records]
    assert any(
        "Anomalie R37" in message
        and all(str(actif.id_abonnement) in message for actif in actifs)
        and "r37-multiple@exemple.com" not in message
        for message in messages
    )


def test_reactiver_autorise_si_le_seul_autre_abonnement_est_expire(
    client: TestClient, db: Session, admin_entete: dict
) -> None:
    jour = _jour()
    apprenant = creer_utilisateur(db, email="r37-expire@exemple.com")
    suspendu = _creer_abonnement(
        db,
        apprenant,
        statut=StatutAbonnement.SUSPENDU,
        debut=jour - timedelta(days=10),
        fin=jour + timedelta(days=10),
    )
    _creer_abonnement(
        db,
        apprenant,
        statut=StatutAbonnement.ACTIF,
        debut=jour - timedelta(days=10),
        fin=jour - timedelta(days=1),
    )

    reponse = client.post(f"{API}/abonnements/{suspendu.id_abonnement}/reactiver", headers=admin_entete)
    assert reponse.status_code == 200
    assert reponse.json()["statut"] == "ACTIF"


def test_suspendre_et_reactiver_abonnement_inconnu_404(client: TestClient, admin_entete: dict) -> None:
    for action in ("suspendre", "reactiver"):
        reponse = client.post(f"{API}/abonnements/999999/{action}", headers=admin_entete)
        assert reponse.status_code == 404
        assert reponse.json()["code"] == "ABONNEMENT_INTROUVABLE"
        assert "detail" in reponse.json()


def test_suspension_et_reactivation_journalisees_sans_donnee_personnelle(
    client: TestClient,
    db: Session,
    admin: Utilisateur,
    admin_entete: dict,
    caplog: pytest.LogCaptureFixture,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    logger = logging.getLogger("app.services.facturation")
    monkeypatch.setattr(logger, "disabled", False)
    jour = _jour()
    apprenant = creer_utilisateur(db, email="journal@exemple.com", prenom="Rova", nom="RAKOTO")
    abonnement = _creer_abonnement(
        db,
        apprenant,
        statut=StatutAbonnement.SUSPENDU,
        debut=jour - timedelta(days=5),
        fin=jour + timedelta(days=10),
    )
    with caplog.at_level(logging.INFO, logger="app.services.facturation"):
        assert (
            client.post(f"{API}/abonnements/{abonnement.id_abonnement}/reactiver", headers=admin_entete).status_code
            == 200
        )
        assert (
            client.post(f"{API}/abonnements/{abonnement.id_abonnement}/suspendre", headers=admin_entete).status_code
            == 200
        )
    messages = [enregistrement.getMessage() for enregistrement in caplog.records]
    assert any(
        "action=REACTIVATION" in message
        and f"id_admin={admin.id_user}" in message
        and f"id_abonnement={abonnement.id_abonnement}" in message
        for message in messages
    )
    assert any(
        "action=SUSPENSION" in message
        and f"id_admin={admin.id_user}" in message
        and f"id_abonnement={abonnement.id_abonnement}" in message
        for message in messages
    )
    assert all("journal@exemple.com" not in message and "RAKOTO" not in message for message in messages)


def test_effets_de_la_suspension_puis_reactivation_sur_reservations_et_ia(db: Session, admin: Utilisateur) -> None:
    apprenant = creer_apprenant_pret(db, email="effets@exemple.com", quota=3)
    abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
    assert abonnement is not None
    abonnement.heures_consommees = Decimal("1.50")
    db.commit()
    formateur = creer_formateur(db)
    atelier_avant = creer_atelier(db, formateur, dans=timedelta(days=3))
    atelier_pendant = creer_atelier(db, formateur, dans=timedelta(days=4))
    atelier_apres = creer_atelier(db, formateur, dans=timedelta(days=5))
    reservation_avant = service_ateliers.reserver(db, apprenant.id_user, atelier_avant.id_atelier)

    champs = (
        abonnement.date_fin,
        abonnement.quota_heures,
        abonnement.quota_ateliers,
        abonnement.heures_consommees,
    )
    suspendre_abonnement(db, id_abonnement=abonnement.id_abonnement, id_admin=admin.id_user)
    db.expire_all()
    abonnement = db.get(Abonnement, abonnement.id_abonnement)
    assert abonnement is not None
    assert abonnement.statut == StatutAbonnement.SUSPENDU
    assert (
        abonnement.date_fin,
        abonnement.quota_heures,
        abonnement.quota_ateliers,
        abonnement.heures_consommees,
    ) == champs

    reservation = db.get(Reservation, reservation_avant.id_reservation)
    assert reservation is not None
    assert reservation.statut.value == "CONFIRMEE"
    assert reservation.id_abonnement == abonnement.id_abonnement

    with pytest.raises(ErreurAtelier) as erreur_atelier:
        service_ateliers.reserver(db, apprenant.id_user, atelier_pendant.id_atelier)
    assert erreur_atelier.value.code == CodeErreurAtelier.ABONNEMENT_INACTIF
    assert db.scalars(select(Reservation).where(Reservation.id_atelier == atelier_pendant.id_atelier)).all() == []

    with pytest.raises(ErreurQuotaIA) as erreur_ia:
        verifier_acces_heures(apprenant.id_user)
    assert erreur_ia.value.code == CodeErreurQuotaIA.ABONNEMENT_INACTIF

    reactiver_abonnement(db, id_abonnement=abonnement.id_abonnement, id_admin=admin.id_user)
    db.expire_all()
    abonnement = db.get(Abonnement, abonnement.id_abonnement)
    assert abonnement is not None
    assert abonnement.statut == StatutAbonnement.ACTIF
    assert abonnement.heures_consommees == Decimal("1.50")

    reservation_apres = service_ateliers.reserver(db, apprenant.id_user, atelier_apres.id_atelier)
    assert reservation_apres.id_abonnement == abonnement.id_abonnement
    verifier_acces_heures(apprenant.id_user)
    assert db.scalar(select(LogIA).where(LogIA.id_apprenant == apprenant.id_user)) is None
