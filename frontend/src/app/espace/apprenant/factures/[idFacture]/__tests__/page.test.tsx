import { notFound } from "next/navigation";
import FacturePage from "@/app/espace/apprenant/factures/[idFacture]/page";

jest.mock("next/navigation", () => ({
  notFound: jest.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

jest.mock("@/components/apprenant/facturation/FactureDetailView", () => ({
  __esModule: true,
  default: ({ idFacture }: { idFacture: number }) => <p>Détail de la facture {idFacture}</p>,
}));

describe("page détail de facture (US178)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("transmet l'identifiant numérique valide au détail imprimable", () => {
    const rendu = FacturePage({ params: { idFacture: "15" } });
    expect(rendu).toBeTruthy();
    expect(notFound).not.toHaveBeenCalled();
  });

  it.each(["0", "-1", "abc", "1.5", "999999999999999999999"])(
    "identifiant invalide %s : déclenche notFound()",
    (idFacture) => {
      expect(() => FacturePage({ params: { idFacture } })).toThrow("NEXT_NOT_FOUND");
      expect(notFound).toHaveBeenCalledTimes(1);
    },
  );
});
