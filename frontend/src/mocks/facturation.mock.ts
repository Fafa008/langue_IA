import { ApiError } from "@/lib/api-client";
import type { Abonnement } from "@/types/abonnement";
import type {
  Echeance,
  Facture,
  FactureDetail,
  ModePaiement,
  Paiement,
  PaiementSimulePayload,
  ResultatPaiementSimule,
} from "@/types/facturation";
import { delay } from "./delay";
import { FORMULES_MOCK } from "./formules.mock";

/* Données simulées de la facturation (NEXT_PUBLIC_MODE=demo uniquement), en mémoire jusqu'au rechargement. */

export const MODES_PAIEMENT_MOCK: ModePaiement[] = [
  { idModePaiement: 1, libelle: "Espèces" },
  { idModePaiement: 2, libelle: "MVola" },
  { idModePaiement: 3, libelle: "Orange Money" },
  { idModePaiement: 4, libelle: "Airtel Money" },
  { idModePaiement: 5, libelle: "Carte bancaire" },
];

const aujourdHui = () => new Date().toISOString().slice(0, 10);

function dateRelative(jours: number): string {
  const date = new Date();
  date.setDate(date.getDate() + jours);
  return date.toISOString().slice(0, 10);
}

function instantRelatif(jours: number, heures = 10): string {
  const date = new Date();
  date.setDate(date.getDate() + jours);
  date.setHours(heures, 0, 0, 0);
  return date.toISOString();
}

function ajouterMois(iso: string, mois: number): string {
  const date = new Date(`${iso}T00:00:00`);
  date.setMonth(date.getMonth() + mois);
  return date.toISOString().slice(0, 10);
}

function copierFacture(facture: Facture): Facture {
  return {
    ...facture,
    lignes: facture.lignes.map((ligne) => ({ ...ligne })),
  };
}

function copierPaiement(paiement: Paiement): Paiement {
  return { ...paiement, modePaiement: { ...paiement.modePaiement } };
}

function copierEcheance(echeance: Echeance): Echeance {
  return { ...echeance };
}

function copierFactureDetail(facture: FactureDetail): FactureDetail {
  return {
    ...copierFacture(facture),
    ...(facture.paiements ? { paiements: facture.paiements.map(copierPaiement) } : {}),
    ...(facture.echeances ? { echeances: facture.echeances.map(copierEcheance) } : {}),
  };
}

function abonnementDepuisFormule(idFormule: number, statut: Abonnement["statut"]): Abonnement {
  const formule = FORMULES_MOCK.find((f) => f.idFormule === idFormule) ?? FORMULES_MOCK[0];
  const dateDebut = aujourdHui();
  const heuresConsommees = statut === "ACTIF" ? 3.5 : 0;
  return {
    idAbonnement: 1,
    dateDebut,
    dateFin: ajouterMois(dateDebut, formule.dureeMois),
    statut,
    quotaHeures: formule.quotaHeures,
    quotaAteliers: formule.quotaAteliers,
    formule,
    heuresConsommees,
    ateliersConsommes: 0,
    quotaHeuresRestant: Math.max(0, formule.quotaHeures - heuresConsommees),
    quotaAtelierRestant: formule.quotaAteliers,
  };
}

let abonnementCourant: Abonnement | null = null;
let facturesInitialisees = false;
let factures: Facture[] = [];
const detailsFactures = new Map<number, FactureDetail>();
let prochainIdFacture = 1;
let prochainIdPaiement = 1;
let prochainIdEcheance = 1;
let prochainIdLigne = 1;
let compteurFacture = 0;
const resultatsParCle = new Map<string, ResultatPaiementSimule>();

function enregistrerFacture(facture: Facture, detail: FactureDetail) {
  factures.push(facture);
  detailsFactures.set(facture.idFacture, detail);
  trierFactures();
}

function trierFactures() {
  factures.sort(
    (a, b) =>
      b.dateEmission.localeCompare(a.dateEmission) || b.idFacture - a.idFacture,
  );
}

