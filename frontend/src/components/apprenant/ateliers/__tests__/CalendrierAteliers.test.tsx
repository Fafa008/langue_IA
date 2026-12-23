import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import CalendrierAteliers from "@/components/apprenant/ateliers/CalendrierAteliers";
import { ApiError } from "@/lib/api-client";
import { ajouterJours, aujourdhui, debutDuJour, decalerPeriode, formatJourLong, joursAffiches } from "@/lib/calendrier";
import { reservationsService } from "@/services/reservations.service";
import { afficher } from "@/test/rendu-avec-query";
import { detail } from "@/test/reservations";

jest.mock("@/services/reservations.service", () => ({ reservationsService: { calendrier: jest.fn() } }));

const service = reservationsService as jest.Mocked<typeof reservationsService>;
const props = { codeLangue: "en", codeNiveau: "B1", onJour: jest.fn(), onSemaine: jest.fn(), onVoir: jest.fn() };

// Semaine prochaine : toutes les séances sont à venir, quel que soit le jour où le test tourne
const LUNDI = decalerPeriode("semaine", aujourdhui(), 1);
const a9h = (jour: string) => new Date(Date.parse(debutDuJour(jour)) + 9 * 3_600_000).toISOString();
const seance = (id: number, jour: string, champs = {}) =>
  detail({ idAtelier: id, titre: `Séance ${id}`, dateHeure: a9h(jour), fin: new Date(Date.parse(a9h(jour)) + 90 * 60_000).toISOString(), ...champs });

beforeEach(() => jest.clearAllMocks());

describe("Calendrier des ateliers (apprenant)", () => {
  it("semaine : séance au bon jour avec titre, langue, niveau, durée et formateur ; clic : détail", async () => {
    const mardi = ajouterJours(LUNDI, 1);
    service.calendrier.mockResolvedValue([seance(1, mardi)]);
    afficher(<CalendrierAteliers {...props} vue="semaine" jour={LUNDI} />);

    const bouton = await screen.findByRole("button", { name: /Séance 1/ });
    expect(within(screen.getByLabelText(formatJourLong(mardi))).getByRole("button", { name: /Séance 1/ })).toBe(bouton);
    expect(bouton).toHaveTextContent("09:00 – 10:30 (90 min)");
    expect(bouton).toHaveTextContent("Anglais · B1");
    expect(bouton).toHaveTextContent("Hery RANDRIA");
    expect(service.calendrier).toHaveBeenCalledWith({
      codeLangue: "en",
      codeNiveau: "B1",
      premierJour: LUNDI,
      dernierJour: ajouterJours(LUNDI, 6),
    });
    fireEvent.click(bouton);
    expect(props.onVoir).toHaveBeenCalledWith(expect.objectContaining({ idAtelier: 1 }));
  });

  it("statuts complet et annulé : badges et styles distincts", async () => {
    service.calendrier.mockResolvedValue([
      seance(1, LUNDI),
      seance(2, LUNDI, { statut: "COMPLET", placesRestantes: 0 }),
      seance(3, LUNDI, { statut: "ANNULE" }),
    ]);
    afficher(<CalendrierAteliers {...props} vue="semaine" jour={LUNDI} />);
    const boutons = await screen.findAllByRole("button", { name: /Séance/ });
    expect(boutons.map((b) => b.dataset.statut)).toEqual(["OUVERT", "COMPLET", "ANNULE"]);
    expect(within(boutons[1]).getByText("Complet")).toBeInTheDocument();
    expect(within(boutons[2]).getByText("Annulé")).toBeInTheDocument();
    expect(within(boutons[2]).getByText("Séance 3")).toHaveClass("line-through");
    expect(new Set(boutons.map((b) => b.className)).size).toBe(3);
  });

  it("recherche : filtre les séances du calendrier sans tenir compte des accents", async () => {
    service.calendrier.mockResolvedValue([seance(1, LUNDI), seance(2, LUNDI)]);
    afficher(<CalendrierAteliers {...props} vue="semaine" jour={LUNDI} recherche="seance 2" />);

    expect(await screen.findByRole("button", { name: /Séance 2/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Séance 1/ })).not.toBeInTheDocument();
  });

  it("mois : trois séances par jour, les suivantes s'ouvrent dans la semaine", async () => {
    service.calendrier.mockResolvedValue([1, 2, 3, 4, 5].map((id) => seance(id, LUNDI)));
    afficher(<CalendrierAteliers {...props} vue="mois" jour={LUNDI} />);
    expect(await screen.findAllByRole("button", { name: /Séance/ })).toHaveLength(3);
    expect(screen.getAllByRole("listitem", { hidden: true }).filter((li) => li.getAttribute("aria-label"))).toHaveLength(
      joursAffiches("mois", LUNDI).length,
    );
    fireEvent.click(screen.getByRole("button", { name: "+ 2 autres ateliers" }));
    expect(props.onSemaine).toHaveBeenCalledWith(LUNDI);
  });

  it("navigation : période suivante, retour à aujourd'hui, pas de période passée", async () => {
    service.calendrier.mockResolvedValue([]);
    const { unmount } = afficher(<CalendrierAteliers {...props} vue="semaine" jour={LUNDI} />);
    fireEvent.click(screen.getByRole("button", { name: "Semaine suivante" }));
    expect(props.onJour).toHaveBeenLastCalledWith(ajouterJours(LUNDI, 7));
    fireEvent.click(screen.getByRole("button", { name: "Aujourd'hui" }));
    expect(props.onJour).toHaveBeenLastCalledWith(null);
    unmount();

    // Lien ancien : la date passée est ramenée à aujourd'hui
    afficher(<CalendrierAteliers {...props} vue="mois" jour="2020-01-01" />);
    expect(screen.getByRole("button", { name: "Mois précédent" })).toBeDisabled();
    expect(service.calendrier).toHaveBeenLastCalledWith(
      expect.objectContaining({ premierJour: joursAffiches("mois", aujourdhui())[0] }),
    );
  });

  it("chargement puis période vide, sans bloquer la navigation", async () => {
    let repondre: (ateliers: []) => void = () => {};
    service.calendrier.mockReturnValue(new Promise((resolve) => (repondre = resolve)));
    afficher(<CalendrierAteliers {...props} vue="semaine" jour={LUNDI} />);
    expect(screen.getByLabelText("Chargement du calendrier")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Semaine suivante" })).toBeEnabled();
    repondre([]);
    expect(await screen.findByText("Aucun atelier à venir sur cette période.")).toBeInTheDocument();
  });

  it("erreur : message et nouvel essai", async () => {
    service.calendrier.mockRejectedValueOnce(new ApiError(400, "Refus", "Filtre refusé.")).mockResolvedValue([seance(1, LUNDI)]);
    afficher(<CalendrierAteliers {...props} vue="semaine" jour={LUNDI} />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Semaine suivante" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(screen.getByText("Séance 1")).toBeInTheDocument());
  });
});
