import { notFound } from "next/navigation";
import AdminFacturePage from "@/app/espace/admin/factures/[idFacture]/page";

jest.mock("next/navigation", () => ({
  notFound: jest.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

jest.mock("@/components/admin/factures/AdminFactureDetailView", () => ({
  __esModule: true,
  default: ({ idFacture }: { idFacture: number }) => <p>Détail facture {idFacture}</p>,
}));

describe("page de détail d'une facture (administrateur, US179)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("transmet un identifiant numérique valide au détail", () => {
    const rendu = AdminFacturePage({ params: { idFacture: "15" } });
    expect(rendu).toBeTruthy();
    expect(notFound).not.toHaveBeenCalled();
  });

  it.each(["0", "-1", "abc", "1.5", "999999999999999999999"])(
    "identifiant invalide %s : déclenche notFound()",
    (idFacture) => {
      expect(() => AdminFacturePage({ params: { idFacture } })).toThrow("NEXT_NOT_FOUND");
      expect(notFound).toHaveBeenCalledTimes(1);
    },
  );
});
