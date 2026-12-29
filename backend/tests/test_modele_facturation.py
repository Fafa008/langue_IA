"""Tests des modèles, relations et contraintes PostgreSQL du module de facturation (US171)."""

from datetime import date, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import (
    Abonnement,
    Echeance,
    Facture,
    Formule,
    LigneFacture,
    ModePaiement,
    Paiement,
    Remise,
    Reservation,
    StatutAbonnement,
    StatutEcheance,
    StatutFacture,
    StatutPaiement,
)
from app.models.enums import CODES
from tests.conftest import creer_utilisateur
from tests.fabriques_ateliers import creer_atelier, creer_formateur

DEBUT = date(2026, 1, 1)
FIN = date(2026, 3, 31)


def _abonnement(db: Session, *, email: str = "rova@exemple.com", **valeurs) -> Abonnement:
    apprenant = creer_utilisateur(db, email=email)
    formule = db.scalar(select(Formule).where(Formule.libelle == "Luxe"))
    assert formule is not None
    donnees = {
        "id_apprenant": apprenant.id_user,
        "id_formule": formule.id_formule,
        "date_debut": DEBUT,
        "date_fin": FIN,
        "quota_heures": 12,
        "quota_ateliers": 3,
    }
    donnees.update(valeurs)
    abonnement = Abonnement(**donnees)
    db.add(abonnement)
    db.commit()
    db.refresh(abonnement)
    return abonnement


def _facture(db: Session, abonnement: Abonnement, **valeurs) -> Facture:
    donnees = {
        "id_apprenant": abonnement.id_apprenant,
        "id_abonnement": abonnement.id_abonnement,
        "numero_facture": "FAC/2026/00001",
        "date_emission": DEBUT,
        "date_echeance": date(2026, 1, 31),
        "montant_total": Decimal("100000.00"),
        "montant_paye": Decimal("0.00"),
        "montant_remise": Decimal("0.00"),
    }
    donnees.update(valeurs)
    facture = Facture(**donnees)
    db.add(facture)
    db.commit()
    db.refresh(facture)
    return facture


def _commit_invalide(db: Session) -> None:
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()


def test_codes_des_enumerations_respectent_la_convention_du_projet() -> None:
    assert CODES[StatutAbonnement] == {
        StatutAbonnement.ACTIF: 1,
        StatutAbonnement.EXPIRE: 2,
        StatutAbonnement.SUSPENDU: 3,
        StatutAbonnement.EN_ATTENTE: 4,
    }
    assert list(CODES[StatutFacture].values()) == [1, 2, 3, 4]
    assert list(CODES[StatutPaiement].values()) == [1, 2, 3, 4]
    assert list(CODES[StatutEcheance].values()) == [1, 2, 3, 4]


def test_relations_completes_et_valeurs_par_defaut(db: Session) -> None:
    abonnement = _abonnement(db)
    formule = db.get(Formule, abonnement.id_formule)
    assert formule is not None
    assert isinstance(formule.prix_mensuel, Decimal)
    assert abonnement.statut == StatutAbonnement.EN_ATTENTE
    assert abonnement.heures_consommees == Decimal("0.00")
    assert abonnement in formule.abonnements
    assert abonnement in abonnement.apprenant.abonnements

    remise = Remise(
        code="BIENVENUE10",
        pourcentage=Decimal("10.00"),
        date_debut=DEBUT,
        date_fin=FIN,
        motif="Offre de bienvenue",
    )
    mode = db.scalar(select(ModePaiement).where(ModePaiement.libelle == "MVola"))
    assert mode is not None  # les cinq modes sont chargés par le référentiel
    db.add(remise)
    db.commit()

    facture = Facture(
        id_apprenant=abonnement.id_apprenant,
        id_abonnement=abonnement.id_abonnement,
        remise=remise,
        numero_facture="FAC/2026/00001",
        date_emission=DEBUT,
        date_echeance=date(2026, 1, 31),
        montant_remise=Decimal("12000.00"),
        montant_total=Decimal("108000.00"),
        montant_paye=Decimal("0.00"),
        lignes=[
            LigneFacture(
                formule=formule,
                designation="Abonnement Luxe",
                quantite=2,
                prix_unitaire=Decimal("60000.00"),
                montant=Decimal("120000.00"),
            )
        ],
    )
    db.add(facture)
    db.commit()
    db.refresh(facture)
    echeance = Echeance(
        id_facture=facture.id_facture,
        date_prevue=date(2026, 1, 15),
        montant_du=Decimal("54000.00"),
    )
    db.add(echeance)
    db.commit()
    db.refresh(echeance)
    paiement = Paiement(
        id_facture=facture.id_facture,
        id_echeance=echeance.id_echeance,
        id_mode_paiement=mode.id_mode_paiement,
        montant=Decimal("54000.00"),
        reference="SIM-2026-0001",
    )
    db.add(paiement)
    db.commit()
    db.refresh(paiement)
    db.refresh(facture)
    db.refresh(echeance)
    db.refresh(mode)
    db.refresh(remise)
    db.refresh(formule)

    assert facture.statut == StatutFacture.EN_ATTENTE
    assert facture.type_facture == "ABONNEMENT"
    assert facture.devise == "MGA"
    assert facture.apprenant is abonnement.apprenant
    assert facture in abonnement.apprenant.factures
    assert facture.abonnement is abonnement
    assert facture in abonnement.factures
    assert facture.remise is remise
    assert facture in remise.factures
    assert [ligne.designation for ligne in facture.lignes] == ["Abonnement Luxe"]
    assert facture.lignes[0].facture is facture
    assert facture.lignes[0].formule is formule
    assert facture.lignes[0] in formule.lignes_facture
    assert facture.echeances == [echeance]
    assert echeance.facture is facture
    assert echeance.statut == StatutEcheance.EN_ATTENTE
    assert facture.paiements == [paiement]
    assert paiement.facture is facture
    assert paiement.echeance is echeance
    assert echeance.paiements == [paiement]
    assert paiement.mode_paiement is mode
    assert mode.paiements == [paiement]
    assert paiement.statut == StatutPaiement.EN_ATTENTE
    assert paiement.est_simule is True
    assert paiement.date_paiement is not None
    assert mode.est_actif is True


