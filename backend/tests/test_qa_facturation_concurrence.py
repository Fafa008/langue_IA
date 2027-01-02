"""QA US172 / T9-03 : concurrence réelle PostgreSQL du paiement simulé (sessions indépendantes et barrières)."""

import threading
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import func, select

from app.core.database import SessionLocal
from app.models import (
    Abonnement,
    CompteurFacture,
    Facture,
    LigneFacture,
    Paiement,
    StatutAbonnement,
    StatutFacture,
    StatutPaiement,
)
from app.services.facturation import (
    ErreurFacturation,
    ScenarioPaiementSimule,
    payer_abonnement_simule,
    reference_paiement_simule,
)
from tests.fabriques_facturation import (
    ajouter_abonnement,
    compter,
    creer_abonnement,
    formule_par_libelle,
)

ANNEE_CONCURRENCE = 2027


def _instantane(resultat) -> dict:
    return {
        "facture_id": resultat.facture.id_facture,
        "numero": resultat.facture.numero_facture,
        "facture_statut": resultat.facture.statut.value,
        "facture_total": str(resultat.facture.montant_total),
        "facture_paye": str(resultat.facture.montant_paye),
        "ligne_ids": tuple(ligne.id_ligne for ligne in resultat.facture.lignes),
        "id_apprenant": resultat.facture.id_apprenant,
        "paiement_id": resultat.paiement.id_paiement,
        "paiement_statut": resultat.paiement.statut.value,
        "paiement_montant": str(resultat.paiement.montant),
        "reference": resultat.paiement.reference,
        "abonnement_id": resultat.abonnement.id_abonnement,
        "abonnement_statut": resultat.abonnement.statut.value,
    }


def _payer_concurrent(
    session,
    *,
    id_apprenant: int,
    id_abonnement: int,
    id_formule: int,
    cle: str,
    scenario: ScenarioPaiementSimule = ScenarioPaiementSimule.SUCCES,
    aujourd_hui: date = date(ANNEE_CONCURRENCE, 4, 1),
) -> dict:
    resultat = payer_abonnement_simule(
        session,
        id_apprenant=id_apprenant,
        id_abonnement=id_abonnement,
        id_formule=id_formule,
        cle_idempotence=cle,
        libelle_mode_paiement="MVola",
        scenario=scenario,
        aujourd_hui=aujourd_hui,
    )
    return _instantane(resultat)


def _en_parallele(appels):
    """Exécute des appels dans des sessions PostgreSQL distinctes et renvoie les résultats indexés."""
    depart = threading.Barrier(len(appels))
    resultats: list[dict | str | None] = [None] * len(appels)
    erreurs_inattendues: list[BaseException] = []
    verrou = threading.Lock()

    def travail(index: int, fonction, kwargs) -> None:
        try:
            with SessionLocal() as session:
                depart.wait(timeout=15)
                resultat = fonction(session, **kwargs)
        except ErreurFacturation as erreur:
            resultat = erreur.code.value
        except BaseException as erreur:  # capture pour échouer explicitement après jointure
            with verrou:
                erreurs_inattendues.append(erreur)
            return
        resultats[index] = resultat

    fils = [
        threading.Thread(target=travail, args=(index, fonction, kwargs))
        for index, (fonction, kwargs) in enumerate(appels)
    ]
    for fil in fils:
        fil.start()
    for fil in fils:
        fil.join(timeout=60)
    assert all(not fil.is_alive() for fil in fils)
    assert erreurs_inattendues == []
    return resultats


def _verifier_coherence_facture_payee(db, *, facture_id: int, abonnement_id: int):
    db.expire_all()
    facture = db.get(Facture, facture_id)
    abonnement = db.get(Abonnement, abonnement_id)
    assert facture is not None and abonnement is not None
    lignes = db.scalars(select(LigneFacture).where(LigneFacture.id_facture == facture_id)).all()
    paiements = db.scalars(select(Paiement).where(Paiement.id_facture == facture_id)).all()
    assert facture.statut == StatutFacture.PAYEE
    assert facture.montant_total == Decimal("300000.00")
    assert facture.montant_paye == facture.montant_total == Decimal("300000.00")
    assert facture.id_abonnement == abonnement_id
    assert facture.id_apprenant == abonnement.id_apprenant
    assert abonnement.statut == StatutAbonnement.ACTIF
    assert len(lignes) == 1
    assert len(paiements) == 1
    ligne = lignes[0]
    paiement = paiements[0]
    assert ligne.id_facture == facture.id_facture == paiement.id_facture
    assert ligne.id_formule == abonnement.id_formule
    assert ligne.designation == "Abonnement Luxe"
    assert (ligne.quantite, ligne.prix_unitaire, ligne.montant) == (3, Decimal("100000.00"), Decimal("300000.00"))
    assert paiement.statut == StatutPaiement.VALIDE
    assert paiement.montant == facture.montant_total
    assert paiement.est_simule is True
    assert paiement.reference == reference_paiement_simule(facture.numero_facture)
    return facture, ligne, paiement