/** Compte de démonstration existant : abonnement Luxe actif et historique de factures cohérent. */
function initialiserCompteExistant() {
  if (!abonnementCourant) abonnementCourant = abonnementDepuisFormule(2, "ACTIF");
  if (facturesInitialisees) return;
  facturesInitialisees = true;

  const annee = new Date().getFullYear();
  const modeEspeces = MODES_PAIEMENT_MOCK[0];
  const modeMvola = MODES_PAIEMENT_MOCK[1];

  const facturePayee: Facture = {
    idFacture: prochainIdFacture++,
    idApprenant: 1,
    idAbonnement: abonnementCourant.idAbonnement,
    numeroFacture: `FAC/${annee}/${String(++compteurFacture).padStart(5, "0")}`,
    dateEmission: dateRelative(-30),
    dateEcheance: dateRelative(-30),
    montantRemise: 0,
    montantTotal: 300000,
    montantPaye: 300000,
    statut: "PAYEE",
    typeFacture: "ABONNEMENT",
    devise: "MGA",
    lignes: [
      {
        idLigne: prochainIdLigne++,
        idFormule: 2,
        designation: "Abonnement Luxe",
        quantite: 3,
        prixUnitaire: 100000,
        montant: 300000,
      },
    ],
  };
  const paiementPaye: Paiement = {
    idPaiement: prochainIdPaiement++,
    idFacture: facturePayee.idFacture,
    idEcheance: null,
    modePaiement: modeMvola,
    datePaiement: instantRelatif(-30),
    montant: 300000,
    reference: `SIM-${annee}-00001`,
    statut: "VALIDE",
    estSimule: true,
  };
  enregistrerFacture(facturePayee, { ...copierFacture(facturePayee), paiements: [paiementPaye] });

  const premiereEcheance: Echeance = {
    idEcheance: prochainIdEcheance++,
    idFacture: prochainIdFacture,
    datePrevue: dateRelative(-55),
    montantDu: 20000,
    statut: "PAYEE",
  };
  const facturePartielle: Facture = {
    idFacture: prochainIdFacture++,
    idApprenant: 1,
    idAbonnement: abonnementCourant.idAbonnement,
    numeroFacture: `FAC/${annee}/${String(++compteurFacture).padStart(5, "0")}`,
    dateEmission: dateRelative(-60),
    dateEcheance: dateRelative(-30),
    montantRemise: 0,
    montantTotal: 60000,
    montantPaye: 20000,
    statut: "PARTIELLEMENT_PAYEE",
    typeFacture: "ABONNEMENT",
    devise: "MGA",
    lignes: [
      {
        idLigne: prochainIdLigne++,
        idFormule: 1,
        designation: "Abonnement Simple",
        quantite: 1,
        prixUnitaire: 60000,
        montant: 60000,
      },
    ],
  };
  premiereEcheance.idFacture = facturePartielle.idFacture;
  const paiementPartiel: Paiement = {
    idPaiement: prochainIdPaiement++,
    idFacture: facturePartielle.idFacture,
    idEcheance: premiereEcheance.idEcheance,
    modePaiement: modeEspeces,
    datePaiement: instantRelatif(-55),
    montant: 20000,
    reference: `SIM-${annee}-00002`,
    statut: "VALIDE",
    estSimule: true,
  };
  const echeances: Echeance[] = [
    premiereEcheance,
    {
      idEcheance: prochainIdEcheance++,
      idFacture: facturePartielle.idFacture,
      datePrevue: dateRelative(-25),
      montantDu: 20000,
      statut: "EN_RETARD",
    },
    {
      idEcheance: prochainIdEcheance++,
      idFacture: facturePartielle.idFacture,
      datePrevue: dateRelative(5),
      montantDu: 20000,
      statut: "EN_ATTENTE",
    },
  ];
  enregistrerFacture(facturePartielle, {
    ...copierFacture(facturePartielle),
    paiements: [paiementPartiel],
    echeances,
  });
}

function initialiserInscriptionVide() {
  facturesInitialisees = true;
  factures = [];
  detailsFactures.clear();
  prochainIdFacture = 1;
  prochainIdPaiement = 1;
  prochainIdEcheance = 1;
  prochainIdLigne = 1;
  compteurFacture = 0;
}

export const abonnementMock = {
  async monAbonnement(idFormule?: number): Promise<Abonnement> {
    await delay();
    if (idFormule !== undefined) {
      // Une nouvelle inscription crée un abonnement EN_ATTENTE à la formule choisie.
      if (!abonnementCourant || abonnementCourant.statut === "ACTIF") {
        if (!abonnementCourant || abonnementCourant.idAbonnement === 1) {
          abonnementCourant = abonnementDepuisFormule(idFormule, "EN_ATTENTE");
          if (!facturesInitialisees) initialiserInscriptionVide();
        }
      }
    }
    if (!abonnementCourant) {
      // Compte de démonstration existant : abonnement Luxe actif (données de seed) et factures cohérentes.
      initialiserCompteExistant();
    }
    const courant = abonnementCourant!;
    return { ...courant, formule: { ...courant.formule, langues: [...courant.formule.langues] } };
  },
};

