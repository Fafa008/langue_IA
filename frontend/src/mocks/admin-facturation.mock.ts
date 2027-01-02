import { ApiError } from "@/lib/api-client";
import type { AbonnementAdmin, AbonnementsAdminFiltres, StatutAbonnement } from "@/types/abonnement";
import type { FactureAdmin, FactureDetail, FacturesAdminFiltres } from "@/types/facturation";
import type { FormuleAdmin, FormuleModification, FormulePayload, FormulesAdminFiltres, LangueFormule } from "@/types/formule";
import type { Paginated } from "@/types/pagination";
import { delay } from "./delay";

/* Administration simulée de la facturation (NEXT_PUBLIC_MODE=demo) : abonnements, factures et formules. */

const LANGUES: LangueFormule[] = [
  { code: "fr", libelle: "Français" },
  { code: "en", libelle: "Anglais" },
  { code: "zh", libelle: "Mandarin" },
  { code: "it", libelle: "Italien" },
  { code: "de", libelle: "Allemand" },
];

const languesParCodes = (codes: string[]): LangueFormule[] =>
  codes.flatMap((code) => {
    const langue = LANGUES.find((l) => l.code === code.toLowerCase());
    return langue ? [{ ...langue }] : [];
  });

let formules: FormuleAdmin[] = [
  {
    idFormule: 1,
    libelle: "Essentiel",
    prixMensuel: 140000,
    dureeMois: 3,
    quotaHeures: 20,
    quotaAteliers: 4,
    langues: languesParCodes(["en", "fr"]),
    estActif: true,
  },
  {
    idFormule: 2,
    libelle: "Premium",
    prixMensuel: 180000,
    dureeMois: 3,
    quotaHeures: 30,
    quotaAteliers: 8,
    langues: languesParCodes(["en", "fr", "zh"]),
    estActif: true,
  },
  {
    idFormule: 3,
    libelle: "Découverte",
    prixMensuel: 90000,
    dureeMois: 1,
    quotaHeures: 8,
    quotaAteliers: 1,
    langues: languesParCodes(["fr"]),
    estActif: false,
  },
];
let prochainIdFormule = 4;

const dateRelative = (jours: number): string => {
  const date = new Date();
  date.setDate(date.getDate() + jours);
  return date.toISOString().slice(0, 10);
};

const formuleAbregee = (formule: FormuleAdmin) => ({
  idFormule: formule.idFormule,
  libelle: formule.libelle,
  prixMensuel: formule.prixMensuel,
  dureeMois: formule.dureeMois,
  quotaHeures: formule.quotaHeures,
  quotaAteliers: formule.quotaAteliers,
  langues: formule.langues.map((l) => l.code) as ("fr" | "en" | "zh" | "it" | "de")[],
});

let abonnements: AbonnementAdmin[] = [
  {
    idAbonnement: 12,
    idApprenant: 1,
    idFormule: 2,
    dateDebut: dateRelative(-20),
    dateFin: dateRelative(70),
    statut: "ACTIF",
    quotaHeures: 30,
    quotaAteliers: 8,
    heuresConsommees: 5.5,
    formule: formuleAbregee(formules[1]),
  },
  {
    idAbonnement: 11,
    idApprenant: 101,
    idFormule: 1,
    dateDebut: dateRelative(-60),
    dateFin: dateRelative(30),
    statut: "SUSPENDU",
    quotaHeures: 20,
    quotaAteliers: 4,
    heuresConsommees: 12,
    formule: formuleAbregee(formules[0]),
  },
  {
    idAbonnement: 10,
    idApprenant: 104,
    idFormule: 2,
    dateDebut: dateRelative(-150),
    dateFin: dateRelative(-60),
    statut: "EXPIRE",
    quotaHeures: 30,
    quotaAteliers: 8,
    heuresConsommees: 30,
    formule: formuleAbregee(formules[1]),
  },
  {
    idAbonnement: 13,
    idApprenant: 107,
    idFormule: 1,
    dateDebut: dateRelative(0),
    dateFin: dateRelative(90),
    statut: "EN_ATTENTE",
    quotaHeures: 20,
    quotaAteliers: 4,
    heuresConsommees: 0,
    formule: formuleAbregee(formules[0]),
  },
];

let factures: FactureAdmin[] = [
  {
    idFacture: 15,
    idApprenant: 1,
    idAbonnement: 12,
    numeroFacture: "FAC/2026/00015",
    dateEmission: dateRelative(-20),
    dateEcheance: dateRelative(-20),
    montantRemise: 0,
    montantTotal: 540000,
    montantPaye: 540000,
    statut: "PAYEE",
    typeFacture: "ABONNEMENT",
    devise: "MGA",
  },
  {
    idFacture: 14,
    idApprenant: 101,
    idAbonnement: 11,
    numeroFacture: "FAC/2026/00014",
    dateEmission: dateRelative(-60),
    dateEcheance: dateRelative(-30),
    montantRemise: 0,
    montantTotal: 420000,
    montantPaye: 140000,
    statut: "PARTIELLEMENT_PAYEE",
    typeFacture: "ABONNEMENT",
    devise: "MGA",
  },
  {
    idFacture: 13,
    idApprenant: 107,
    idAbonnement: 13,
    numeroFacture: "FAC/2026/00013",
    dateEmission: dateRelative(0),
    dateEcheance: dateRelative(0),
    montantRemise: 0,
    montantTotal: 420000,
    montantPaye: 0,
    statut: "EN_ATTENTE",
    typeFacture: "ABONNEMENT",
    devise: "MGA",
  },
];

