import { notFound } from "next/navigation";
import ModifierFormulePage from "@/app/espace/admin/abonnements/formules/[idFormule]/page";

jest.mock("next/navigation", () => ({
  notFound: jest.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

jest.mock("@/components/admin/formules/AdminFormuleForm", () => ({
  __esModule: true,
  default: ({ idFormule }: { idFormule?: number }) => <p>Formulaire formule {idFormule ?? "nouvelle"}</p>,
}));

describe("pages de formulaire de formule (US180)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("transmet un identifiant numérique valide à la page de modification", () => {
    const rendu = ModifierFormulePage({ params: { idFormule: "2" } });
    expect(rendu).toBeTruthy();
    expect(notFound).not.toHaveBeenCalled();
  });

  it.each(["0", "-1", "abc", "1.5", "999999999999999999999"])(
    "identifiant invalide %s : déclenche notFound()",
    (idFormule) => {
      expect(() => ModifierFormulePage({ params: { idFormule } })).toThrow("NEXT_NOT_FOUND");
      expect(notFound).toHaveBeenCalledTimes(1);
    },
  );
});
