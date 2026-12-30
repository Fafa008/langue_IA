import {
  CLASSES_STATUT_ECHEANCE,
  CLASSES_STATUT_FACTURE,
  CLASSES_STATUT_PAIEMENT,
  MENTION_PAIEMENT_SIMULE,
  STATUT_ECHEANCE_LABELS,
  STATUT_FACTURE_LABELS,
  STATUT_PAIEMENT_LABELS,
  formaterMontant,
  resteAPayer,
} from "@/lib/facturation";

describe("facturation : libellés, mention et montants (US178)", () => {
  it("porte la mention obligatoire de paiement simulé (D-FAC-8)", () => {
    expect(MENTION_PAIEMENT_SIMULE).toBe(
      "PAIEMENT SIMULÉ — DOCUMENT DE DÉMONSTRATION, NE CONSTITUE PAS UNE PREUVE DE PAIEMENT RÉEL",
    );
  });

  it("couvre tous les statuts du contrat sans en inventer d'autres", () => {
    expect(Object.keys(STATUT_FACTURE_LABELS)).toEqual(["EN_ATTENTE", "PARTIELLEMENT_PAYEE", "PAYEE", "ANNULEE"]);
    expect(Object.keys(STATUT_PAIEMENT_LABELS)).toEqual(["EN_ATTENTE", "VALIDE", "ECHOUE", "REMBOURSE"]);
    expect(Object.keys(STATUT_ECHEANCE_LABELS)).toEqual(["EN_ATTENTE", "PAYEE", "EN_RETARD", "ANNULEE"]);
    expect(Object.keys(CLASSES_STATUT_FACTURE)).toEqual(Object.keys(STATUT_FACTURE_LABELS));
    expect(Object.keys(CLASSES_STATUT_PAIEMENT)).toEqual(Object.keys(STATUT_PAIEMENT_LABELS));
    expect(Object.keys(CLASSES_STATUT_ECHEANCE)).toEqual(Object.keys(STATUT_ECHEANCE_LABELS));
  });

  it("reste à payer jamais négatif", () => {
    expect(resteAPayer({ montantTotal: 60000, montantPaye: 20000 })).toBe(40000);
    expect(resteAPayer({ montantTotal: 60000, montantPaye: 60000 })).toBe(0);
    expect(resteAPayer({ montantTotal: 60000, montantPaye: 75000 })).toBe(0);
  });

  it("formate les montants en Ariary ou dans une autre devise du contrat", () => {
    expect(formaterMontant(0, "MGA")).toBe("0 Ar");
    expect(formaterMontant(300000, "MGA")).toMatch(/^300.*000 Ar$/);
    expect(formaterMontant(12.5, "EUR")).toMatch(/^12,5 EUR$/);
  });
});