const detailsFactures = new Map<number, FactureDetail>([
  [
    15,
    {
      ...factures[0],
      lignes: [
        {
          idLigne: 1,
          idFormule: 2,
          designation: "Abonnement Premium",
          quantite: 3,
          prixUnitaire: 180000,
          montant: 540000,
        },
      ],
      paiements: [
        {
          idPaiement: 1,
          idFacture: 15,
          idEcheance: null,
          modePaiement: { idModePaiement: 2, libelle: "MVola" },
          datePaiement: new Date().toISOString(),
          montant: 540000,
          reference: "SIM-2026-00015",
          statut: "VALIDE",
          estSimule: true,
        },
      ],
    },
  ],
  [
    14,
    {
      ...factures[1],
      lignes: [
        {
          idLigne: 2,
          idFormule: 1,
          designation: "Abonnement Essentiel",
          quantite: 3,
          prixUnitaire: 140000,
          montant: 420000,
        },
      ],
      paiements: [
        {
          idPaiement: 2,
          idFacture: 14,
          idEcheance: 1,
          modePaiement: { idModePaiement: 1, libelle: "Espèces" },
          datePaiement: new Date().toISOString(),
          montant: 140000,
          reference: "SIM-2026-00014",
          statut: "VALIDE",
          estSimule: true,
        },
      ],
      echeances: [{ idEcheance: 1, idFacture: 14, datePrevue: dateRelative(-30), montantDu: 140000, statut: "PAYEE" }],
    },
  ],
  [13, { ...factures[2], lignes: [] }],
]);

function paginer<T>(items: T[], page: number, taille: number): Paginated<T> {
  return { items: items.slice((page - 1) * taille, page * taille), total: items.length, page, taille };
}

function trouverFormule(idFormule: number): FormuleAdmin {
  const formule = formules.find((f) => f.idFormule === idFormule);
  if (!formule) {
    throw new ApiError(404, "Formule introuvable.", "Formule introuvable.", false, "FORMULE_INTROUVABLE");
  }
  return formule;
}

function verifierLangues(langues: string[] | undefined): void {
  if (!langues) return;
  if (langues.length === 0) {
    throw new ApiError(422, "Indiquez au moins une langue.", "Indiquez au moins une langue.");
  }
  const inconnues = langues.filter((code) => !LANGUES.some((l) => l.code === code.toLowerCase()));
  if (inconnues.length > 0) {
    const message = `Langue inconnue : ${inconnues.join(", ")}.`;
    throw new ApiError(422, message, message, false, "LANGUE_INCONNUE");
  }
}

function appliquerModification(formule: FormuleAdmin, payload: FormuleModification): FormuleAdmin {
  verifierLangues(payload.langues);
  return {
    ...formule,
    ...(payload.libelle !== undefined && { libelle: payload.libelle }),
    ...(payload.prixMensuel !== undefined && { prixMensuel: payload.prixMensuel }),
    ...(payload.dureeMois !== undefined && { dureeMois: payload.dureeMois }),
    ...(payload.quotaHeures !== undefined && { quotaHeures: payload.quotaHeures }),
    ...(payload.quotaAteliers !== undefined && { quotaAteliers: payload.quotaAteliers }),
    ...(payload.langues !== undefined && { langues: languesParCodes(payload.langues) }),
  };
}

