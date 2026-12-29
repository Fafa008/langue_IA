import { ApiError } from "@/lib/api-client";
import {
  MESSAGE_PAIEMENT_REFUSE,
  creerCleIdempotence,
  estErreurTechniquePaiement,
  estPaiementConfirme,
  messageErreurModesPaiement,
  messageErreurPaiement,
} from "@/lib/paiement";
import type { ResultatPaiementSimule } from "@/types/facturation";

const ABONNEMENT = {
  idAbonnement: 8,
  dateDebut: "2026-12-29",
  dateFin: "2027-03-29",
  statut: "ACTIF" as const,
  quotaHeures: 12,
  quotaAteliers: 3,
  formule: {
    idFormule: 2,
    libelle: "Luxe",
    prixMensuel: 100000,
    dureeMois: 3,
    quotaHeures: 12,
    quotaAteliers: 3,
    langues: [],
  },
};

const resultat = (statuts: { paiement: "VALIDE" | "ECHOUE"; facture: "PAYEE" | "EN_ATTENTE"; abonnement: "ACTIF" | "EN_ATTENTE" }) =>
  ({
    facture: { statut: statuts.facture },
    paiement: { statut: statuts.paiement },
    abonnement: { ...ABONNEMENT, statut: statuts.abonnement },
  }) as unknown as ResultatPaiementSimule;

describe("paiement", () => {
  it("génère une clé d'idempotence différente à chaque tentative", () => {
    const cles = new Set(Array.from({ length: 20 }, () => creerCleIdempotence()));
    expect(cles.size).toBe(20);
    for (const cle of cles) expect(cle).toMatch(/^paiement-[a-z0-9-]+$/i);
  });

  it("ne considère un paiement confirmé que si paiement, facture et abonnement sont cohérents", () => {
    expect(estPaiementConfirme(resultat({ paiement: "VALIDE", facture: "PAYEE", abonnement: "ACTIF" }))).toBe(true);
    expect(estPaiementConfirme(resultat({ paiement: "ECHOUE", facture: "EN_ATTENTE", abonnement: "EN_ATTENTE" }))).toBe(false);
    expect(estPaiementConfirme(resultat({ paiement: "VALIDE", facture: "EN_ATTENTE", abonnement: "ACTIF" }))).toBe(false);
    expect(estPaiementConfirme(resultat({ paiement: "VALIDE", facture: "PAYEE", abonnement: "EN_ATTENTE" }))).toBe(false);
  });

  it("distingue les erreurs techniques (réseau, délai, 5xx) des échecs confirmés", () => {
    expect(estErreurTechniquePaiement(new ApiError(0, "Impossible de joindre le serveur."))).toBe(true);
    expect(estErreurTechniquePaiement(new ApiError(503, "Service indisponible"))).toBe(true);
    expect(estErreurTechniquePaiement(new ApiError(409, "Conflit", undefined, false, "FORMULE_INCOMPATIBLE"))).toBe(false);
    expect(estErreurTechniquePaiement(new Error("inconnue"))).toBe(false);
  });

  it("traduit les codes métier et les statuts HTTP en messages utilisateur", () => {
    expect(messageErreurPaiement(new ApiError(409, "détail", undefined, false, "FORMULE_INCOMPATIBLE"))).toContain(
      "formule de votre abonnement ne correspond plus",
    );
    expect(messageErreurPaiement(new ApiError(409, "détail", undefined, false, "ABONNEMENT_NON_PAYABLE"))).toContain(
      "déjà été payé",
    );
    expect(messageErreurPaiement(new ApiError(404, "détail", undefined, false, "ABONNEMENT_INTROUVABLE"))).toContain(
      "introuvable",
    );
    expect(messageErreurPaiement(new ApiError(422, "détail", undefined, false, "MODE_PAIEMENT_INCONNU"))).toContain(
      "n'est plus disponible",
    );
    expect(messageErreurPaiement(new ApiError(403, "détail", undefined, false, "PAIEMENT_SIMULE_INTERDIT"))).toContain(
      "indisponible",
    );
    expect(messageErreurPaiement(new ApiError(401, "Session expirée"))).toContain("session a expiré");
    expect(messageErreurPaiement(new ApiError(403, "Interdit"))).toContain("autorisé");
    expect(messageErreurPaiement(new ApiError(409, "Conflit"))).toContain("autre opération");
    expect(messageErreurPaiement(new ApiError(422, "Validation"))).toContain("informations du paiement");
    expect(messageErreurPaiement(new ApiError(500, "Erreur"))).toContain("serveur");
    expect(messageErreurPaiement(new Error("technique"))).toBe("Le paiement n'a pas abouti. Veuillez réessayer.");
    expect(MESSAGE_PAIEMENT_REFUSE).toContain("refusé");
  });

  it("traduit les erreurs réseau et délai dépassé sans exposer de détail technique", () => {
    expect(messageErreurPaiement(new ApiError(0, "Impossible de joindre le serveur."))).toContain("Impossible de joindre");
    expect(messageErreurPaiement(new ApiError(0, "Délai", undefined, true))).toContain("trop de temps");
    for (const erreur of [
      new ApiError(409, "secret technique", undefined, false, "FORMULE_INCOMPATIBLE"),
      new ApiError(500, "stack trace"),
      new Error("TypeError: fetch failed"),
    ]) {
      expect(messageErreurPaiement(erreur)).not.toContain("secret technique");
      expect(messageErreurPaiement(erreur)).not.toContain("stack trace");
      expect(messageErreurPaiement(erreur)).not.toContain("TypeError");
    }
  });

  it("traduit les erreurs de chargement des modes de paiement", () => {
    expect(messageErreurModesPaiement(new ApiError(0, "Impossible de joindre le serveur."))).toContain("Impossible de joindre");
    expect(messageErreurModesPaiement(new ApiError(503, "Erreur"))).toContain("serveur");
    expect(messageErreurModesPaiement(new ApiError(401, "Expiré"))).toContain("session a expiré");
    expect(messageErreurModesPaiement(new ApiError(404, "Introuvable"))).toContain("pas disponibles");
    expect(messageErreurModesPaiement(new Error("x"))).toContain("Impossible de charger");
  });
});
