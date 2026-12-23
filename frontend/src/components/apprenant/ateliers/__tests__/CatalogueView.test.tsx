import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import CatalogueView from "@/components/apprenant/ateliers/CatalogueView";
import { ApiError } from "@/lib/api-client";
import { ROUTES } from "@/lib/routes";
import { reservationsService } from "@/services/reservations.service";
import { afficher } from "@/test/rendu-avec-query";
import { detail, reservation } from "@/test/reservations";

const replace = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/espace/apprenant/ateliers/reserver",
  useSearchParams: () => new URLSearchParams("langue=en"),
}));

jest.mock("@/services/reservations.service", () => ({
  reservationsService: { catalogue: jest.fn(), calendrier: jest.fn(), detail: jest.fn(), reserver: jest.fn(), annuler: jest.fn(), mesReservations: jest.fn() },
}));

jest.mock("@/services/test-diagnostic.service", () => ({
  testDiagnosticService: {
    langues: jest.fn().mockResolvedValue([
      { code: "en", libelle: "Anglais", cadre: "CECRL", niveaux: ["A1", "A2", "B1", "B2"], nombreQuestions: 20, disponible: true },
      { code: "zh", libelle: "Mandarin", cadre: "HSK", niveaux: ["HSK 1", "HSK 2"], nombreQuestions: 20, disponible: true },
    ]),
  },
}));

const service = reservationsService as jest.Mocked<typeof reservationsService>;
const ATELIER = detail();

beforeEach(() => {
  jest.clearAllMocks();
  service.catalogue.mockResolvedValue({ items: [ATELIER], total: 1, page: 1, taille: 10 });
  service.mesReservations.mockResolvedValue([]);
});

