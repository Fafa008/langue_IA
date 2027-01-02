import type { CodeLangue } from "./langue";

/* Classe « Formule » du paquetage Facturation. */

export interface Formule {
  idFormule: number;
  libelle: string;
  prixMensuel: number;
  dureeMois: number;
  quotaHeures: number;
  quotaAteliers: number;
  /** Langues couvertes par la formule. */
  langues: CodeLangue[];
}

/** Langue couverte par une formule dans l'administration (code + libellé renvoyés par l'API US180). */
export interface LangueFormule {
  code: string;
  libelle: string;
}

/**
 * Formule vue par l'administrateur (US180) : formulaire complet + état d'activation.
 * Les langues sont conservées avec leur libellé pour l'affichage et la pré-sélection du formulaire.
 */
export interface FormuleAdmin {
  idFormule: number;
  libelle: string;
  prixMensuel: number;
  dureeMois: number;
  quotaHeures: number;
  quotaAteliers: number;
  langues: LangueFormule[];
  estActif: boolean;
}

/** Filtres de la liste d'administration des formules (recherche sur le libellé, état, pagination). */
export interface FormulesAdminFiltres {
  recherche: string;
  /** null : actives et inactives. */
  estActif: boolean | null;
  /** Numéro de page, à partir de 1. */
  page: number;
  /** Taille de page (10, 20 ou 50). */
  taille: number;
}

/** Création d'une formule : les langues sont désignées par leur code (jamais par identifiant). */
export interface FormulePayload {
  libelle: string;
  prixMensuel: number;
  dureeMois: number;
  quotaHeures: number;
  quotaAteliers: number;
  langues: string[];
}

/**
 * Modification partielle d'une formule (PATCH). `langues` reste facultatif pour pouvoir ne pas
 * renvoyer une liste vide quand une formule du seed couvre toutes les langues.
 */
export type FormuleModification = Partial<Omit<FormulePayload, "langues">> & { langues?: string[] };

/** Valeurs saisies dans le formulaire « Nouvelle / Modifier formule ». */
export interface FormuleFormValues {
  libelle: string;
  prixMensuel: string;
  dureeMois: string;
  quotaHeures: string;
  quotaAteliers: string;
  /** Codes des langues cochées dans le référentiel GET /langues. */
  langues: string[];
}