export const adminFormulesMock = {
  async lister(filtres: FormulesAdminFiltres): Promise<Paginated<FormuleAdmin>> {
    await delay(300);
    const terme = filtres.recherche.trim().toLowerCase();
    const resultats = formules.filter(
      (f) =>
        (!terme || f.libelle.toLowerCase().includes(terme)) &&
        (filtres.estActif === null || f.estActif === filtres.estActif),
    );
    return paginer(resultats.map((f) => ({ ...f, langues: f.langues.map((l) => ({ ...l })) })), filtres.page, filtres.taille);
  },

  async detail(idFormule: number): Promise<FormuleAdmin> {
    await delay(200);
    const formule = trouverFormule(idFormule);
    return { ...formule, langues: formule.langues.map((l) => ({ ...l })) };
  },

  async creer(payload: FormulePayload): Promise<FormuleAdmin> {
    await delay(500);
    verifierLangues(payload.langues);
    const formule: FormuleAdmin = {
      idFormule: prochainIdFormule++,
      ...payload,
      langues: languesParCodes(payload.langues),
      estActif: true,
    };
    formules.push(formule);
    return { ...formule, langues: formule.langues.map((l) => ({ ...l })) };
  },

  async modifier(idFormule: number, payload: FormuleModification): Promise<FormuleAdmin> {
    await delay(500);
    const index = formules.findIndex((f) => f.idFormule === idFormule);
    if (index === -1) trouverFormule(idFormule);
    formules[index] = appliquerModification(formules[index], payload);
    const formule = formules[index];
    return { ...formule, langues: formule.langues.map((l) => ({ ...l })) };
  },

  async desactiver(idFormule: number): Promise<FormuleAdmin> {
    await delay(400);
    const index = formules.findIndex((f) => f.idFormule === idFormule);
    if (index === -1) trouverFormule(idFormule);
    formules[index] = { ...formules[index], estActif: false };
    return { ...formules[index], langues: formules[index].langues.map((l) => ({ ...l })) };
  },

  async reactiver(idFormule: number): Promise<FormuleAdmin> {
    await delay(400);
    const index = formules.findIndex((f) => f.idFormule === idFormule);
    if (index === -1) trouverFormule(idFormule);
    formules[index] = { ...formules[index], estActif: true };
    return { ...formules[index], langues: formules[index].langues.map((l) => ({ ...l })) };
  },
};

const copierAbonnement = (abonnement: AbonnementAdmin): AbonnementAdmin => ({
  ...abonnement,
  formule: { ...abonnement.formule, langues: [...abonnement.formule.langues] },
});

export const adminAbonnementsMock = {
  async lister(filtres: AbonnementsAdminFiltres): Promise<Paginated<AbonnementAdmin>> {
    await delay(300);
    const resultats = abonnements.filter(
      (a) =>
        (filtres.statut === null || a.statut === filtres.statut) &&
        (filtres.idApprenant === null || a.idApprenant === filtres.idApprenant) &&
        (filtres.idFormule === null || a.idFormule === filtres.idFormule) &&
        (filtres.dateDebut === null || a.dateFin >= filtres.dateDebut) &&
        (filtres.dateFin === null || a.dateDebut <= filtres.dateFin),
    );
    return paginer(resultats.map(copierAbonnement), filtres.page, filtres.taille);
  },

  async suspendre(idAbonnement: number): Promise<AbonnementAdmin> {
    await delay(400);
    const index = abonnements.findIndex((a) => a.idAbonnement === idAbonnement);
    if (index === -1) {
      throw new ApiError(404, "Abonnement introuvable.", "Abonnement introuvable.", false, "ABONNEMENT_INTROUVABLE");
    }
    if (abonnements[index].statut !== "ACTIF") {
      throw new ApiError(409, "Cette transition d'abonnement est invalide.", "Cette transition d'abonnement est invalide.", false, "TRANSITION_ABONNEMENT_INVALIDE");
    }
    abonnements[index] = { ...abonnements[index], statut: "SUSPENDU" };
    return copierAbonnement(abonnements[index]);
  },

  async reactiver(idAbonnement: number): Promise<AbonnementAdmin> {
    await delay(400);
    const index = abonnements.findIndex((a) => a.idAbonnement === idAbonnement);
    if (index === -1) {
      throw new ApiError(404, "Abonnement introuvable.", "Abonnement introuvable.", false, "ABONNEMENT_INTROUVABLE");
    }
    const statut: StatutAbonnement = "ACTIF";
    if (abonnements[index].statut !== "SUSPENDU") {
      throw new ApiError(409, "Cette transition d'abonnement est invalide.", "Cette transition d'abonnement est invalide.", false, "TRANSITION_ABONNEMENT_INVALIDE");
    }
    abonnements[index] = { ...abonnements[index], statut };
    return copierAbonnement(abonnements[index]);
  },
};

export const adminFacturesMock = {
  async lister(filtres: FacturesAdminFiltres): Promise<Paginated<FactureAdmin>> {
    await delay(300);
    const resultats = factures.filter(
      (f) =>
        (filtres.statut === null || f.statut === filtres.statut) &&
        (filtres.dateDebut === null || f.dateEmission >= filtres.dateDebut) &&
        (filtres.dateFin === null || f.dateEmission <= filtres.dateFin),
    );
    return paginer(resultats.map((f) => ({ ...f })), filtres.page, filtres.taille);
  },

  async detail(idFacture: number): Promise<FactureDetail> {
    await delay(300);
    const detail = detailsFactures.get(idFacture);
    if (!detail) {
      throw new ApiError(404, "Facture introuvable.", "Facture introuvable.");
    }
    return {
      ...detail,
      lignes: detail.lignes.map((l) => ({ ...l })),
      ...(detail.paiements && { paiements: detail.paiements.map((p) => ({ ...p, modePaiement: { ...p.modePaiement } })) }),
      ...(detail.echeances && { echeances: detail.echeances.map((e) => ({ ...e })) }),
    };
  },
};
