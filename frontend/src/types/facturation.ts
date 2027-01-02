import type { Abonnement } from "./abonnement";

/* Facturation : modes de paiement, facture, paiement et résultat du paiement simulé (US172/US177/US178). */

export type StatutFacture = "EN_ATTENTE" | "PARTIELLEMENT_PAYEE" | "PAYEE" | "ANNULEE";
export type StatutPaiement = "EN_ATTENTE" | "VALIDE" | "ECHOUE" | "REMBOURSE";
export type StatutEcheance = "EN_ATTENTE" | "PAYEE" | "EN_RETARD" | "ANNULEE";

export interface ModePaiement {
  idModePaiement: number;
  libelle: string;
}

export interface LigneFacture {
  idLigne: number;
  idFormule: number | null;
  designation: string;
  quantite: number;
  prixUnitaire: number;
  montant: number;
}

export interface Facture {
  idFacture: number;
  idApprenant: number;
  idAbonnement: number;
  numeroFacture: string;
  /** Date ISO 8601 (AAAA-MM-JJ) */
  dateEmission: string;
  /** Date ISO 8601 (AAAA-MM-JJ) */
  dateEcheance: string;
  montantRemise: number;
  montantTotal: number;
  montantPaye: number;
  statut: StatutFacture;
  typeFacture: string;
  devise: string;
  lignes: LigneFacture[];
}

/** Échéance d'une facture (contrat attendu par US178, présente seulement sur le détail). */
export interface Echeance {
  idEcheance: number;
  idFacture: number;
  /** Date ISO 8601 (AAAA-MM-JJ) */
  datePrevue: string;
  montantDu: number;
  statut: StatutEcheance;
}

export interface Paiement {
  idPaiement: number;
  idFacture: number;
  idEcheance: number | null;
  modePaiement: ModePaiement;
  /** Date ISO 8601 */
  datePaiement: string;
  montant: number;
  reference: string;
  statut: StatutPaiement;
  estSimule: boolean;
}

/** Facture détaillée : champs de `Facture` + paiements et, si présentes, échéances (US178). */
export interface FactureDetail extends Facture {
  paiements?: Paiement[];
  echeances?: Echeance[];
}

/** Facture vue par l'administrateur dans la liste paginée (sans les lignes de détail). */
export type FactureAdmin = Omit<Facture, "lignes">;

/** Filtres de la liste d'administration des factures (contrat GET /admin/factures). */
export interface FacturesAdminFiltres {
  statut: StatutFacture | null;
  /** Date ISO 8601 (AAAA-MM-JJ), incluse, sur date_emission. */
  dateDebut: string | null;
  dateFin: string | null;
  /** Numéro de page, à partir de 1. */
  page: number;
  /** Taille de page (10, 20 ou 50). */
  taille: number;
}

export interface ResultatPaiementSimule {
  facture: Facture;
  paiement: Paiement;
  abonnement: Abonnement;
}

export interface PaiementSimulePayload {
  idAbonnement: number;
  idFormule: number;
  cleIdempotence: string;
  /** Libellé exact du mode choisi parmi ceux renvoyés par le backend. */
  modePaiement: string;
}