describe("Réserver un atelier (apprenant)", () => {
  it("liste les ateliers ouverts avec les places restantes ; niveaux de la langue choisie", async () => {
    afficher(<CatalogueView />);
    const carte = within((await screen.findByText(ATELIER.titre)).closest("article")!);
    expect(carte.getByText("3/8 places")).toBeInTheDocument();
    expect(carte.getByText(/90 min/)).toBeInTheDocument();
    expect(carte.getAllByRole("button")).toHaveLength(2);
    expect(carte.getByRole("button", { name: `Détails ${ATELIER.titre}` })).toBeEnabled();
    expect(carte.getByRole("button", { name: `Réserver ${ATELIER.titre}` })).toBeEnabled();
    expect(service.catalogue).toHaveBeenCalledWith({ codeLangue: "en", codeNiveau: null, aPartirDu: null, page: 1, taille: 10 });
    expect(carte.getByText("Ouvert")).toBeInTheDocument();

    const niveau = screen.getByLabelText("Filtrer par niveau requis");
    await waitFor(() => expect(within(niveau).getByRole("option", { name: "B2" })).toBeInTheDocument());
    expect(within(niveau).queryByRole("option", { name: "HSK 1" })).not.toBeInTheDocument();
    fireEvent.change(niveau, { target: { value: "B1" } });
    expect(replace).toHaveBeenCalledWith("/espace/apprenant/ateliers/reserver?langue=en&niveau=B1", { scroll: false });
  });

  it("atelier déjà réservé : Réserver devient non cliquable, Détails reste disponible", async () => {
    service.mesReservations.mockResolvedValue([reservation(ATELIER.idAtelier, ATELIER.dateHeure)]);
    afficher(<CatalogueView />);
    const carte = within((await screen.findByText(ATELIER.titre)).closest("article")!);
    expect(carte.getAllByRole("button")).toHaveLength(2);
    expect(carte.getByRole("button", { name: `Détails ${ATELIER.titre}` })).toBeEnabled();
    expect(carte.getByRole("button", { name: `Déjà réservé ${ATELIER.titre}` })).toBeDisabled();
  });

  it("atelier complet : affiché avec son statut, sans proposer de réserver", async () => {
    service.catalogue.mockResolvedValue({ items: [detail({ statut: "COMPLET", placesRestantes: 0 })], total: 1, page: 1, taille: 10 });
    afficher(<CatalogueView />);
    expect((await screen.findAllByText("Complet")).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Détails/ })).toBeInTheDocument();
  });

  it("la vue et la date rejoignent les autres filtres dans l'URL ; une année incomplète est ignorée", async () => {
    afficher(<CatalogueView />);
    const date = screen.getByLabelText("Filtrer par date");
    fireEvent.change(date, { target: { value: "0002-12-20" } });
    expect(replace).not.toHaveBeenCalled();
    fireEvent.change(date, { target: { value: "2099-12-20" } });
    expect(replace).toHaveBeenLastCalledWith("/espace/apprenant/ateliers/reserver?langue=en&date=2099-12-20", { scroll: false });
    fireEvent.click(screen.getByRole("button", { name: "Mois" }));
    expect(replace).toHaveBeenLastCalledWith(
      "/espace/apprenant/ateliers/reserver?langue=en&vue=mois&date=2099-12-20",
      { scroll: false },
    );
    expect(screen.getByRole("button", { name: "Liste" })).toHaveAttribute("aria-pressed", "true");
  });

  it("réserve depuis le détail et confirme la réservation", async () => {
    service.detail.mockResolvedValue(ATELIER);
    service.reserver.mockResolvedValue(reservation(6, ATELIER.dateHeure, { atelier: { ...reservation(6, ATELIER.dateHeure).atelier, titre: ATELIER.titre } }));
    afficher(<CatalogueView />);
    fireEvent.click(await screen.findByRole("button", { name: `Détails ${ATELIER.titre}` }));

    const panneau = within(await screen.findByRole("dialog", { name: "Détail de l'atelier" }));
    expect(await panneau.findByText("Engager une conversation simple.")).toBeInTheDocument();
    fireEvent.click(panneau.getByRole("button", { name: /Réserver ma place/ }));

    await waitFor(() => expect(service.reserver).toHaveBeenCalledWith(6, expect.anything()));
    expect(await screen.findByText(/Votre place est réservée/)).toBeInTheDocument();
  });

  it("niveau inconnu : explique la raison et propose de passer le test, sans bouton de réservation", async () => {
    service.detail.mockResolvedValue(detail({ reservable: false, raisonNonReservable: "NIVEAU_INCONNU" }));
    afficher(<CatalogueView />);
    fireEvent.click(await screen.findByRole("button", { name: `Détails ${ATELIER.titre}` }));
    const panneau = within(await screen.findByRole("dialog", { name: "Détail de l'atelier" }));
    expect(await panneau.findByText(/Passez le test de positionnement/)).toBeInTheDocument();
    expect(panneau.getByRole("link", { name: "Passer le test" })).toHaveAttribute("href", ROUTES.apprenant.testDiagnostic.demarrage);
    expect(panneau.queryByRole("button", { name: /Réserver ma place/ })).not.toBeInTheDocument();
  });

  it("409 : message du backend, fiche et liste relues pour montrer l'état réel", async () => {
    const complet = detail({ statut: "COMPLET", placesRestantes: 0, reservable: false, raisonNonReservable: "ATELIER_COMPLET" });
    service.detail.mockResolvedValueOnce(ATELIER).mockResolvedValue(complet);
    service.reserver.mockRejectedValue(new ApiError(409, "Cet atelier est complet.", "Cet atelier est complet."));
    afficher(<CatalogueView />);
    fireEvent.click(await screen.findByRole("button", { name: `Détails ${ATELIER.titre}` }));
    const panneau = within(await screen.findByRole("dialog", { name: "Détail de l'atelier" }));
    expect(await panneau.findByText("5 sur 8")).toBeInTheDocument();
    fireEvent.click(panneau.getByRole("button", { name: /Réserver ma place/ }));

    expect(await panneau.findByRole("alert")).toHaveTextContent("Cet atelier est complet.");
    expect(await panneau.findByText("0 sur 8")).toBeInTheDocument();
    expect(panneau.queryByRole("button", { name: /Réserver ma place/ })).not.toBeInTheDocument();
    expect(panneau.getAllByText("Cet atelier est complet.")).toHaveLength(1);
    expect(service.catalogue).toHaveBeenCalledTimes(2);
  });

  it("panne du serveur : la fiche reste affichée et la réservation peut être retentée", async () => {
    service.detail.mockResolvedValue(ATELIER);
    service.reserver.mockRejectedValue(new ApiError(500, "Erreur"));
    afficher(<CatalogueView />);
    fireEvent.click(await screen.findByRole("button", { name: `Détails ${ATELIER.titre}` }));
    const panneau = within(await screen.findByRole("dialog", { name: "Détail de l'atelier" }));
    fireEvent.click(await panneau.findByRole("button", { name: /Réserver ma place/ }));
    expect(await panneau.findByRole("alert")).toBeInTheDocument();
    expect(panneau.getByRole("button", { name: /Réserver ma place/ })).toBeEnabled();
    expect(service.detail).toHaveBeenCalledTimes(1);
  });

  it("atelier annulé : motif affiché, pas de places à proposer", async () => {
    service.detail.mockResolvedValue(
      detail({ statut: "ANNULE", motifAnnulation: "Formateur absent", reservable: false, raisonNonReservable: "ATELIER_NON_OUVERT" }),
    );
    afficher(<CatalogueView />);
    fireEvent.click(await screen.findByRole("button", { name: `Détails ${ATELIER.titre}` }));
    const panneau = within(await screen.findByRole("dialog", { name: "Détail de l'atelier" }));
    expect(await panneau.findByText("Motif : Formateur absent")).toBeInTheDocument();
    expect(panneau.queryByText("Places restantes")).not.toBeInTheDocument();
  });

  it("aucun atelier pour ces filtres", async () => {
    service.catalogue.mockResolvedValue({ items: [], total: 0, page: 1, taille: 10 });
    afficher(<CatalogueView />);
    expect(await screen.findByText("Aucun atelier à venir ne correspond à ces filtres.")).toBeInTheDocument();
  });
});