export const facturationMock = {
  async listerModesPaiement(): Promise<ModePaiement[]> {
    await delay();
    return MODES_PAIEMENT_MOCK.map((mode) => ({ ...mode }));
  },

  async listerFactures(): Promise<Facture[]> {
    await delay();
    initialiserCompteExistant();
    return factures.map(copierFacture);
  },

  async detailFacture(idFacture: number): Promise<FactureDetail> {
    await delay();
    initialiserCompteExistant();
    const detail = detailsFactures.get(idFacture);
    if (!detail) {
      throw new ApiError(404, "Facture introuvable.", "Facture introuvable.", false, "FACTURE_INTROUVABLE");
    }
    return copierFactureDetail(detail);
  },

  async payerSimule({
    idAbonnement,
    idFormule,
    cleIdempotence,
    modePaiement,
  }: PaiementSimulePayload): Promise<ResultatPaiementSimule> {
    await delay(700);
    const cle = cleIdempotence.trim();
    if (!cle) throw new ApiError(422, "La clé d'idempotence est obligatoire.", "Clé invalide", false, "CLE_IDEMPOTENCE_INVALIDE");
    const dejaTraite = resultatsParCle.get(cle);
    if (dejaTraite) {
      if (dejaTraite.abonnement.formule.idFormule !== idFormule) {
        throw new ApiError(409, "Formule incompatible.", "Formule incompatible.", false, "FORMULE_INCOMPATIBLE");
      }
      return dejaTraite;
    }
    if (!abonnementCourant) await abonnementMock.monAbonnement();
    const abonnement = abonnementCourant!;
    if (abonnement.idAbonnement !== idAbonnement) {
      throw new ApiError(404, "Abonnement introuvable.", "Abonnement introuvable.", false, "ABONNEMENT_INTROUVABLE");
    }
    if (abonnement.formule.idFormule !== idFormule) {
      throw new ApiError(409, "Formule incompatible.", "Formule incompatible.", false, "FORMULE_INCOMPATIBLE");
    }
    if (abonnement.statut !== "EN_ATTENTE") {
      throw new ApiError(409, "Abonnement non payable.", "Abonnement non payable.", false, "ABONNEMENT_NON_PAYABLE");
    }
    const mode = MODES_PAIEMENT_MOCK.find((m) => m.libelle === modePaiement);
    if (!mode) throw new ApiError(422, "Mode de paiement inconnu.", "Mode de paiement inconnu.", false, "MODE_PAIEMENT_INCONNU");

    const formule = abonnement.formule;
    const montant = formule.prixMensuel * formule.dureeMois;
    const annee = new Date().getFullYear();
    const numero = `FAC/${annee}/${String(++compteurFacture).padStart(5, "0")}`;
    const date = aujourdHui();
    const facture: Facture = {
      idFacture: prochainIdFacture++,
      idApprenant: 1,
      idAbonnement: abonnement.idAbonnement,
      numeroFacture: numero,
      dateEmission: date,
      dateEcheance: date,
      montantRemise: 0,
      montantTotal: montant,
      montantPaye: montant,
      statut: "PAYEE",
      typeFacture: "ABONNEMENT",
      devise: "MGA",
      lignes: [
        {
          idLigne: prochainIdLigne++,
          idFormule: formule.idFormule,
          designation: `Abonnement ${formule.libelle}`,
          quantite: formule.dureeMois,
          prixUnitaire: formule.prixMensuel,
          montant,
        },
      ],
    };
    const paiement: Paiement = {
      idPaiement: prochainIdPaiement++,
      idFacture: facture.idFacture,
      idEcheance: null,
      modePaiement: mode,
      datePaiement: new Date().toISOString(),
      montant,
      reference: `SIM-${annee}-${String(compteurFacture).padStart(5, "0")}`,
      statut: "VALIDE",
      estSimule: true,
    };
    abonnement.statut = "ACTIF";
    abonnementCourant = abonnement;
    enregistrerFacture(facture, {
      ...copierFacture(facture),
      paiements: [paiement],
    });
    const resultat = { facture, paiement, abonnement: { ...abonnement } };
    resultatsParCle.set(cle, resultat);
    return resultat;
  },
};

/** Accès synchrone à l'abonnement de démonstration (utilisé par les réservations pour les quotas). */
export function abonnementDemoCourant(): Abonnement {
  if (!abonnementCourant) initialiserCompteExistant();
  return abonnementCourant!;
}

/** Une réservation confirmée consomme une unité du quota d'ateliers de l'abonnement courant. */
export function consommerQuotaAtelierDemo(): void {
  const abonnement = abonnementDemoCourant();
  const consommes = Math.max(0, abonnement.ateliersConsommes ?? 0);
  abonnement.ateliersConsommes = Math.min(Math.max(0, abonnement.quotaAteliers), consommes + 1);
  abonnement.quotaAtelierRestant = Math.max(
    0,
    abonnement.quotaAteliers - (abonnement.ateliersConsommes ?? 0),
  );
}

/** Une annulation qui restitue le quota recrédite une unité (sans descendre sous zéro). */
export function restituerQuotaAtelierDemo(): void {
  const abonnement = abonnementDemoCourant();
  abonnement.ateliersConsommes = Math.max(0, (abonnement.ateliersConsommes ?? 0) - 1);
  abonnement.quotaAtelierRestant = Math.max(
    0,
    abonnement.quotaAteliers - (abonnement.ateliersConsommes ?? 0),
  );
}

/** Réinitialise l'état simulé (tests unitaires). */
export function reinitialiserFacturationMock() {
  abonnementCourant = null;
  facturesInitialisees = false;
  factures = [];
  detailsFactures.clear();
  prochainIdFacture = 1;
  prochainIdPaiement = 1;
  prochainIdEcheance = 1;
  prochainIdLigne = 1;
  compteurFacture = 0;
  resultatsParCle.clear();
}
