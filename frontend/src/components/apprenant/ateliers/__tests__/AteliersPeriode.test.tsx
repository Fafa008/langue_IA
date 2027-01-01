import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import AteliersPeriode from "@/components/apprenant/ateliers/AteliersPeriode";
import { ApiError } from "@/lib/api-client";
import { ajouterJours, aujourdhui, bornesPeriode, debutDuJour, decalerPeriode } from "@/lib/calendrier";
import { reservationsService } from "@/services/reservations.service";
import { afficher } from "@/test/rendu-avec-query";
import { detail } from "@/test/reservations";

jest.mock("@/services/reservations.service", () => ({ reservationsService: { calendrier: jest.fn() } }));

const service = reservationsService as jest.Mocked<typeof reservationsService>;
const onJour = jest.fn();
const onVoir = jest.fn();
const props = {
  codeLangue: "en",
  codeNiveau: "B1",
  recherche: "",
  idAteliersReserves: new Set<number>(),
  onJour,
  onVoir,
};

const LUNDI = decalerPeriode("semaine", aujourdhui(), 1);
const a9h = (jour: string) => new Date(Date.parse(debutDuJour(jour)) + 9 * 3_600_000).toISOString();
const seance = (id: number, jour: string, champs = {}) =>
  detail({ idAtelier: id, titre: `Séance ${id}`, dateHeure: a9h(jour), fin: new Date(Date.parse(a9h(jour)) + 90 * 60_000).toISOString(), ...champs });
const section = () => screen.getByRole("region", { name: "Ateliers de la période" });
const carte = async (titre: string) => (await within(section()).findByRole("heading", { name: titre })).closest("article")!;

beforeEach(() => jest.clearAllMocks());

afterEach(() => jest.useRealTimers());

describe("Ateliers de la période (apprenant)", () => {
  it("semaine : cartes complètes et bornes du lundi au dimanche", async () => {
    const mardi = ajouterJours(LUNDI, 1);
    service.calendrier.mockResolvedValue([seance(1, mardi)]);
    afficher(<AteliersPeriode {...props} vue="semaine" jour={LUNDI} />);

    const atelier = await carte("Séance 1");
    expect(await within(atelier).findByText("09:00:00 – 10:30:00 · 90 min")).toBeInTheDocument();
    expect(atelier).toHaveTextContent("Anglais");
    expect(atelier).toHaveTextContent("B1");
    expect(atelier).toHaveTextContent("Hery RANDRIA");
    expect(service.calendrier).toHaveBeenCalledWith({
      codeLangue: "en",
      codeNiveau: "B1",
      premierJour: LUNDI,
      dernierJour: ajouterJours(LUNDI, 6),
    });
    expect(within(atelier).getAllByRole("button")).toHaveLength(2);
    fireEvent.click(within(atelier).getByRole("button", { name: "Détails Séance 1" }));
    expect(onVoir).toHaveBeenCalledWith(expect.objectContaining({ idAtelier: 1 }));
  });

  it("mois : ne charge que les dates du mois choisi", async () => {
    jest.useFakeTimers({
      doNotFake: [
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
        "setImmediate",
        "clearImmediate",
        "nextTick",
        "queueMicrotask",
      ],
    });
    jest.setSystemTime(new Date("2026-12-01T10:00:00Z"));
    const seanceDecembre = seance(1, "2026-12-15");
    service.calendrier.mockResolvedValue([seanceDecembre]);
    afficher(<AteliersPeriode {...props} vue="mois" jour="2026-12-15" />);
    expect(await screen.findByRole("heading", { name: "Séance 1" })).toBeInTheDocument();
    expect(service.calendrier).toHaveBeenCalledWith({
      codeLangue: "en",
      codeNiveau: "B1",
      ...bornesPeriode("mois", "2026-12-15"),
    });
  });

  it("statuts complets et annulés : détails accessibles, réservation désactivée", async () => {
    service.calendrier.mockResolvedValue([
      seance(1, LUNDI),
      seance(2, LUNDI, { statut: "COMPLET", placesRestantes: 0 }),
      seance(3, LUNDI, { statut: "ANNULE" }),
    ]);
    afficher(<AteliersPeriode {...props} vue="semaine" jour={LUNDI} />);
    const complet = await carte("Séance 2");
    const annule = await carte("Séance 3");
    expect(await within(complet).findByRole("button", { name: "Complet Séance 2" })).toBeDisabled();
    expect(within(complet).getAllByRole("button")).toHaveLength(2);
    expect(within(complet).getByRole("button", { name: "Détails Séance 2" })).toBeEnabled();
    expect(within(annule).getByRole("button", { name: "Annulé Séance 3" })).toBeDisabled();
    expect(within(annule).getByRole("button", { name: "Détails Séance 3" })).toBeEnabled();
  });

  it("recherche : filtre les cartes de la période sans tenir compte des accents", async () => {
    service.calendrier.mockResolvedValue([seance(1, LUNDI), seance(2, LUNDI)]);
    afficher(<AteliersPeriode {...props} vue="semaine" jour={LUNDI} recherche="seance 2" />);
    expect(await screen.findByRole("heading", { name: "Séance 2" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Séance 1" })).not.toBeInTheDocument();
  });

  it("atelier déjà réservé : bouton Réserver désactivé, Détails reste disponible", async () => {
    service.calendrier.mockResolvedValue([seance(1, LUNDI)]);
    afficher(<AteliersPeriode {...props} idAteliersReserves={new Set([1])} vue="semaine" jour={LUNDI} />);
    const atelier = await carte("Séance 1");
    expect(await within(atelier).findByRole("button", { name: "Déjà réservé Séance 1" })).toBeDisabled();
    expect(within(atelier).getByRole("button", { name: "Détails Séance 1" })).toBeEnabled();
    expect(within(atelier).getAllByRole("button")).toHaveLength(2);
  });

  it("navigation : période suivante, retour à aujourd'hui, pas de période passée", async () => {
    service.calendrier.mockResolvedValue([]);
    const { unmount } = afficher(<AteliersPeriode {...props} vue="semaine" jour={LUNDI} />);
    fireEvent.click(screen.getByRole("button", { name: "Semaine suivante" }));
    expect(onJour).toHaveBeenLastCalledWith(ajouterJours(LUNDI, 7));
    fireEvent.click(screen.getByRole("button", { name: "Aujourd'hui" }));
    expect(onJour).toHaveBeenLastCalledWith(null);
    unmount();

    afficher(<AteliersPeriode {...props} vue="mois" jour="2020-01-01" />);
    expect(screen.getByRole("button", { name: "Mois précédent" })).toBeDisabled();
  });

  it("chargement, période vide et erreur : navigation et nouvel essai accessibles", async () => {
    let repondre: (ateliers: []) => void = () => {};
    service.calendrier.mockReturnValue(new Promise((resolve) => (repondre = resolve)));
    afficher(<AteliersPeriode {...props} vue="semaine" jour={LUNDI} />);
    expect(screen.getByLabelText("Chargement des ateliers")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Semaine suivante" })).toBeEnabled();
    repondre([]);
    expect(await screen.findByText("Aucun atelier à venir sur cette période.")).toBeInTheDocument();
  });

  it("erreur : message et nouvel essai", async () => {
    service.calendrier.mockRejectedValueOnce(new ApiError(400, "Refus", "Filtre refusé.")).mockResolvedValue([seance(1, LUNDI)]);
    afficher(<AteliersPeriode {...props} vue="semaine" jour={LUNDI} />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Semaine suivante" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Séance 1" })).toBeInTheDocument());
  });
});