def test_statut_facture_coherent_avec_les_montants(db: Session) -> None:
    abonnement = _abonnement(db)
    facture = _facture(db, abonnement)

    facture.montant_paye = Decimal("40000.00")
    facture.statut = StatutFacture.PARTIELLEMENT_PAYEE
    db.commit()
    facture.montant_paye = Decimal("100000.00")
    facture.statut = StatutFacture.PAYEE
    db.commit()
    db.refresh(facture)
    assert facture.statut == StatutFacture.PAYEE


@pytest.mark.parametrize(
    ("montant_paye", "statut"),
    [
        (Decimal("0.00"), StatutFacture.PAYEE),
        (Decimal("100000.00"), StatutFacture.PARTIELLEMENT_PAYEE),
        (Decimal("0.00"), StatutFacture.PARTIELLEMENT_PAYEE),
        (Decimal("50000.00"), StatutFacture.EN_ATTENTE),
    ],
)
def test_refuse_un_statut_facture_incoherent(db: Session, montant_paye: Decimal, statut: StatutFacture) -> None:
    abonnement = _abonnement(db)
    facture = _facture(db, abonnement)
    facture.montant_paye = montant_paye
    facture.statut = statut
    _commit_invalide(db)


def test_refuse_un_montant_paye_superieur_au_total(db: Session) -> None:
    abonnement = _abonnement(db)
    facture = _facture(db, abonnement)
    facture.montant_paye = Decimal("100001.00")
    facture.statut = StatutFacture.ANNULEE
    _commit_invalide(db)


def test_refuse_une_ligne_facture_incoherente(db: Session) -> None:
    abonnement = _abonnement(db)
    facture = _facture(db, abonnement)
    db.add(
        LigneFacture(
            facture=facture,
            designation="Abonnement",
            quantite=2,
            prix_unitaire=Decimal("50000.00"),
            montant=Decimal("90000.00"),
        )
    )
    _commit_invalide(db)
    db.add(
        LigneFacture(
            facture=facture,
            designation="Abonnement",
            quantite=0,
            prix_unitaire=Decimal("50000.00"),
            montant=Decimal("0.00"),
        )
    )
    _commit_invalide(db)


def test_refuse_des_heures_consommees_hors_quota(db: Session) -> None:
    abonnement = _abonnement(db)
    abonnement.heures_consommees = Decimal("-0.01")
    _commit_invalide(db)
    abonnement.heures_consommees = Decimal("12.01")
    _commit_invalide(db)
    abonnement.date_fin = abonnement.date_debut - timedelta(days=1)
    _commit_invalide(db)


def test_remise_exclusivite_et_bornes(db: Session) -> None:
    valides = [
        Remise(code="POURCENT", pourcentage=Decimal("15.00"), date_debut=DEBUT, date_fin=FIN),
        Remise(code="FIXE", montant_fixe=Decimal("5000.00"), date_debut=DEBUT, date_fin=FIN),
    ]
    db.add_all(valides)
    db.commit()

    invalides = [
        Remise(
            code="DOUBLE",
            pourcentage=Decimal("10.00"),
            montant_fixe=Decimal("1000.00"),
            date_debut=DEBUT,
            date_fin=FIN,
        ),
        Remise(code="VIDE", date_debut=DEBUT, date_fin=FIN),
        Remise(code="TROP", pourcentage=Decimal("101.00"), date_debut=DEBUT, date_fin=FIN),
        Remise(code="NUL", montant_fixe=Decimal("0.00"), date_debut=DEBUT, date_fin=FIN),
        Remise(code="DATES", montant_fixe=Decimal("100.00"), date_debut=FIN, date_fin=DEBUT),
    ]
    for remise in invalides:
        db.add(remise)
        _commit_invalide(db)


