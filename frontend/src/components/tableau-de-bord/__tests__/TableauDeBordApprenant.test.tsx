import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import TableauDeBordApprenant from "@/components/tableau-de-bord/TableauDeBordApprenant";
import { queryKeys } from "@/hooks/queryKeys";
import { choisirScenarioParcoursMock, parcoursPersonnaliseMock } from "@/mocks/parcours-personnalise.mock";
import { abonnementService } from "@/services/abonnement.service";
import { afficher as afficherAvecClient } from "@/test/rendu-avec-query";
import type { Abonnement } from "@/types/abonnement";
import type { Facture } from "@/types/facturation";
import TableauDeBord from "../TableauDeBord";

jest.mock("@/mocks/delay", () => ({ delay: () => Promise.resolve() }));
jest.mock("@/hooks/useSession", () => ({
  useSession: () => ({ utilisateur: { role: "APPRENANT", prenom: "Rova" } }),
}));
jest.mock("@/services/parcours-personnalise.service", () => {
  const actuel = jest.requireActual("@/services/parcours-personnalise.service");
  return { ...actuel, parcoursPersonnaliseService: actuel.mockParcoursPersonnaliseService };
});
jest.mock("@/services/abonnement.service", () => ({
  abonnementService: { monAbonnement: jest.fn() },
}));

const ABONNEMENT_ACTIF: Abonnement = {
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

const FACTURE: Facture = {
  idFacture: 15,
  idApprenant: 1,
  idAbonnement: 8,
  numeroFacture: "FAC/2026/00015",
  dateEmission: "2026-12-29",
  dateEcheance: "2026-12-29",
  montantRemise: 0,
  montantTotal: 300000,
  montantPaye: 300000,
  statut: "PAYEE",
  typeFacture: "ABONNEMENT",
  devise: "MGA",
  lignes: [],
};

const afficher = () => afficherAvecClient(<TableauDeBordApprenant prenom="Rova" />);
const afficherAccueil = () => afficherAvecClient(<TableauDeBord />);

beforeEach(() => {
  choisirScenarioParcoursMock("passif");
  jest.mocked(abonnementService.monAbonnement).mockResolvedValue(ABONNEMENT_ACTIF);
});

describe("Tableau de bord apprenant", () => {
  it("présente les accès rapides et le parcours en cours sans inventer de recommandations", async () => {
    afficher();

    expect(await screen.findByRole("heading", { name: "Bonjour, Rova !" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Accès rapide" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Tuteur IA/ })).toHaveAttribute("href", "/espace/apprenant/chat");
    expect(await screen.findByText("Français · objectif B1")).toBeInTheDocument();
    expect(screen.getByText("Leçon 23")).toBeInTheDocument();
    expect(screen.getByText("Aucune recommandation enregistrée pour le moment.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ateliers/ })).toHaveAttribute("href", "/espace/apprenant/ateliers");
  });

  it("utilise la vue apprenant depuis le tableau de bord partagé", async () => {
    afficherAccueil();

    expect(await screen.findByRole("heading", { name: "Bonjour, Rova !" })).toBeInTheDocument();
    expect(await screen.findByText("Français · objectif B1")).toBeInTheDocument();
  });

  it("affiche une recommandation déjà enregistrée sans la recalculer", async () => {
    await parcoursPersonnaliseMock.recommandations(7);
    afficher();

    expect(await screen.findByText(/Refaire un exercice sur le passé composé/)).toBeInTheDocument();
  });

  it("invite à passer le test si aucun parcours n'existe", async () => {
    choisirScenarioParcoursMock("sans-parcours");
    afficher();

    expect(await screen.findByRole("link", { name: "Passer le test" })).toHaveAttribute(
      "href",
      "/espace/apprenant/test-diagnostic",
    );
    expect(screen.getByRole("link", { name: /Commencer par le test/ })).toBeInTheDocument();
  });

  it("affiche la confirmation de paiement et l'abonnement actif au retour du parcours d'inscription", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(queryKeys.derniereFacture, FACTURE);
    render(
      <QueryClientProvider client={client}>
        <TableauDeBordApprenant prenom="Rova" paiementConfirme />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Votre paiement a été confirmé et votre abonnement est maintenant actif. Facture FAC/2026/00015.",
    );
    expect(screen.getByRole("heading", { name: "Mon abonnement" })).toBeInTheDocument();
    expect(await screen.findByText("Formule Luxe")).toBeInTheDocument();
    expect(screen.getByText("Actif")).toBeInTheDocument();
    expect(screen.getByText(/12 h de cours incluses/)).toBeInTheDocument();
  });

  it("propose de réessayer si le parcours ne peut pas être chargé", async () => {
    choisirScenarioParcoursMock("erreur-serveur");
    afficher();

    expect(await screen.findByRole("alert")).toHaveTextContent("Le chargement de votre parcours n'a pas abouti.");
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });
});
