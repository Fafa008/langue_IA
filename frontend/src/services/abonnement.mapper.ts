import type { Abonnement, StatutAbonnement } from "@/types/abonnement";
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
  /** Consommation attendue par US178 (absente d'AbonnementOut aujourd'hui). */
  heures_consommees?: number | null;
  /** Consommation attendue par US178 (absente d'AbonnementOut aujourd'hui). */
  ateliers_consommes?: number | null;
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
});
