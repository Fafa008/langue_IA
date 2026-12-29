import { ApiError } from "@/lib/api-client";
import {
  MODES_PAIEMENT_MOCK,
  abonnementMock,
  facturationMock,
  reinitialiserFacturationMock,
} from "@/mocks/facturation.mock";

jest.mock("@/mocks/delay", () => ({ delay: () => Promise.resolve() }));

beforeEach(() => reinitialiserFacturationMock());

describe("mocks de facturation (NEXT_PUBLIC_MODE=demo)", () => {
  it("conserve l'abonnement Luxe actif du compte de démonstration existant", async () => {
    const abonnement = await abonnementMock.monAbonnement();

    expect(abonnement.statut).toBe("ACTIF");
    expect(abonnement.formule.libelle).toBe("Luxe");
    expect(abonnement.quotaHeures).toBe(12);
  });

  it("crée un abonnement EN_ATTENTE à la formule choisie pour une nouvelle inscription", async () => {
    const abonnement = await abonnementMock.monAbonnement(1);

    expect(abonnement.statut).toBe("EN_ATTENTE");
    expect(abonnement.formule.idFormule).toBe(1);
    expect(abonnement.formule.libelle).toBe("Simple");
    expect(abonnement.idAbonnement).toBeGreaterThan(0);
  });

  it("propose les modes de paiement de démonstration sans donnée bancaire", async () => {
    const modes = await facturationMock.listerModesPaiement();

    expect(modes.map((m) => m.libelle)).toEqual(MODES_PAIEMENT_MOCK.map((m) => m.libelle));
    expect(modes.map((m) => m.libelle)).toEqual(["Espèces", "MVola", "Orange Money", "Airtel Money", "Carte bancaire"]);
  });

  it("active l'abonnement après un paiement réussi et rejoue le même résultat pour la même clé", async () => {
    await abonnementMock.monAbonnement(2);

    const premier = await facturationMock.payerSimule({
      idAbonnement: 1,
      idFormule: 2,
      cleIdempotence: "paiement-demo-1",
      modePaiement: "MVola",
    });

    expect(premier.paiement.statut).toBe("VALIDE");
    expect(premier.facture.statut).toBe("PAYEE");
    expect(premier.facture.numeroFacture).toMatch(/^FAC\/\d{4}\/\d{5}$/);
    expect(premier.abonnement.statut).toBe("ACTIF");
    expect((await abonnementMock.monAbonnement()).statut).toBe("ACTIF");

    const rejoue = await facturationMock.payerSimule({
      idAbonnement: 1,
      idFormule: 2,
      cleIdempotence: "paiement-demo-1",
      modePaiement: "MVola",
    });
    expect(rejoue).toEqual(premier);

    await expect(
      facturationMock.payerSimule({
        idAbonnement: 1,
        idFormule: 1,
        cleIdempotence: "paiement-demo-1",
        modePaiement: "MVola",
      }),
    ).rejects.toMatchObject({ status: 409, code: "FORMULE_INCOMPATIBLE" } satisfies Partial<ApiError>);

    await expect(
      facturationMock.payerSimule({
        idAbonnement: 1,
        idFormule: 2,
        cleIdempotence: "paiement-demo-2",
        modePaiement: "MVola",
      }),
    ).rejects.toMatchObject({ status: 409, code: "ABONNEMENT_NON_PAYABLE" } satisfies Partial<ApiError>);
  });
});
