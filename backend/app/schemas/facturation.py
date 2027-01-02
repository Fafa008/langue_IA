"""Schémas Formule, Abonnement, facturation, paiement simulé et statistiques administrateur."""

from datetime import date, datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints

from app.models import StatutAbonnement, StatutEcheance, StatutFacture, StatutPaiement
from app.schemas.pedagogie import LangueOut
from app.schemas.utilisateurs import ApprenantOut
from app.services.facturation import ScenarioPaiementSimule


class LangueFormuleOut(BaseModel):
    """Langue couverte par une formule : { code, libelle } (format de GET /formules)."""

    model_config = ConfigDict(from_attributes=True)

    code: str
    libelle: str


class FormuleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id_formule: int
    libelle: str
    prix_mensuel: float
    duree_mois: int
    quota_heures: int
    quota_ateliers: int
    # Liste vide : la formule couvre toutes les langues
    langues: list[LangueFormuleOut]


class AbonnementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id_abonnement: int
    date_debut: date
    date_fin: date
    statut: StatutAbonnement
    quota_heures: int
    quota_ateliers: int
    formule: FormuleOut


# ----- Paiement simulé d'un abonnement -----


class PaiementSimuleIn(BaseModel):
    """Requête de paiement simulé : aucune donnée bancaire n'est acceptée (extra=forbid)."""

    model_config = ConfigDict(extra="forbid")

    id_formule: int
    cle_idempotence: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    mode_paiement: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
    scenario: ScenarioPaiementSimule


class ModePaiementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id_mode_paiement: int
    libelle: str


class LigneFactureOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id_ligne: int
    id_formule: int | None
    designation: str
    quantite: int
    prix_unitaire: float
    montant: float


class FactureOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id_facture: int
    id_apprenant: int
    id_abonnement: int
    numero_facture: str
    date_emission: date
    date_echeance: date
    montant_remise: float
    montant_total: float
    montant_paye: float
    statut: StatutFacture
    type_facture: str
    devise: str
    lignes: list[LigneFactureOut]


class PaiementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id_paiement: int
    id_facture: int
    id_echeance: int | None
    mode_paiement: ModePaiementOut
    date_paiement: datetime
    montant: float
    reference: str
    statut: StatutPaiement
    est_simule: bool


class PaiementSimuleOut(BaseModel):
    facture: FactureOut
    paiement: PaiementOut
    abonnement: AbonnementOut


# ----- Schémas de lecture US173 : abonnement et factures -----


class AbonnementDetailOut(BaseModel):
    """Détail de l'abonnement de l'apprenant connecté (GET /abonnements/me).

    Expose les quotas (limites), la consommation et le restant, séparément pour les heures IA et les ateliers.
    Les heures sont décimales (jamais arrondies en entier) ; le restant ne devient jamais négatif.
    """

    model_config = ConfigDict(from_attributes=True)

    id_abonnement: int
    date_debut: date
    date_fin: date
    statut: StatutAbonnement
    quota_heures: int
    quota_ateliers: int
    formule: FormuleOut
    heures_consommees: float | None = None
    quota_heures_restant: float | None = None
    ateliers_consommes: int | None = None
    quota_atelier_restant: int | None = None


class FactureListOut(BaseModel):
    """Élément de liste pour GET /factures : résumé adapté à la liste."""

    model_config = ConfigDict(from_attributes=True)

    id_facture: int
    numero_facture: str
    date_emission: date
    date_echeance: date
    montant_total: float
    montant_paye: float
    statut: StatutFacture
    type_facture: str
    devise: str


class FactureDetailOut(BaseModel):
    """Détail complet d'une facture (GET /factures/{id_facture}).

    Inclut les champs de `Facture` +, si présents, les paiements et les
    échéances (optionnelles, selon disponibilité en base).
    """

    model_config = ConfigDict(from_attributes=True)

    id_facture: int
    id_apprenant: int
    id_abonnement: int
    numero_facture: str
    date_emission: date
    date_echeance: date
    montant_remise: float
    montant_total: float
    montant_paye: float
    statut: StatutFacture
    type_facture: str
    devise: str
    lignes: list[LigneFactureOut]
    paiements: list[PaiementOut] | None = None
    echeances: list["EcheanceDetailOut"] | None = None


class EcheanceDetailOut(BaseModel):
    """Échéance d'une facture telle qu'elle apparaît dans le détail."""

    model_config = ConfigDict(from_attributes=True)

    id_echeance: int
    date_prevue: date
    montant_du: float
    statut: StatutEcheance


# ----- Administration des abonnements et factures (US179) -----


class AbonnementAdminOut(BaseModel):
    """Abonnement vu par l'administrateur, avec son statut effectif à la date du jour."""

    model_config = ConfigDict(from_attributes=True)

    id_abonnement: int
    id_apprenant: int
    id_formule: int
    date_debut: date
    date_fin: date
    statut: StatutAbonnement
    quota_heures: int
    quota_ateliers: int
    heures_consommees: float
    formule: FormuleOut


class PageAbonnementsAdmin(BaseModel):
    items: list[AbonnementAdminOut]
    total: int
    page: int
    page_size: int


class FactureAdminOut(BaseModel):
    """Facture vue par l'administrateur dans une liste paginée."""

    model_config = ConfigDict(from_attributes=True)

    id_facture: int
    id_apprenant: int
    id_abonnement: int
    numero_facture: str
    date_emission: date
    date_echeance: date
    montant_remise: float
    montant_total: float
    montant_paye: float
    statut: StatutFacture
    type_facture: str
    devise: str


class PageFacturesAdmin(BaseModel):
    items: list[FactureAdminOut]
    total: int
    page: int
    page_size: int


# ----- Tableau de bord : GET /admin/statistiques -----


class TotauxOut(BaseModel):
    utilisateurs: int
    apprenants: int
    formateurs: int
    ateliers_programmes: int


class ApprenantsParLangueOut(BaseModel):
    langue: LangueOut
    apprenants: int


class InscriptionApprenantOut(BaseModel):
    apprenant: ApprenantOut
    langues: list[LangueOut]
    abonnement: AbonnementOut | None


class StatistiquesOut(BaseModel):
    totaux: TotauxOut
    apprenants_par_langue: list[ApprenantsParLangueOut]
    dernieres_inscriptions: list[InscriptionApprenantOut]


class InscriptionsDuJourOut(BaseModel):
    date: date
    nombre: int
