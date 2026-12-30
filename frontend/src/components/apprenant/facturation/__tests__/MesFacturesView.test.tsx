import { fireEvent, screen, within } from "@testing-library/react";
import MesFacturesView from "@/components/apprenant/facturation/MesFacturesView";
import { ApiError } from "@/lib/api-client";
import { ROUTES } from "@/lib/routes";
import { facturationService } from "@/services/facturation.service";
import { afficher } from "@/test/rendu-avec-query";
import type { Facture } from "@/types/facturation";

jest.mock("@/services/facturation.service", () => ({
  facturationService: {
    listerFactures: jest.fn(),
    detailFacture: jest.fn(),
    listerModesPaiement: jest.fn(),
    payerSimule: jest.fn(),
  },
}));

const service = facturationService as jest.Mocked<typeof facturationService>;

const FACTURE_PAYEE: Facture = {
  idFacture: 2,
  idApprenant: 1,
  idAbonnement: 1,
  numeroFacture: "FAC/2026/00002",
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

const FACTURE_PARTIELLE: Facture = {
  ...FACTURE_PAYEE,
  idFacture: 1,
  numeroFacture: "FAC/2026/00001",
  dateEmission: "2026-10-30",
  dateEcheance: "2026-11-29",
  montantTotal: 60000,
  montantPaye: 20000,
  statut: "PARTIELLEMENT_PAYEE",
};

beforeEach(() => {
  jest.clearAllMocks();
  service.listerFactures.mockResolvedValue([FACTURE_PAYEE, FACTURE_PARTIELLE]);
});

describe("Mes factures (apprenant, US178)", () => {
  it("liste les factures avec numéro, dates, montants et statuts du contrat", async () => {
    afficher(<MesFacturesView />);

    expect(await screen.findByText("FAC/2026/00002")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Mes factures" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Reste à payer" })).toBeInTheDocument();

    const payee = screen.getByText("FAC/2026/00002").closest("tr")!;
    expect(within(payee).getAllByText("29/12/2026")).toHaveLength(2);
    expect(within(payee).getAllByText(/300.?000 Ar/)).toHaveLength(2);
    expect(within(payee).getByText("0 Ar")).toBeInTheDocument();
    expect(within(payee).getByText("Payée")).toBeInTheDocument();

    const partielle = screen.getByText("FAC/2026/00001").closest("tr")!;
    expect(within(partielle).getByText("30/10/2026")).toBeInTheDocument();
    expect(within(partielle).getByText("29/11/2026")).toBeInTheDocument();
    expect(within(partielle).getByText(/60.?000 Ar/)).toBeInTheDocument();
    expect(within(partielle).getByText(/20.?000 Ar/)).toBeInTheDocument();
    expect(within(partielle).getByText(/40.?000 Ar/)).toBeInTheDocument();
    expect(within(partielle).getByText("Partiellement payée")).toBeInTheDocument();
    expect(within(partielle).getByRole("link", { name: "Voir la facture FAC/2026/00001" })).toHaveAttribute(
      "href",
      ROUTES.apprenant.facture(1),
    );
  });

  it("état vide : aucune facture et lien vers l'abonnement", async () => {
    service.listerFactures.mockResolvedValue([]);
    afficher(<MesFacturesView />);

    expect(await screen.findByRole("heading", { name: "Aucune facture" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voir mon abonnement" })).toHaveAttribute("href", ROUTES.apprenant.abonnement);
  });

  it("erreur : message traduit et bouton Réessayer relance la lecture", async () => {
    service.listerFactures
      .mockRejectedValueOnce(new ApiError(404, "Route absente.", "Route absente."))
      .mockResolvedValueOnce([FACTURE_PAYEE]);
    afficher(<MesFacturesView />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Route absente.");
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText("FAC/2026/00002")).toBeInTheDocument();
  });

  it("affiche un chargement accessible le temps de la requête", () => {
    service.listerFactures.mockReturnValue(new Promise(() => {}));
    afficher(<MesFacturesView />);
    expect(screen.getByLabelText("Chargement de vos factures")).toBeInTheDocument();
  });
});
