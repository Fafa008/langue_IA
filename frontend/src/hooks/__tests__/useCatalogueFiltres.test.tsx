import { act, renderHook } from "@testing-library/react";
import { useCatalogueFiltres } from "@/hooks/useReservations";

const replace = jest.fn();
let recherche = "";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/espace/apprenant/ateliers/reserver",
  useSearchParams: () => new URLSearchParams(recherche),
}));

beforeEach(() => {
  replace.mockClear();
  recherche = "";
});

describe("useCatalogueFiltres : critères gardés dans l'URL", () => {
  it("lit la langue et le niveau (codes libres)", () => {
    recherche = "langue=zh&niveau=HSK%201";
    const { result } = renderHook(() => useCatalogueFiltres());
    expect(result.current.filtres).toEqual({ codeLangue: "zh", codeNiveau: "HSK 1", aPartirDu: null, page: 1, taille: 10 });
    expect(result.current.vue).toBeNull(); // sans vue : la liste
  });

  it("lit la vue et la date ; une vue inconnue ou une date impossible est ignorée", () => {
    recherche = "vue=semaine&date=2026-12-21";
    const valide = renderHook(() => useCatalogueFiltres()).result.current;
    expect([valide.vue, valide.filtres.aPartirDu]).toEqual(["semaine", "2026-12-21"]);
    recherche = "vue=annee&date=2026-02-31";
    const invalide = renderHook(() => useCatalogueFiltres()).result.current;
    expect([invalide.vue, invalide.filtres.aPartirDu]).toEqual([null, null]);
  });

  it("écrit le niveau sous ?niveau= et revient à la première page", () => {
    recherche = "langue=en&page=2";
    const { result } = renderHook(() => useCatalogueFiltres());
    act(() => result.current.setFiltres({ codeNiveau: "B1" }));
    expect(replace).toHaveBeenCalledWith("/espace/apprenant/ateliers/reserver?langue=en&niveau=B1", { scroll: false });
  });
});
