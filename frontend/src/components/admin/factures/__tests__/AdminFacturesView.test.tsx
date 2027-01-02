import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import AdminFacturesView from "@/components/admin/factures/AdminFacturesView";
import { adminFacturesService } from "@/services/admin-factures.service";
import { utilisateursService } from "@/services/utilisateurs.service";
import { afficher } from "@/test/rendu-avec-query";
import type { FactureAdmin } from "@/types/facturation";
import type { Utilisateur } from "@/types/utilisateur";

const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockParams = new URLSearchParams();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
  usePathname: () => "/espace/admin/factures",
  useSearchParams: () => mockParams,
}));

jest.mock("@/services/admin-factures.service", () => ({
  adminFacturesService: { lister: jest.fn(), detail: jest.fn() },
}));

jest.mock("@/services/utilisateurs.service", () => ({
  utilisateursService: { lister: jest.fn(), modifier: jest.fn() },
}));

const facturesService = adminFacturesService as jest.Mocked<typeof adminFacturesService>;
const utilisateurs = utilisateursService as jest.Mocked<typeof utilisateursService>;

const APPRENANT: Utilisateur = {
  idUser: 7,
  nom: "RAKOTO",
  prenom: "Rova",
  email: "rova@example.mg",
  telephone: null,
  role: "APPRENANT",
  statut: "ACTIF",
  dateInscription: "2026-01-01",
  photoUrl: null,
};

const FACTURE: FactureAdmin = {
  idFacture: 15,
  idApprenant: 7,
  idAbonnement: 12,
  numeroFacture: "FAC/2026/00015",
  dateEmission: "2026-12-29",
  dateEcheance: "2027-01-29",
  montantRemise: 0,
  montantTotal: 300000,
  montantPaye: 100000,
  statut: "PARTIELLEMENT_PAYEE",
  typeFacture: "ABONNEMENT",
  devise: "MGA",
};

beforeEach(() => {
  jest.clearAllMocks();
  facturesService.lister.mockResolvedValue({ items: [FACTURE], total: 1, page: 1, taille: 10 });
  utilisateurs.lister.mockResolvedValue({ items: [APPRENANT], total: 1, page: 1, taille: 50 });
});

describe("Facturation et paiements (administrateur, US179)", () => {
  it("affiche les factures avec numéro, apprenant, émission, montants, statut et accès au détail", async () => {
    afficher(<AdminFacturesView />);

    const ligne = (await screen.findByText("FAC/2026/00015")).closest("tr")!;
    const contenu = within(ligne);
    expect(contenu.getByText("Rova RAKOTO")).toBeInTheDocument();
    expect(contenu.getByText("rova@example.mg")).toBeInTheDocument();
    expect(contenu.getByText("29/12/2026")).toBeInTheDocument();
    expect(contenu.getByText(/300.?000 Ar/)).toBeInTheDocument();
    expect(contenu.getByText(/200.?000 Ar/)).toBeInTheDocument();
    expect(contenu.getByText("Partiellement payée")).toBeInTheDocument();
    expect(contenu.getByRole("link", { name: "Voir le détail de la facture FAC/2026/00015" })).toHaveAttribute(
      "href",
      "/espace/admin/factures/15",
    );
    expect(facturesService.lister).toHaveBeenCalledWith({
      statut: null,
      dateDebut: null,
      dateFin: null,
      page: 1,
      taille: 10,
    });
  });

  it("applique les filtres de statut et de période dans l'URL", async () => {
    afficher(<AdminFacturesView />);
    await screen.findByText("FAC/2026/00015");

    fireEvent.change(screen.getByLabelText("Filtrer par statut de facture"), { target: { value: "PAYEE" } });
    expect(mockReplace).toHaveBeenCalledWith("/espace/admin/factures?statut=PAYEE", { scroll: false });

    fireEvent.change(screen.getByLabelText("Date de début de la période d'émission"), {
      target: { value: "2026-12-01" },
    });
    // Les filtres se cumulent et repartent de la première page
    expect(mockReplace).toHaveBeenCalledWith(
      "/espace/admin/factures?statut=PAYEE&date_debut=2026-12-01",
      { scroll: false },
    );
  });

  it("affiche un état vide quand aucune facture ne correspond", async () => {
    facturesService.lister.mockResolvedValue({ items: [], total: 0, page: 1, taille: 10 });
    afficher(<AdminFacturesView />);

    expect(await screen.findByText("Aucune facture ne correspond à ces filtres.")).toBeInTheDocument();
  });
});
