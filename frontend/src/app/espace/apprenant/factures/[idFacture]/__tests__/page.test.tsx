import { notFound } from "next/navigation";
import FacturePage from "@/app/espace/apprenant/factures/[idFacture]/page";

jest.mock("next/navigation", () => ({
  notFound: jest.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

jest.mock("@/components/apprenant/facturation/FactureDetailView", () => ({
  __esModule: true,
  default: ({ idFacture, telecharger }: { idFacture: number; telecharger?: boolean }) => (
    <p>
      Détail de la facture {idFacture}
      {telecharger ? " (téléchargement)" : ""}
    </p>
  ),
}));

describe("page détail de facture (US178)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("transmet l'identifiant numérique valide au détail imprimable", () => {
    const rendu = FacturePage({ params: { idFacture: "15" } });
    expect(rendu).toBeTruthy();
    expect(notFound).not.toHaveBeenCalled();
  });

  it("transmet l'option de téléchargement demandée par la liste", () => {
    const rendu = FacturePage({ params: { idFacture: "15" }, searchParams: { telecharger: "1" } });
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