def _verifier_compteur(db, *, valeur: int) -> None:
    db.expire_all()
    assert compter(db, CompteurFacture) == 1
    compteur = db.get(CompteurFacture, ANNEE_CONCURRENCE)
    assert compteur is not None
    assert compteur.derniere_valeur == valeur


class TestConcurrenceMemeCle:
    def test_trois_demandes_simultanees_meme_cle_meme_abonnement(self, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        appel = {
            "id_apprenant": utilisateur.id_user,
            "id_abonnement": abonnement.id_abonnement,
            "id_formule": formule.id_formule,
            "cle": "CLE-QA-CONC-MEME-SUB",
        }

        resultats = _en_parallele([(_payer_concurrent, appel)] * 3)

        assert all(isinstance(resultat, dict) for resultat in resultats)
        assert resultats[0] == resultats[1] == resultats[2]
        gagnant = resultats[0]
        assert gagnant["facture_statut"] == "PAYEE"
        assert gagnant["paiement_statut"] == "VALIDE"
        assert gagnant["abonnement_statut"] == "ACTIF"
        assert gagnant["facture_total"] == gagnant["facture_paye"] == gagnant["paiement_montant"] == "300000.00"
        assert gagnant["numero"] == "FAC/2027/00001"
        assert gagnant["reference"] == "SIM-2027-00001"
        assert len(gagnant["ligne_ids"]) == 1
        assert gagnant["id_apprenant"] == utilisateur.id_user

        _verifier_coherence_facture_payee(
            db,
            facture_id=gagnant["facture_id"],
            abonnement_id=abonnement.id_abonnement,
        )
        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 1
        assert compter(db, Paiement) == 1
        _verifier_compteur(db, valeur=1)
        assert db.scalar(select(func.count()).select_from(Facture).where(Facture.cle_idempotence == appel["cle"])) == 1
        assert db.scalar(select(func.count()).select_from(Paiement).where(Paiement.reference == "SIM-2027-00001")) == 1

    def test_scenarios_opposes_simultanes_avec_la_meme_cle_restent_coherents(self, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        base = {
            "id_apprenant": utilisateur.id_user,
            "id_abonnement": abonnement.id_abonnement,
            "id_formule": formule.id_formule,
            "cle": "CLE-QA-CONC-MEME-SCENARIO",
        }

        resultats = _en_parallele(
            [
                (_payer_concurrent, {**base, "scenario": ScenarioPaiementSimule.SUCCES}),
                (_payer_concurrent, {**base, "scenario": ScenarioPaiementSimule.ECHEC}),
            ]
        )

        assert all(isinstance(resultat, dict) for resultat in resultats)
        assert resultats[0] == resultats[1]
        resultat = resultats[0]
        db.expire_all()
        facture = db.get(Facture, resultat["facture_id"])
        paiement = db.get(Paiement, resultat["paiement_id"])
        abonnement_db = db.get(Abonnement, abonnement.id_abonnement)
        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 1
        assert compter(db, Paiement) == 1
        _verifier_compteur(db, valeur=1)
        assert paiement.id_facture == facture.id_facture
        if facture.statut == StatutFacture.PAYEE:
            assert paiement.statut == StatutPaiement.VALIDE
            assert abonnement_db.statut == StatutAbonnement.ACTIF
            assert facture.montant_paye == Decimal("300000.00")
            assert resultat["abonnement_statut"] == "ACTIF"
        else:
            assert facture.statut == StatutFacture.EN_ATTENTE
            assert paiement.statut == StatutPaiement.ECHOUE
            assert abonnement_db.statut == StatutAbonnement.EN_ATTENTE
            assert facture.montant_paye == Decimal("0.00")
            assert resultat["abonnement_statut"] == "EN_ATTENTE"

    def test_deux_abonnements_du_meme_apprenant_meme_cle_simultanee(self, db):
        utilisateur, abonnement_1, formule = creer_abonnement(db)
        abonnement_2 = ajouter_abonnement(db, utilisateur, formule)
        appels = [
            (
                _payer_concurrent,
                {
                    "id_apprenant": utilisateur.id_user,
                    "id_abonnement": abonnement.id_abonnement,
                    "id_formule": formule.id_formule,
                    "cle": "CLE-QA-CONC-DEUX-ABOS",
                },
            )
            for abonnement in (abonnement_1, abonnement_2)
        ]

        resultats = _en_parallele(appels)

        assert all(isinstance(resultat, dict) for resultat in resultats)
        assert resultats[0] == resultats[1]
        gagnant = resultats[0]
        assert gagnant["abonnement_id"] in {abonnement_1.id_abonnement, abonnement_2.id_abonnement}
        assert gagnant["abonnement_statut"] == "ACTIF"
        facture, _ligne, _paiement = _verifier_coherence_facture_payee(
            db,
            facture_id=gagnant["facture_id"],
            abonnement_id=gagnant["abonnement_id"],
        )
        assert facture.id_apprenant == utilisateur.id_user
        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 1
        assert compter(db, Paiement) == 1
        _verifier_compteur(db, valeur=1)
        actifs = db.scalars(
            select(Abonnement).where(
                Abonnement.id_apprenant == utilisateur.id_user,
                Abonnement.statut == StatutAbonnement.ACTIF,
            )
        ).all()
        assert [abonnement.id_abonnement for abonnement in actifs] == [gagnant["abonnement_id"]]
        autre = abonnement_2 if gagnant["abonnement_id"] == abonnement_1.id_abonnement else abonnement_1
        db.expire_all()
        assert db.get(Abonnement, autre.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_deux_abonnements_meme_apprenant_meme_cle_formules_differentes(self, db):
        utilisateur, abonnement_luxe, luxe = creer_abonnement(db)
        simple = formule_par_libelle(db, "Simple")
        abonnement_simple = ajouter_abonnement(db, utilisateur, simple)

        resultats = _en_parallele(
            [
                (
                    _payer_concurrent,
                    {
                        "id_apprenant": utilisateur.id_user,
                        "id_abonnement": abonnement_luxe.id_abonnement,
                        "id_formule": luxe.id_formule,
                        "cle": "CLE-QA-CONC-DEUX-FORMULES",
                    },
                ),
                (
                    _payer_concurrent,
                    {
                        "id_apprenant": utilisateur.id_user,
                        "id_abonnement": abonnement_simple.id_abonnement,
                        "id_formule": simple.id_formule,
                        "cle": "CLE-QA-CONC-DEUX-FORMULES",
                    },
                ),
            ]
        )

        gagnants = [resultat for resultat in resultats if isinstance(resultat, dict)]
        rejets = [resultat for resultat in resultats if isinstance(resultat, str)]
        assert len(gagnants) == 1
        assert rejets == ["FORMULE_INCOMPATIBLE"]
        gagnant = gagnants[0]
        db.expire_all()
        facture = db.get(Facture, gagnant["facture_id"])
        abonnement_gagnant = db.get(Abonnement, gagnant["abonnement_id"])
        abonnement_perdant = (
            abonnement_simple if gagnant["abonnement_id"] == abonnement_luxe.id_abonnement else abonnement_luxe
        )
        formule_gagnante = luxe if abonnement_gagnant.id_formule == luxe.id_formule else simple
        montant_attendu = (
            Decimal("300000.00") if formule_gagnante.id_formule == luxe.id_formule else Decimal("60000.00")
        )
        lignes = db.scalars(select(LigneFacture).where(LigneFacture.id_facture == facture.id_facture)).all()
        paiements = db.scalars(select(Paiement).where(Paiement.id_facture == facture.id_facture)).all()
        assert facture.statut == StatutFacture.PAYEE
        assert facture.montant_total == facture.montant_paye == montant_attendu
        assert len(lignes) == 1 and len(paiements) == 1
        assert lignes[0].id_formule == formule_gagnante.id_formule
        assert lignes[0].montant == montant_attendu
        assert paiements[0].statut == StatutPaiement.VALIDE
        assert paiements[0].montant == montant_attendu
        assert abonnement_gagnant.statut == StatutAbonnement.ACTIF
        assert db.get(Abonnement, abonnement_perdant.id_abonnement).statut == StatutAbonnement.EN_ATTENTE
        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 1
        assert compter(db, Paiement) == 1
        _verifier_compteur(db, valeur=1)


class TestConcurrenceClesDifferentes:
    @pytest.mark.parametrize("nb_concurrents", [2, 4])
    def test_plusieurs_cles_differentes_sur_le_meme_abonnement(self, db, nb_concurrents):
        utilisateur, abonnement, formule = creer_abonnement(db)
        cles = [f"CLE-QA-CONC-DIFF-{index}" for index in range(nb_concurrents)]
        appels = [
            (
                _payer_concurrent,
                {
                    "id_apprenant": utilisateur.id_user,
                    "id_abonnement": abonnement.id_abonnement,
                    "id_formule": formule.id_formule,
                    "cle": cle,
                },
            )
            for cle in cles
        ]

        resultats = _en_parallele(appels)

        gagnants = [resultat for resultat in resultats if isinstance(resultat, dict)]
        rejets = [resultat for resultat in resultats if isinstance(resultat, str)]
        assert len(gagnants) == 1
        assert rejets == ["ABONNEMENT_NON_PAYABLE"] * (nb_concurrents - 1)
        gagnant = gagnants[0]
        assert gagnant["numero"] == "FAC/2027/00001"
        assert gagnant["reference"] == "SIM-2027-00001"
        assert gagnant["facture_statut"] == "PAYEE"
        assert gagnant["paiement_statut"] == "VALIDE"
        assert gagnant["abonnement_statut"] == "ACTIF"
        assert gagnant["facture_total"] == gagnant["facture_paye"] == gagnant["paiement_montant"] == "300000.00"
        assert gagnant["abonnement_id"] == abonnement.id_abonnement
        assert len(gagnant["ligne_ids"]) == 1

        facture, _ligne, _paiement = _verifier_coherence_facture_payee(
            db,
            facture_id=gagnant["facture_id"],
            abonnement_id=abonnement.id_abonnement,
        )
        assert facture.cle_idempotence in cles
        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 1
        assert compter(db, Paiement) == 1
        _verifier_compteur(db, valeur=1)
        factures = db.scalars(select(Facture)).all()
        paiements = db.scalars(select(Paiement)).all()
        assert len(factures) == 1
        assert len(paiements) == 1
        assert sum((facture.montant_paye for facture in factures), Decimal("0.00")) == Decimal("300000.00")
        assert sum(
            (paiement.montant for paiement in paiements if paiement.statut == StatutPaiement.VALIDE),
            Decimal("0.00"),
        ) == Decimal("300000.00")
        assert len({facture.numero_facture for facture in factures}) == 1
        assert len({paiement.reference for paiement in paiements}) == 1

    def test_plusieurs_apprenants_simultanes_avec_la_meme_cle_ont_des_numeros_distincts(self, db):
        donnees = [creer_abonnement(db, email=f"qa-conc-apprenant-{index}@exemple.com") for index in range(3)]
        appels = [
            (
                _payer_concurrent,
                {
                    "id_apprenant": utilisateur.id_user,
                    "id_abonnement": abonnement.id_abonnement,
                    "id_formule": formule.id_formule,
                    "cle": "CLE-QA-CONC-PARTAGEE",
                },
            )
            for utilisateur, abonnement, formule in donnees
        ]

        resultats = _en_parallele(appels)

        assert all(isinstance(resultat, dict) for resultat in resultats)
        assert sorted(resultat["numero"] for resultat in resultats) == [
            "FAC/2027/00001",
            "FAC/2027/00002",
            "FAC/2027/00003",
        ]
        assert sorted(resultat["reference"] for resultat in resultats) == [
            "SIM-2027-00001",
            "SIM-2027-00002",
            "SIM-2027-00003",
        ]
        assert len({resultat["facture_id"] for resultat in resultats}) == 3
        assert len({resultat["paiement_id"] for resultat in resultats}) == 3
        assert len({resultat["abonnement_id"] for resultat in resultats}) == 3
        assert all(resultat["facture_statut"] == "PAYEE" for resultat in resultats)
        assert all(resultat["paiement_statut"] == "VALIDE" for resultat in resultats)
        assert all(resultat["abonnement_statut"] == "ACTIF" for resultat in resultats)
        assert all(resultat["facture_total"] == "300000.00" for resultat in resultats)

        correspondance = {
            abonnement.id_abonnement: utilisateur.id_user for utilisateur, abonnement, _formule in donnees
        }
        for resultat in resultats:
            facture, _ligne, _paiement = _verifier_coherence_facture_payee(
                db,
                facture_id=resultat["facture_id"],
                abonnement_id=resultat["abonnement_id"],
            )
            assert facture.id_apprenant == correspondance[facture.id_abonnement]
            assert resultat["id_apprenant"] == facture.id_apprenant

        assert compter(db, Facture) == 3
        assert compter(db, LigneFacture) == 3
        assert compter(db, Paiement) == 3
        _verifier_compteur(db, valeur=3)
        db.expire_all()
        assert all(
            db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.ACTIF
            for _utilisateur, abonnement, _formule in donnees
        )
        montant_total = sum(
            (facture.montant_paye for facture in db.scalars(select(Facture)).all()),
            Decimal("0.00"),
        )
        assert montant_total == Decimal("900000.00")
