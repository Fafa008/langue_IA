import { ApiError } from "@/lib/api-client";
import type { Abonnement } from "@/types/abonnement";
import type {
  Facture,
  ModePaiement,
  Paiement,
  PaiementSimulePayload,
  ResultatPaiementSimule,
} from "@/types/facturation";
import { delay } from "./delay";
import { FORMULES_MOCK } from "./formules.mock";

/* Données simulées du parcours de paiement (NEXT_PUBLIC_MODE=demo uniquement). */

export const MODES_PAIEMENT_MOCK: ModePaiement[] = [
  { idModePaiement: 1, libelle: "Espèces" },
  { idModePaiement: 2, libelle: "MVola" },
  { idModePaiement: 3, libelle: "Orange Money" },
  { idModePaiement: 4, libelle: "Airtel Money" },
  { idModePaiement: 5, libelle: "Carte bancaire" },
];

const aujourdHui = () => new Date().toISOString().slice(0, 10);

function ajouterMois(iso: string, mois: number): string {
  const date = new Date(`${iso}T00:00:00`);
  date.setMonth(date.getMonth() + mois);
  return date.toISOString().slice(0, 10);
}

function abonnementDepuisFormule(idFormule: number, statut: Abonnement["statut"]): Abonnement {
  const formule = FORMULES_MOCK.find((f) => f.idFormule === idFormule) ?? FORMULES_MOCK[0];
  const dateDebut = aujourdHui();
  return {
    idAbonnement: 1,
    dateDebut,
    dateFin: ajouterMois(dateDebut, formule.dureeMois),
    statut,
    quotaHeures: formule.quotaHeures,
    quotaAteliers: formule.quotaAteliers,
    formule,
  };
}

let abonnementCourant: Abonnement | null = null;
let compteurFacture = 0;
const resultatsParCle = new Map<string, ResultatPaiementSimule>();

export const abonnementMock = {
  async monAbonnement(idFormule?: number): Promise<Abonnement> {
    await delay();
    if (idFormule !== undefined) {
      // Une nouvelle inscription crée un abonnement EN_ATTENTE à la formule choisie.
      if (!abonnementCourant || abonnementCourant.idAbonnement === 1) {
        if (!abonnementCourant || abonnementCourant.statut === "ACTIF") {
          abonnementCourant = abonnementDepuisFormule(idFormule, "EN_ATTENTE");
        }
      }
    }
    if (!abonnementCourant) {
      // Compte de démonstration existant : abonnement Luxe actif (données de seed).
      abonnementCourant = abonnementDepuisFormule(2, "ACTIF");
    }
    return { ...abonnementCourant, formule: { ...abonnementCourant.formule } };
  },
};

export const facturationMock = {
  async listerModesPaiement(): Promise<ModePaiement[]> {
    await delay();
    return MODES_PAIEMENT_MOCK.map((mode) => ({ ...mode }));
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
    const abonnement = await abonnementMock.monAbonnement();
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

    compteurFacture += 1;
    const formule = abonnement.formule;
    const montant = formule.prixMensuel * formule.dureeMois;
    const annee = new Date().getFullYear();
    const numero = `FAC/${annee}/${String(compteurFacture).padStart(5, "0")}`;
    const date = aujourdHui();
    const facture: Facture = {
      idFacture: compteurFacture,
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
          idLigne: compteurFacture,
          idFormule: formule.idFormule,
          designation: `Abonnement ${formule.libelle}`,
          quantite: formule.dureeMois,
          prixUnitaire: formule.prixMensuel,
          montant,
        },
      ],
    };
    const paiement: Paiement = {
      idPaiement: compteurFacture,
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
    const resultat = { facture, paiement, abonnement: { ...abonnement } };
    resultatsParCle.set(cle, resultat);
    return resultat;
  },
};

/** Réinitialise l'état simulé (tests unitaires). */
export function reinitialiserFacturationMock() {
  abonnementCourant = null;
  compteurFacture = 0;
  resultatsParCle.clear();
}
