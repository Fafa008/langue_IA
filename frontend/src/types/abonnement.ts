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
}
