import { fireEvent, screen, within } from "@testing-library/react";
import { Clock } from "lucide-react";
import MonAbonnementView from "@/components/apprenant/abonnement/MonAbonnementView";
import JaugeQuota from "@/components/apprenant/abonnement/JaugeQuota";
import { ApiError } from "@/lib/api-client";
import { ROUTES } from "@/lib/routes";
import { abonnementService } from "@/services/abonnement.service";
import { facturationService } from "@/services/facturation.service";
import { afficher } from "@/test/rendu-avec-query";
import type { Abonnement } from "@/types/abonnement";
import type { Facture } from "@/types/facturation";

jest.mock("@/services/abonnement.service", () => ({
  abonnementService: { monAbonnement: jest.fn() },
}));

jest.mock("@/services/facturation.service", () => ({
  facturationService: {
    listerFactures: jest.fn(),
    detailFacture: jest.fn(),
    listerModesPaiement: jest.fn(),
    payerSimule: jest.fn(),
  },
}));

const service = abonnementService as jest.Mocked<typeof abonnementService>;
const facturation = facturationService as jest.Mocked<typeof facturationService>;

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

const FACTURE_PARTIELLE: Facture = {
  idFacture: 12,
  idApprenant: 1,
  idAbonnement: 8,
  numeroFacture: "FAC/2026/00012",
  dateEmission: "2026-12-20",
  dateEcheance: "2027-01-05",
  montantRemise: 0,
  montantTotal: 60000,
  montantPaye: 20000,
  statut: "PARTIELLEMENT_PAYEE",
  typeFacture: "ABONNEMENT",
  devise: "MGA",
  lignes: [],
};

beforeEach(() => {
  jest.clearAllMocks();
  service.monAbonnement.mockResolvedValue({ ...BASE, heuresConsommees: 3, ateliersConsommes: 1 });
  facturation.listerFactures.mockResolvedValue([]);
});

describe("Mon abonnement (apprenant, US178)", () => {
  it("affiche la formule, le statut réel, les dates et les jauges de consommation", async () => {
    afficher(<MonAbonnementView />);

    expect(await screen.findByRole("heading", { name: "Luxe" })).toBeInTheDocument();
    expect(screen.getAllByText("Actif")).toHaveLength(2);
    expect(screen.getByText(/Du 29\/12\/2026 au 29\/03\/2027 · engagement de 3 mois/)).toBeInTheDocument();
    expect(screen.getByText(/100.?000 Ar \/ mois/)).toBeInTheDocument();
    expect(screen.getByText("Toutes les langues")).toBeInTheDocument();

    const heures = screen.getByRole("progressbar", { name: "Quota restant : Heures IA" });
    expect(heures).toHaveAttribute("aria-valuenow", "75");
    expect(screen.getByText("9 restants / 12")).toBeInTheDocument();
    expect(screen.getByText(/3 heures IA consommées, calculées automatiquement/)).toBeInTheDocument();

    const ateliers = screen.getByRole("progressbar", { name: "Quota restant : Ateliers en présentiel" });
    expect(ateliers).toHaveAttribute("aria-valuenow", "67");
    expect(screen.getByText("2 restants / 3")).toBeInTheDocument();
    expect(screen.getByText("1 atelier décompté")).toBeInTheDocument();

    expect(screen.getByRole("link", { name: /Voir mes factures/ })).toHaveAttribute("href", ROUTES.apprenant.factures);
    expect(screen.getByRole("link", { name: /Voir les ateliers/ })).toHaveAttribute("href", ROUTES.apprenant.ateliers);
    expect(screen.getByRole("link", { name: "Mon abonnement" })).toHaveAttribute("href", ROUTES.apprenant.abonnement);
    expect(screen.getByRole("link", { name: "Factures" })).toHaveAttribute("href", ROUTES.apprenant.factures);
  });

  it("affiche les langues couvertes par la formule lorsqu'elles sont exposées", async () => {
    service.monAbonnement.mockResolvedValue({
      ...BASE,
      heuresConsommees: 3,
      ateliersConsommes: 1,
      formule: { ...BASE.formule, langues: ["en", "fr"] },
    });
    afficher(<MonAbonnementView />);

    expect(await screen.findByText("Anglais · Français")).toBeInTheDocument();
  });

  it("affiche la prochaine échéance depuis les factures et l'historique de l'abonnement courant", async () => {
    facturation.listerFactures.mockResolvedValue([
      FACTURE_PARTIELLE,
      { ...FACTURE_PARTIELLE, idFacture: 13, numeroFacture: "FAC/2026/00013", montantPaye: 60000, statut: "PAYEE" },
    ]);
    afficher(<MonAbonnementView />);

    const echeance = await screen.findByRole("region", { name: "Prochaine échéance" });
    expect(within(echeance).getByText(/40.?000 Ar/)).toBeInTheDocument();
    expect(within(echeance).getByText("à régler le 05/01/2027")).toBeInTheDocument();
    expect(within(echeance).getByRole("link", { name: "Consulter la facture" })).toHaveAttribute(
      "href",
      ROUTES.apprenant.facture(12),
    );

    const historique = screen.getByRole("region", { name: "Historique des abonnements" });
    expect(within(historique).getByText("Luxe")).toBeInTheDocument();
    expect(within(historique).getByText("29/12/2026 – 29/03/2027")).toBeInTheDocument();
    expect(within(historique).getByText("Actif")).toBeInTheDocument();
  });

  it("aucune échéance en attente : message dédié sans facture inventée", async () => {
    afficher(<MonAbonnementView />);

    const echeance = await screen.findByRole("region", { name: "Prochaine échéance" });
    expect(await within(echeance).findByText("Aucune échéance en attente.")).toBeInTheDocument();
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
    const heures = screen.getByRole("progressbar", { name: "Quota restant : Heures IA" });
    expect(heures).toHaveAttribute("aria-valuenow", "0");
    expect(screen.getByText("0 restant / 4")).toBeInTheDocument();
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
    expect(screen.queryByText(/restants? \//)).not.toBeInTheDocument();
  });

  it.each(["EN_ATTENTE", "SUSPENDU", "EXPIRE"] as const)(
    "statut %s : message dédié, quotas inclus visibles mais aucun faux quota disponible",
    async (statut) => {
      service.monAbonnement.mockResolvedValue({ ...BASE, statut, heuresConsommees: 0, ateliersConsommes: 0 });
      afficher(<MonAbonnementView />);

      const libelleStatut =
        statut === "EN_ATTENTE" ? "En attente de paiement" : statut === "SUSPENDU" ? "Suspendu" : "Expiré";
      expect((await screen.findAllByText(libelleStatut)).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByRole("alert")).toHaveTextContent(
        statut === "EN_ATTENTE"
          ? /en attente de paiement/
          : statut === "SUSPENDU"
            ? /suspendu/
            : /expiré/,
      );
      expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
      expect(screen.queryByText(/restants? \//)).not.toBeInTheDocument();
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

  it("réponse 200 avec quotas nuls : aucun abonnement, pas de carte d'abonnement", async () => {
    service.monAbonnement.mockResolvedValue({
      idAbonnement: 0,
      dateDebut: "2027-01-02",
      dateFin: "2027-01-02",
      statut: "EN_ATTENTE",
      quotaHeures: 0,
      quotaAteliers: 0,
      formule: {
        idFormule: 0,
        libelle: "",
        prixMensuel: 0,
        dureeMois: 0,
        quotaHeures: 0,
        quotaAteliers: 0,
        langues: [],
      },
    });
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
    expect(await screen.findByRole("heading", { name: "Luxe" })).toBeInTheDocument();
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