def test_mode_paiement_libelle_unique(db: Session) -> None:
    db.add(ModePaiement(libelle="Chèque"))
    db.commit()
    db.add(ModePaiement(libelle="Chèque"))
    _commit_invalide(db)


def test_facture_numero_unique_et_format(db: Session) -> None:
    abonnement = _abonnement(db)
    _facture(db, abonnement)

    db.add(
        Facture(
            id_apprenant=abonnement.id_apprenant,
            id_abonnement=abonnement.id_abonnement,
            numero_facture="2026-00002",
            date_emission=DEBUT,
            date_echeance=date(2026, 1, 31),
            montant_total=Decimal("100000.00"),
        )
    )
    _commit_invalide(db)
    db.add(
        Facture(
            id_apprenant=abonnement.id_apprenant,
            id_abonnement=abonnement.id_abonnement,
            numero_facture="FAC/2026/00001",
            date_emission=DEBUT,
            date_echeance=date(2026, 1, 31),
            montant_total=Decimal("100000.00"),
        )
    )
    _commit_invalide(db)


def test_paiement_reference_et_echeance_valide_uniques(db: Session) -> None:
    abonnement = _abonnement(db)
    facture = _facture(db, abonnement)
    mode = db.scalar(select(ModePaiement).where(ModePaiement.libelle == "Carte bancaire"))
    assert mode is not None
    echeance = Echeance(
        id_facture=facture.id_facture,
        date_prevue=date(2026, 1, 15),
        montant_du=Decimal("50000.00"),
    )
    db.add(echeance)
    db.commit()
    db.refresh(echeance)

    db.add(
        Paiement(
            id_facture=facture.id_facture,
            id_echeance=echeance.id_echeance,
            id_mode_paiement=mode.id_mode_paiement,
            montant=Decimal("50000.00"),
            reference="SIM-ECHEC",
            statut=StatutPaiement.ECHOUE,
        )
    )
    db.commit()
    db.add(
        Paiement(
            id_facture=facture.id_facture,
            id_echeance=echeance.id_echeance,
            id_mode_paiement=mode.id_mode_paiement,
            montant=Decimal("50000.00"),
            reference="SIM-VALIDE-1",
            statut=StatutPaiement.VALIDE,
        )
    )
    db.commit()

    db.add(
        Paiement(
            id_facture=facture.id_facture,
            id_echeance=echeance.id_echeance,
            id_mode_paiement=mode.id_mode_paiement,
            montant=Decimal("50000.00"),
            reference="SIM-VALIDE-2",
            statut=StatutPaiement.VALIDE,
        )
    )
    _commit_invalide(db)
    db.add(
        Paiement(
            id_facture=facture.id_facture,
            id_mode_paiement=mode.id_mode_paiement,
            montant=Decimal("50000.00"),
            reference="SIM-VALIDE-1",
        )
    )
    _commit_invalide(db)


def test_echeance_montant_positif_et_cascade_facture(db: Session) -> None:
    abonnement = _abonnement(db)
    facture = _facture(db, abonnement)
    db.add(Echeance(id_facture=facture.id_facture, date_prevue=date(2026, 1, 15), montant_du=Decimal("0.00")))
    _commit_invalide(db)

    ligne = LigneFacture(
        facture=facture,
        designation="Abonnement",
        quantite=1,
        prix_unitaire=Decimal("100000.00"),
        montant=Decimal("100000.00"),
    )
    echeance = Echeance(
        id_facture=facture.id_facture,
        date_prevue=date(2026, 1, 15),
        montant_du=Decimal("50000.00"),
    )
    db.add_all([ligne, echeance])
    db.commit()
    id_ligne, id_echeance = ligne.id_ligne, echeance.id_echeance

    db.delete(facture)
    db.commit()
    assert db.scalar(select(LigneFacture.id_ligne).where(LigneFacture.id_ligne == id_ligne)) is None
    assert db.scalar(select(Echeance.id_echeance).where(Echeance.id_echeance == id_echeance)) is None


def test_relation_reservation_abonnement(db: Session) -> None:
    abonnement = _abonnement(db)
    formateur = creer_formateur(db)
    atelier = creer_atelier(db, formateur)
    reservation = Reservation(
        id_apprenant=abonnement.id_apprenant,
        id_atelier=atelier.id_atelier,
        id_abonnement=abonnement.id_abonnement,
    )
    db.add(reservation)
    db.commit()
    db.refresh(reservation)
    db.refresh(abonnement)

    assert reservation.abonnement is abonnement
    assert reservation in abonnement.reservations
