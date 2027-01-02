import type { Formule, FormuleAdmin, LangueFormule } from "@/types/formule";
import type { CodeLangue } from "@/types/langue";

/* Classe « Formule » (paquetage Facturation) au format de l'API, partagée par les services qui la renvoient. */

export interface FormuleDto {
  id_formule: number;
  libelle: string;
  prix_mensuel: number;
  duree_mois: number;
  quota_heures: number;
  quota_ateliers: number;
  langues: { code: CodeLangue; libelle: string }[];
}

export const toFormule = (dto: FormuleDto): Formule => ({
  idFormule: dto.id_formule,
  libelle: dto.libelle,
  prixMensuel: dto.prix_mensuel,
  dureeMois: dto.duree_mois,
  quotaHeures: dto.quota_heures,
  quotaAteliers: dto.quota_ateliers,
  langues: dto.langues.map((l) => l.code),
});

/** Formule telle que renvoyée par l'administration (US180) : codes libres et état d'activation. */
export interface LangueFormuleDto {
  code: string;
  libelle: string;
}

export interface FormuleAdminDto {
  id_formule: number;
  libelle: string;
  prix_mensuel: number;
  duree_mois: number;
  quota_heures: number;
  quota_ateliers: number;
  langues: LangueFormuleDto[];
  est_actif: boolean;
}

const toLangueFormule = (dto: LangueFormuleDto): LangueFormule => ({ code: dto.code, libelle: dto.libelle });

export const toFormuleAdmin = (dto: FormuleAdminDto): FormuleAdmin => ({
  idFormule: dto.id_formule,
  libelle: dto.libelle,
  prixMensuel: dto.prix_mensuel,
  dureeMois: dto.duree_mois,
  quotaHeures: dto.quota_heures,
  quotaAteliers: dto.quota_ateliers,
  langues: dto.langues.map(toLangueFormule),
  estActif: dto.est_actif,
});
