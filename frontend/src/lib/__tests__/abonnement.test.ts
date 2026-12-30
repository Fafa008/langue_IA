import {
  CLASSES_STATUT_ABONNEMENT,
  consommationConnue,
  estQuotaEpuise,
  formaterAteliers,
  formaterHeures,
  pourcentageConsomme,
  quotaRestant,
} from "@/lib/abonnement";

describe("calculs de quota d'abonnement (US178)", () => {
  it("consommation connue : négative ramenée à 0, absente ou invalide = null", () => {
    expect(consommationConnue(3.5)).toBe(3.5);
    expect(consommationConnue(-2)).toBe(0);
    expect(consommationConnue(undefined)).toBeNull();
    expect(consommationConnue(Number.NaN)).toBeNull();
  });

  it("restant jamais négatif et borné par le quota", () => {
    expect(quotaRestant(12, 3.5)).toBe(8.5);
    expect(quotaRestant(3, 8)).toBe(0);
    expect(quotaRestant(-4, 1)).toBe(0);
    expect(quotaRestant(3, undefined)).toBeNull();
  });

  it("pourcentage borné entre 0 et 100, quota nul à 0 %, inconnu à null", () => {
    expect(pourcentageConsomme(4, 1)).toBe(25);
    expect(pourcentageConsomme(4, 9)).toBe(100);
    expect(pourcentageConsomme(4, -1)).toBe(0);
    expect(pourcentageConsomme(0, 2)).toBe(0);
    expect(pourcentageConsomme(0, undefined)).toBeNull();
  });

  it("quota épuisé seulement si un quota positif est entièrement consommé", () => {
    expect(estQuotaEpuise(3, 3)).toBe(true);
    expect(estQuotaEpuise(3, 4)).toBe(true);
    expect(estQuotaEpuise(3, 2)).toBe(false);
    expect(estQuotaEpuise(0, 0)).toBe(false);
    expect(estQuotaEpuise(3, undefined)).toBe(false);
  });

  it("formate heures et ateliers, et fournit les classes de statut", () => {
    expect(formaterHeures(3.5)).toMatch(/^3,5 h$/);
    expect(formaterAteliers(1)).toBe("1 atelier");
    expect(formaterAteliers(3)).toBe("3 ateliers");
    expect(Object.keys(CLASSES_STATUT_ABONNEMENT)).toEqual(["ACTIF", "EN_ATTENTE", "SUSPENDU", "EXPIRE"]);
  });
});
