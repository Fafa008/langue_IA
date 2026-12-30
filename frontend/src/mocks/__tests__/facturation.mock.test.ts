import { ApiError } from "@/lib/api-client";
import {
  MODES_PAIEMENT_MOCK,
  abonnementMock,
  abonnementDemoCourant,
  consommerQuotaAtelierDemo,
  facturationMock,
  reinitialiserFacturationMock,
  restituerQuotaAtelierDemo,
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
  it("liste un historique cohérent et un détail complet (paiements, échéances)", async () => {
    const factures = await facturationMock.listerFactures();

    expect(factures.map((f) => f.statut)).toEqual(["PAYEE", "PARTIELLEMENT_PAYEE"]);
    expect(factures[0].numeroFacture).toMatch(/^FAC\/\d{4}\/00001$/);
    expect(factures[1]).toMatchObject({ montantTotal: 60000, montantPaye: 20000 });

    const payee = await facturationMock.detailFacture(factures[0].idFacture);
    expect(payee.paiements).toHaveLength(1);
    expect(payee.echeances).toBeUndefined();

    const partielle = await facturationMock.detailFacture(factures[1].idFacture);
    expect(partielle.paiements).toHaveLength(1);
    expect(partielle.echeances?.map((e) => e.statut)).toEqual(["PAYEE", "EN_RETARD", "EN_ATTENTE"]);
    expect(partielle.echeances?.reduce((total, e) => total + e.montantDu, 0)).toBe(60000);

    await expect(facturationMock.detailFacture(999)).rejects.toMatchObject({
      status: 404,
      code: "FACTURE_INTROUVABLE",
    } satisfies Partial<ApiError>);
  });

  it("les réservations de démo consomment puis restituent le quota d'ateliers sans dépassement", () => {
    const abonnement = abonnementDemoCourant();
    expect(abonnement.ateliersConsommes).toBe(0);

    for (let i = 0; i < 6; i += 1) consommerQuotaAtelierDemo();
    expect(abonnement.ateliersConsommes).toBe(abonnement.quotaAteliers);

    restituerQuotaAtelierDemo();
    expect(abonnement.ateliersConsommes).toBe(abonnement.quotaAteliers - 1);

    for (let i = 0; i < 6; i += 1) restituerQuotaAtelierDemo();
    expect(abonnement.ateliersConsommes).toBe(0);
    expect(abonnementDemoCourant().quotaAteliers).toBeGreaterThan(0);
  });

  it("une facture payée en démo apparaît dans l'historique avec son paiement", async () => {
    await abonnementMock.monAbonnement(1);
    const paiement = await facturationMock.payerSimule({
      idAbonnement: 1,
      idFormule: 1,
      cleIdempotence: "paiement-demo-historique",
      modePaiement: "Orange Money",
    });

    const factures = await facturationMock.listerFactures();
    expect(factures.find((f) => f.idFacture === paiement.facture.idFacture)).toMatchObject({ statut: "PAYEE" });
    const detail = await facturationMock.detailFacture(paiement.facture.idFacture);
    expect(detail.paiements).toHaveLength(1);
    expect(detail.paiements?.[0].modePaiement.libelle).toBe("Orange Money");
  });
});
