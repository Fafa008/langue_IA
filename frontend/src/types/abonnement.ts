import type { Formule } from "./formule";

/* Classe « Abonnement » et énumération StatutAbonnement du paquetage Facturation. */

export type StatutAbonnement = "ACTIF" | "EXPIRE" | "SUSPENDU" | "EN_ATTENTE";

/** Souscrit par un Apprenant ; correspond à une Formule (quotas copiés à la souscription). */
export interface Abonnement {
  idAbonnement: number;
  /** Date ISO 8601 (AAAA-MM-JJ) */
  dateDebut: string;
  /** Date ISO 8601 (AAAA-MM-JJ) */
  dateFin: string;
  statut: StatutAbonnement;
  quotaHeures: number;
  quotaAteliers: number;
  formule: Formule;
  /**
   * Heures consommées sur le quota (US178). Absent si le backend ne l'expose pas encore :
   * l'écran le signale alors sans afficher de consommation inventée.
   */
  heuresConsommees?: number;
  /** Nombre d'ateliers consommés sur le quota (US178), absent si non exposé par le backend. */
  ateliersConsommes?: number;
  /** Heures IA restantes calculées par le backend (US176), si exposées. */
  quotaHeuresRestant?: number;
  /** Ateliers restants calculés par le backend (US176), si exposés. */
  quotaAtelierRestant?: number;
}

/** Abonnement vu par l'administrateur (US179) : identifiants apprenant/formule et consommation d'heures. */
export interface AbonnementAdmin {
  idAbonnement: number;
  idApprenant: number;
  idFormule: number;
  /** Date ISO 8601 (AAAA-MM-JJ) */
  dateDebut: string;
  /** Date ISO 8601 (AAAA-MM-JJ) */
  dateFin: string;
  /** Statut effectif calculé par le backend (un ACTIF expiré est présenté EXPIRE). */
  statut: StatutAbonnement;
  quotaHeures: number;
  quotaAteliers: number;
  /** Heures IA consommées, exposées par le backend US179. */
  heuresConsommees: number;
  formule: Formule;
}

/** Filtres de la liste d'administration des abonnements (contrat GET /admin/abonnements). */
export interface AbonnementsAdminFiltres {
  statut: StatutAbonnement | null;
  idApprenant: number | null;
  idFormule: number | null;
  /** Date ISO 8601 (AAAA-MM-JJ), incluse ; chevauchement si dateFin >= dateDebut. */
  dateDebut: string | null;
  dateFin: string | null;
  /** Numéro de page, à partir de 1. */
  page: number;
  /** Taille de page (10, 20 ou 50). */
  taille: number;
}
