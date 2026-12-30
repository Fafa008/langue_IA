import { fireEvent, screen, within } from "@testing-library/react";
import { Clock } from "lucide-react";
import MonAbonnementView from "@/components/apprenant/abonnement/MonAbonnementView";
import JaugeQuota from "@/components/apprenant/abonnement/JaugeQuota";
import { ApiError } from "@/lib/api-client";
import { ROUTES } from "@/lib/routes";
import { abonnementService } from "@/services/abonnement.service";
import { afficher } from "@/test/rendu-avec-query";
import type { Abonnement } from "@/types/abonnement";

jest.mock("@/services/abonnement.service", () => ({
  abonnementService: { monAbonnement: jest.fn() },
}));

const service = abonnementService as jest.Mocked<typeof abonnementService>;

const BASE: Abonnement = {
  idAbonnement: 8,
  dateDebut: "2026-12-29",
  dateFin: "2027-03-29",
  statut: "ACTIF",
  quotaHeures: 12,
  quotaAteliers: 3,
  formule: {
    idFormule: 2,
    libelle: "Luxe",
    prixMensuel: 100000,
    dureeMois: 3,
    quotaHeures: 12,
    quotaAteliers: 3,
    langues: [],
  },
};

beforeEach(() => {
  jest.clearAllMocks();
  service.monAbonnement.mockResolvedValue({ ...BASE, heuresConsommees: 3, ateliersConsommes: 1 });
});

