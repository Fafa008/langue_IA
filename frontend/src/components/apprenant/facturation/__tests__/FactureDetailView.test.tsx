import { fireEvent, screen, within } from "@testing-library/react";
import FactureDetailView from "@/components/apprenant/facturation/FactureDetailView";
import { ApiError } from "@/lib/api-client";
import { MENTION_PAIEMENT_SIMULE } from "@/lib/facturation";
import { ROUTES } from "@/lib/routes";
import { facturationService } from "@/services/facturation.service";
import { afficher } from "@/test/rendu-avec-query";
import type { FactureDetail } from "@/types/facturation";

jest.mock("@/services/facturation.service", () => ({
  facturationService: {
    listerFactures: jest.fn(),
    detailFacture: jest.fn(),
    listerModesPaiement: jest.fn(),
    payerSimule: jest.fn(),
  },
}));

const service = facturationService as jest.Mocked<typeof facturationService>;

const DETAIL: FactureDetail = {
  idFacture: 2,
  idApprenant: 1,
  idAbonnement: 1,
  numeroFacture: "FAC/2026/00002",
  dateEmission: "2026-10-30",
  dateEcheance: "2026-11-29",
  montantRemise: 5000,
  montantTotal: 60000,
  montantPaye: 20000,
  statut: "PARTIELLEMENT_PAYEE",
  typeFacture: "ABONNEMENT",
  devise: "MGA",
  lignes: [
    { idLigne: 1, idFormule: 2, designation: "Abonnement Luxe", quantite: 3, prixUnitaire: 20000, montant: 60000 },
  ],
  paiements: [
    {
      idPaiement: 4,
      idFacture: 2,
      idEcheance: 3,
      modePaiement: { idModePaiement: 2, libelle: "MVola" },
      datePaiement: "2026-12-29T10:00:00Z",
      montant: 20000,
      reference: "SIM-2026-00002",
      statut: "VALIDE",
      estSimule: true,
    },
  ],
  echeances: [
    { idEcheance: 3, idFacture: 2, datePrevue: "2026-11-29", montantDu: 20000, statut: "EN_RETARD" },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  service.detailFacture.mockResolvedValue(DETAIL);
});

describe("Détail d'une facture (apprenant, US178)", () => {
  it("affiche lignes, récapitulatif, paiements, échéances et la mention obligatoire", async () => {
    afficher(<FactureDetailView idFacture={2} />);

    expect(await screen.findByRole("heading", { name: "Facture FAC/2026/00002" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Retour à mes factures/ })).toHaveAttribute("href", ROUTES.apprenant.factures);
    expect(screen.getByText("Partiellement payée")).toBeInTheDocument();
    expect(screen.getByText("Type : ABONNEMENT")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(MENTION_PAIEMENT_SIMULE);

    const lignes = screen.getByRole("region", { name: "Lignes de la facture" });
    expect(within(lignes).getByText("Abonnement Luxe")).toBeInTheDocument();
    expect(within(lignes).getByText(/60.?000 Ar/)).toBeInTheDocument();

    const recap = screen.getByRole("region", { name: "Récapitulatif financier" });
    expect(within(recap).getByText("Remise")).toBeInTheDocument();
    expect(within(recap).getByText(/5.?000 Ar/)).toBeInTheDocument();
    expect(within(recap).getByText("Montant payé")).toBeInTheDocument();
    expect(within(recap).getByText(/20.?000 Ar/)).toBeInTheDocument();
    expect(within(recap).getByText("Reste à payer")).toBeInTheDocument();
    expect(within(recap).getByText(/40.?000 Ar/)).toBeInTheDocument();
    expect(within(recap).getByText("Devise : MGA")).toBeInTheDocument();

    const paiements = screen.getByRole("region", { name: "Paiements" });
    expect(within(paiements).getByText("MVola")).toBeInTheDocument();
    expect(within(paiements).getByText("SIM-2026-00002")).toBeInTheDocument();
    expect(within(paiements).getByText("Paiement simulé")).toBeInTheDocument();
    expect(within(paiements).getByText("Validé")).toBeInTheDocument();
    expect(within(paiements).getByText(/20.?000 Ar/)).toBeInTheDocument();

    const echeances = screen.getByRole("region", { name: "Échéances" });
    expect(within(echeances).getByText("29/11/2026")).toBeInTheDocument();
    expect(within(echeances).getByText("En retard")).toBeInTheDocument();
    expect(within(echeances).getByText(/20.?000 Ar/)).toBeInTheDocument();
    expect(service.detailFacture).toHaveBeenCalledWith(2);
  });

  it("n'affiche pas les sections absentes du contrat (paiements ou échéances optionnels)", async () => {
    service.detailFacture.mockResolvedValue({ ...DETAIL, paiements: undefined, echeances: undefined });
    afficher(<FactureDetailView idFacture={2} />);

    expect(await screen.findByRole("heading", { name: "Facture FAC/2026/00002" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Paiements" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Échéances" })).not.toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(MENTION_PAIEMENT_SIMULE);
  });

  it("paiements présents mais vides : message dédié", async () => {
    service.detailFacture.mockResolvedValue({ ...DETAIL, paiements: [], echeances: [] });
    afficher(<FactureDetailView idFacture={2} />);

    expect(await screen.findByText("Aucun paiement enregistré.")).toBeInTheDocument();
    expect(screen.getByText("Aucune échéance.")).toBeInTheDocument();
  });

  it("bouton Imprimer : appelle l'impression native du navigateur", async () => {
    const imprimer = jest.fn();
    Object.defineProperty(window, "print", { value: imprimer, writable: true });
    afficher(<FactureDetailView idFacture={2} />);

    fireEvent.click(await screen.findByRole("button", { name: /Imprimer/ }));
    expect(imprimer).toHaveBeenCalledTimes(1);
  });

  it("facture introuvable (404) : message clair et bouton Réessayer", async () => {
    service.detailFacture.mockRejectedValue(new ApiError(404, "Facture introuvable."));
    afficher(<FactureDetailView idFacture={99} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Cette facture est introuvable.");
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Imprimer/ })).not.toBeInTheDocument();
  });

  it("affiche un chargement accessible le temps de la requête", () => {
    service.detailFacture.mockReturnValue(new Promise(() => {}));
    afficher(<FactureDetailView idFacture={2} />);
    expect(screen.getByLabelText("Chargement de la facture")).toBeInTheDocument();
  });
});
