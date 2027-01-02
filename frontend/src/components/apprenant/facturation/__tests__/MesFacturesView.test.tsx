import { fireEvent, screen, within } from "@testing-library/react";
import MesFacturesView from "@/components/apprenant/facturation/MesFacturesView";
import { ApiError } from "@/lib/api-client";
import { ROUTES } from "@/lib/routes";
import { facturationService } from "@/services/facturation.service";
import { afficher } from "@/test/rendu-avec-query";
import type { Facture, FactureDetail } from "@/types/facturation";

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

const DETAIL_PAYEE: FactureDetail = {
  ...FACTURE_PAYEE,
  paiements: [
    {
      idPaiement: 11,
      idFacture: 2,
      idEcheance: null,
      modePaiement: { idModePaiement: 2, libelle: "MVola" },
      datePaiement: "2026-12-29T10:00:00Z",
      montant: 300000,
      reference: "SIM-2026-00011",
      statut: "VALIDE",
      estSimule: true,
    },
  ],
};

const DETAIL_PARTIELLE: FactureDetail = {
  ...FACTURE_PARTIELLE,
  paiements: [
    {
      idPaiement: 12,
      idFacture: 1,
      idEcheance: null,
      modePaiement: { idModePaiement: 1, libelle: "Espèces" },
      datePaiement: "2026-11-01T10:00:00Z",
      montant: 20000,
      reference: "SIM-2026-00012",
      statut: "VALIDE",
      estSimule: true,
    },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  service.listerFactures.mockResolvedValue([FACTURE_PAYEE, FACTURE_PARTIELLE]);
  service.detailFacture.mockImplementation(async (id) => (id === 2 ? DETAIL_PAYEE : DETAIL_PARTIELLE));
});

describe("Mes factures (apprenant, US178)", () => {
  it("liste les factures avec numéro, dates, montants, statuts et actions", async () => {
    afficher(<MesFacturesView />);

    const cellulePayee = await screen.findByText("FAC/2026/00002", { selector: "td" });
    expect(screen.getByRole("heading", { name: "Mes factures et paiements" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Reste dû" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Factures" })).toHaveAttribute("href", ROUTES.apprenant.factures);

    const payee = cellulePayee.closest("tr")!;
    expect(within(payee).getByText("29/12/2026")).toBeInTheDocument();
    expect(within(payee).getByText(/300.?000 Ar/)).toBeInTheDocument();
    expect(within(payee).getByText("0 Ar")).toBeInTheDocument();
    expect(within(payee).getByText("Payée")).toBeInTheDocument();
    expect(within(payee).getByRole("link", { name: "Voir la facture FAC/2026/00002" })).toHaveAttribute(
      "href",
      ROUTES.apprenant.facture(2),
    );
    expect(within(payee).getByRole("link", { name: "Télécharger la facture FAC/2026/00002" })).toHaveAttribute(
      "href",
      `${ROUTES.apprenant.facture(2)}?telecharger=1`,
    );

    const partielle = screen.getByText("FAC/2026/00001", { selector: "td" }).closest("tr")!;
    expect(within(partielle).getByText("30/10/2026")).toBeInTheDocument();
    expect(within(partielle).getByText(/60.?000 Ar/)).toBeInTheDocument();
    expect(within(partielle).getByText(/40.?000 Ar/)).toBeInTheDocument();
    expect(within(partielle).getByText("Partiellement payée")).toBeInTheDocument();
  });

  it("filtre les factures par statut et par recherche", async () => {
    afficher(<MesFacturesView />);
    await screen.findByText("FAC/2026/00002", { selector: "td" });

    const boutons = screen.getByRole("group", { name: "Filtrer les factures" });
    fireEvent.click(within(boutons).getByRole("button", { name: "À régler" }));
    expect(within(boutons).getByRole("button", { name: "À régler" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("FAC/2026/00001", { selector: "td" })).toBeInTheDocument();
    expect(screen.queryByText("FAC/2026/00002", { selector: "td" })).not.toBeInTheDocument();

    fireEvent.click(within(boutons).getByRole("button", { name: "Payées" }));
    expect(screen.getByText("FAC/2026/00002", { selector: "td" })).toBeInTheDocument();
    expect(screen.queryByText("FAC/2026/00001", { selector: "td" })).not.toBeInTheDocument();

    fireEvent.click(within(boutons).getByRole("button", { name: "Toutes" }));
    const recherche = screen.getByRole("searchbox", { name: "Rechercher" });
    fireEvent.change(recherche, { target: { value: "00001" } });
    expect(screen.getByText("FAC/2026/00001", { selector: "td" })).toBeInTheDocument();
    expect(screen.queryByText("FAC/2026/00002", { selector: "td" })).not.toBeInTheDocument();

    fireEvent.change(recherche, { target: { value: "introuvable" } });
    expect(screen.getByText("Aucune facture ne correspond à ces filtres.")).toBeInTheDocument();
  });

  it("affiche l'historique des paiements reconstitué depuis le détail des factures", async () => {
    afficher(<MesFacturesView />);

    const historique = await screen.findByRole("region", { name: "Historique des paiements" });
    expect(await within(historique).findByText("SIM-2026-00011")).toBeInTheDocument();
    expect(within(historique).getByText("SIM-2026-00012")).toBeInTheDocument();
    expect(within(historique).getByText("MVola")).toBeInTheDocument();
    expect(within(historique).getByText("Espèces")).toBeInTheDocument();
    expect(within(historique).getByText("29/12/2026")).toBeInTheDocument();
    expect(within(historique).getByText("01/11/2026")).toBeInTheDocument();
    expect(within(historique).getAllByText(/300.?000 Ar/).length).toBeGreaterThanOrEqual(1);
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
    expect(await screen.findByText("FAC/2026/00002", { selector: "td" })).toBeInTheDocument();
  });

  it("affiche un chargement accessible le temps de la requête", () => {
    service.listerFactures.mockReturnValue(new Promise(() => {}));
    afficher(<MesFacturesView />);
    expect(screen.getByLabelText("Chargement de vos factures")).toBeInTheDocument();
  });
});
