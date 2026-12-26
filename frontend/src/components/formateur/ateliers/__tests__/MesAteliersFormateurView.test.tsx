import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import MesAteliersFormateurView from "@/components/formateur/ateliers/MesAteliersFormateurView";
import { ApiError } from "@/lib/api-client";
import { ateliersFormateurService } from "@/services/ateliers-formateur.service";
import { detail } from "@/test/reservations";
import { afficher } from "@/test/rendu-avec-query";
import type { PresenceParticipant } from "@/types/atelier";

jest.mock("@/services/ateliers-formateur.service", () => ({
  ateliersFormateurService: { mesAteliers: jest.fn(), presences: jest.fn(), enregistrerPresence: jest.fn() },
}));

const mesAteliers = ateliersFormateurService.mesAteliers as jest.Mock;
const presences = ateliersFormateurService.presences as jest.Mock;
const enregistrerPresence = ateliersFormateurService.enregistrerPresence as jest.Mock;

const DEBATS = detail({ idAtelier: 1, titre: "Débat d'actualité", salle: "Salle Ivato", inscrits: 8, capaciteMax: 8, statut: "COMPLET" });
const DELF = detail({ idAtelier: 2, titre: "Préparation DELF", salle: "Salle Isoraka", inscrits: 3, capaciteMax: 10 });
const PASSE = detail({ idAtelier: 3, titre: "Raconter un voyage", inscrits: 6, dateHeure: "2026-01-10T13:00:00Z" });

const ROVA: PresenceParticipant = {
  idReservation: 41,
  idUser: 7,
  prenom: "Rova",
  nom: "RAKOTO",
  statutPresence: "NON_RENSEIGNE",
  dateSaisiePresence: null,
};

beforeEach(() => {
  jest.clearAllMocks();
  mesAteliers.mockResolvedValue({ aVenir: [DEBATS, DELF], passes: [PASSE] });
  presences.mockResolvedValue([ROVA]);
});

const ligne = (titre: string) => screen.getByText(titre).closest("tr")!;

describe("Mes ateliers (formateur)", () => {
  it("onglets À venir / Passés avec leurs nombres ; inscrits sur la capacité et statut", async () => {
    afficher(<MesAteliersFormateurView />);
    expect(await screen.findByRole("tab", { name: "À venir (2)" })).toHaveAttribute("aria-selected", "true");
    expect(within(ligne("Débat d'actualité")).getByText("8 / 8")).toBeInTheDocument();
    expect(within(ligne("Débat d'actualité")).getByText("Complet")).toBeInTheDocument();
    expect(screen.queryByText("Raconter un voyage")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Passés (1)" }));
    expect(screen.getByText("Raconter un voyage")).toBeInTheDocument();
  });

  it("recherche (sans accents) et filtre de statut appliqués localement", async () => {
    afficher(<MesAteliersFormateurView />);
    await screen.findByText("Préparation DELF");

    fireEvent.change(screen.getByLabelText("Filtrer par statut"), { target: { value: "COMPLET" } });
    expect(screen.queryByText("Préparation DELF")).not.toBeInTheDocument();
    expect(screen.getByText("Débat d'actualité")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filtrer par statut"), { target: { value: "" } });
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un atelier" }), { target: { value: "preparation" } });
    await waitFor(() => expect(screen.queryByText("Débat d'actualité")).not.toBeInTheDocument());
    expect(screen.getByText("Préparation DELF")).toBeInTheDocument();
    expect(mesAteliers).toHaveBeenCalledTimes(1); // aucun nouvel appel au backend
  });

  it("affiche les participants avec leur présence non renseignée par défaut", async () => {
    afficher(<MesAteliersFormateurView />);
    fireEvent.click(within(await waitFor(() => ligne("Préparation DELF"))).getByRole("button", { name: /Inscrits/ }));
    const panneau = within(await screen.findByRole("dialog", { name: "Inscrits" }));
    expect(await panneau.findByText("Rova RAKOTO")).toBeInTheDocument();
    expect(panneau.getByLabelText("Statut de présence de Rova RAKOTO")).toHaveValue("");
    expect(panneau.getByRole("option", { name: "Non renseigné" })).toBeInTheDocument();
    expect(presences).toHaveBeenCalledWith(2);
  });

  it("le formateur enregistre une présence et met à jour le statut affiché", async () => {
    enregistrerPresence.mockResolvedValue({
      ...ROVA,
      statutPresence: "PRESENT",
      dateSaisiePresence: "2026-12-03T14:00:00Z",
    });
    afficher(<MesAteliersFormateurView />);
    fireEvent.click(within(await waitFor(() => ligne("Préparation DELF"))).getByRole("button", { name: /Inscrits/ }));
    const panneau = within(await screen.findByRole("dialog", { name: "Inscrits" }));
    const select = await panneau.findByLabelText("Statut de présence de Rova RAKOTO");

    fireEvent.change(select, { target: { value: "PRESENT" } });
    await waitFor(() => expect(enregistrerPresence).toHaveBeenCalledWith(2, 41, "PRESENT"));
    await waitFor(() => expect(select).toHaveValue("PRESENT"));
    expect(panneau.getByText("Saisie le 03/12/2026 17:00:00")).toBeInTheDocument();
  });

  it("affiche le refus du backend sans modifier le statut", async () => {
    enregistrerPresence.mockRejectedValue(new ApiError(403, "Droits insuffisants.", "Droits insuffisants."));
    afficher(<MesAteliersFormateurView />);
    fireEvent.click(within(await waitFor(() => ligne("Préparation DELF"))).getByRole("button", { name: /Inscrits/ }));
    const panneau = within(await screen.findByRole("dialog", { name: "Inscrits" }));
    const select = await panneau.findByLabelText("Statut de présence de Rova RAKOTO");

    fireEvent.change(select, { target: { value: "ABSENT" } });
    expect(await panneau.findByText("Vous n'avez pas les droits nécessaires pour cette action.")).toBeInTheDocument();
    expect(select).toHaveValue("");
  });

  it("affiche le détail sans nouvelle requête", async () => {
    afficher(<MesAteliersFormateurView />);
    fireEvent.click(within(await waitFor(() => ligne("Préparation DELF"))).getByRole("button", { name: /Détail/ }));
    const panneau = within(await screen.findByRole("dialog", { name: "Détail de l'atelier" }));
    expect(panneau.getByText("Salle Isoraka")).toBeInTheDocument();
    expect(panneau.getByText("3 / 10")).toBeInTheDocument();
  });

  it("aucun atelier à venir", async () => {
    mesAteliers.mockResolvedValue({ aVenir: [], passes: [] });
    afficher(<MesAteliersFormateurView />);
    expect(await screen.findByText("Aucun atelier à venir ne vous est attribué.")).toBeInTheDocument();
  });
});