describe("Mon abonnement (apprenant, US178)", () => {
  it("affiche la formule, le statut réel, les dates et les jauges de consommation", async () => {
    afficher(<MonAbonnementView />);

    expect(await screen.findByRole("heading", { name: "Formule Luxe" })).toBeInTheDocument();
    expect(screen.getByText("Actif")).toBeInTheDocument();
    expect(screen.getByText(/Du 29\/12\/2026 au 29\/03\/2027/)).toBeInTheDocument();
    expect(screen.getByText("3 mois")).toBeInTheDocument();
    expect(screen.getByText(/100.?000 Ar \/ mois/)).toBeInTheDocument();

    const heures = screen.getByRole("progressbar", { name: "Consommation : Heures de cours" });
    expect(heures).toHaveAttribute("aria-valuenow", "25");
    expect(screen.getByText("9 h sur 12 h")).toBeInTheDocument();
    expect(screen.getByText("3 h")).toBeInTheDocument();

    const ateliers = screen.getByRole("progressbar", { name: "Consommation : Ateliers" });
    expect(ateliers).toHaveAttribute("aria-valuenow", "33");
    expect(screen.getByText("2 ateliers sur 3 ateliers")).toBeInTheDocument();

    expect(screen.getByRole("link", { name: /Voir mes factures/ })).toHaveAttribute("href", ROUTES.apprenant.factures);
  });

  it("signale un quota épuisé et ne descend jamais sous zéro", async () => {
    service.monAbonnement.mockResolvedValue({
      ...BASE,
      heuresConsommees: 12,
      quotaHeures: 4,
      ateliersConsommes: 9,
    });
    afficher(<MonAbonnementView />);

    expect(await screen.findAllByText("Quota épuisé")).toHaveLength(2);
    const heures = screen.getByRole("progressbar", { name: "Consommation : Heures de cours" });
    expect(heures).toHaveAttribute("aria-valuenow", "100");
    expect(screen.getByText("0 h sur 4 h")).toBeInTheDocument();
    expect(screen.queryByText("-8 h")).not.toBeInTheDocument();
  });

  it("quota nul : signalé sans jauge ni consommation inventée", async () => {
    service.monAbonnement.mockResolvedValue({
      ...BASE,
      quotaHeures: 0,
      quotaAteliers: 0,
      heuresConsommees: 0,
      ateliersConsommes: 0,
    });
    afficher(<MonAbonnementView />);

    expect(await screen.findAllByText("Aucun quota inclus")).toHaveLength(2);
    expect(screen.getAllByText("Aucun quota n'est inclus dans cette formule.")).toHaveLength(2);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("consommation non exposée par le backend : aucune valeur inventée", async () => {
    service.monAbonnement.mockResolvedValue({ ...BASE, heuresConsommees: undefined, ateliersConsommes: undefined });
    afficher(<MonAbonnementView />);

    expect(await screen.findAllByText("Consommation non disponible pour le moment.")).toHaveLength(2);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText(/Restant :/)).not.toBeInTheDocument();
  });

  it.each(["EN_ATTENTE", "SUSPENDU", "EXPIRE"] as const)(
    "statut %s : message dédié, quotas inclus visibles mais aucun faux quota disponible",
    async (statut) => {
      service.monAbonnement.mockResolvedValue({ ...BASE, statut, heuresConsommees: 0, ateliersConsommes: 0 });
      afficher(<MonAbonnementView />);

      expect(await screen.findByText(statut === "EN_ATTENTE" ? "En attente de paiement" : statut === "SUSPENDU" ? "Suspendu" : "Expiré")).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(
        statut === "EN_ATTENTE"
          ? /en attente de paiement/
          : statut === "SUSPENDU"
            ? /suspendu/
            : /expiré/,
      );
      expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
      expect(screen.queryByText(/Restant :/)).not.toBeInTheDocument();
      expect(screen.getByText("12 h")).toBeInTheDocument();
      expect(screen.getByText("3 ateliers")).toBeInTheDocument();
      const lienSouscription = screen.queryByRole("link", { name: /Souscrire un nouvel abonnement/ });
      if (statut === "EXPIRE") {
        expect(lienSouscription).toHaveAttribute("href", ROUTES.register);
      } else {
        expect(lienSouscription).not.toBeInTheDocument();
      }
    },
  );

  it("abonnement expiré : point d'entrée vers la souscription (T9-01)", async () => {
    service.monAbonnement.mockResolvedValue({ ...BASE, statut: "EXPIRE" });
    afficher(<MonAbonnementView />);

    expect(await screen.findByRole("link", { name: /Souscrire un nouvel abonnement/ })).toHaveAttribute(
      "href",
      ROUTES.register,
    );
  });

  it("aucun abonnement (404) : état vide et lien vers l'inscription", async () => {
    service.monAbonnement.mockRejectedValue(new ApiError(404, "Abonnement introuvable."));
    afficher(<MonAbonnementView />);

    expect(await screen.findByRole("heading", { name: "Aucun abonnement" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Souscrire un abonnement" })).toHaveAttribute("href", ROUTES.register);
  });

  it("erreur : message traduit et bouton Réessayer relance la lecture", async () => {
    service.monAbonnement
      .mockRejectedValueOnce(new ApiError(500, "Erreur", "Panne du serveur"))
      .mockResolvedValueOnce(BASE);
    afficher(<MonAbonnementView />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Le serveur rencontre un problème. Réessayez plus tard.");
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { name: "Formule Luxe" })).toBeInTheDocument();
  });

  it("affiche un chargement accessible le temps de la requête", () => {
    service.monAbonnement.mockReturnValue(new Promise(() => {}));
    afficher(<MonAbonnementView />);
    expect(screen.getByLabelText("Chargement de votre abonnement")).toBeInTheDocument();
  });

  it("JaugeQuota gère directement un quota nul et une consommation inconnue", () => {
    const { unmount } = afficher(
      <JaugeQuota libelle="Ateliers" quota={0} consomme={2} formater={(v) => `${v}`} icone={Clock} />,
    );
    expect(screen.getByText("Aucun quota inclus")).toBeInTheDocument();
    unmount();

    afficher(<JaugeQuota libelle="Ateliers" quota={3} formater={(v) => `${v}`} icone={Clock} />);
    expect(screen.getByText("Consommation non disponible pour le moment.")).toBeInTheDocument();
    expect(within(screen.getByText(/Quota inclus/)).getByText("3")).toBeInTheDocument();
  });
});
