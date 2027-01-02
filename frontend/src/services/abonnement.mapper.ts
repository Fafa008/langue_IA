import type { Abonnement, AbonnementAdmin, StatutAbonnement } from "@/types/abonnement";
import { toFormule, type FormuleDto } from "./formule.mapper";

/* Classe « Abonnement » (paquetage Facturation) au format de l'API, avec sa Formule. */

export interface AbonnementDto {
  id_abonnement: number;
  date_debut: string;
  date_fin: string;
  statut: StatutAbonnement;
  quota_heures: number;
  quota_ateliers: number;
  formule: FormuleDto;
  /** Consommation exposée par GET /abonnements/me (AbonnementDetailOut, US176). */
  heures_consommees?: number | null;
  /** Consommation exposée par GET /abonnements/me (AbonnementDetailOut, US176). */
  ateliers_consommes?: number | null;
  /** Restant calculé par le backend (US176), jamais négatif. */
  quota_heures_restant?: number | null;
  /** Restant calculé par le backend (US176), jamais négatif. */
  quota_atelier_restant?: number | null;
}

export const toAbonnement = (dto: AbonnementDto): Abonnement => ({
  idAbonnement: dto.id_abonnement,
  dateDebut: dto.date_debut,
  dateFin: dto.date_fin,
  statut: dto.statut,
  quotaHeures: dto.quota_heures,
  quotaAteliers: dto.quota_ateliers,
  formule: toFormule(dto.formule),
  ...(typeof dto.heures_consommees === "number" ? { heuresConsommees: dto.heures_consommees } : {}),
  ...(typeof dto.ateliers_consommes === "number" ? { ateliersConsommes: dto.ateliers_consommes } : {}),
  ...(typeof dto.quota_heures_restant === "number" ? { quotaHeuresRestant: dto.quota_heures_restant } : {}),
  ...(typeof dto.quota_atelier_restant === "number" ? { quotaAtelierRestant: dto.quota_atelier_restant } : {}),
});

/** Abonnement vu par l'administration (US179) : identifiants apprenant/formule et heures consommées. */
export interface AbonnementAdminDto {
  id_abonnement: number;
  id_apprenant: number;
  id_formule: number;
  date_debut: string;
  date_fin: string;
  statut: StatutAbonnement;
  quota_heures: number;
  quota_ateliers: number;
  heures_consommees: number;
  formule: FormuleDto;
}

export const toAbonnementAdmin = (dto: AbonnementAdminDto): AbonnementAdmin => ({
  idAbonnement: dto.id_abonnement,
  idApprenant: dto.id_apprenant,
  idFormule: dto.id_formule,
  dateDebut: dto.date_debut,
  dateFin: dto.date_fin,
  statut: dto.statut,
  quotaHeures: dto.quota_heures,
  quotaAteliers: dto.quota_ateliers,
  heuresConsommees: dto.heures_consommees,
  formule: toFormule(dto.formule),
});
