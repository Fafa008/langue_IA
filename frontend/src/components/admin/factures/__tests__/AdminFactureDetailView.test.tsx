import { fireEvent, screen, within } from "@testing-library/react";
import AdminFactureDetailView from "@/components/admin/factures/AdminFactureDetailView";
import { ApiError } from "@/lib/api-client";
import { adminFacturesService } from "@/services/admin-factures.service";
import { utilisateursService } from "@/services/utilisateurs.service";
import { afficher } from "@/test/rendu-avec-query";
import type { FactureDetail } from "@/types/facturation";
import type { Utilisateur } from "@/types/utilisateur";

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

const DETAIL: FactureDetail = {
  idFacture: 15,
  idApprenant: 7,
  idAbonnement: 12,
  numeroFacture: "FAC/2026/00015",
  dateEmission: "2026-12-29",
  dateEcheance: "2027-01-29",
  montantRemise: 5000,
  montantTotal: 300000,
  montantPaye: 100000,
  statut: "PARTIELLEMENT_PAYEE",
  typeFacture: "ABONNEMENT",
  devise: "MGA",
  lignes: [
    { idLigne: 1, idFormule: 2, designation: "Abonnement Premium", quantite: 3, prixUnitaire: 100000, montant: 300000 },
  ],
  paiements: [
    {
      idPaiement: 11,
      idFacture: 15,
      idEcheance: null,
      modePaiement: { idModePaiement: 2, libelle: "MVola" },
      datePaiement: "2026-12-29T10:00:00Z",
      montant: 100000,
      reference: "SIM-2026-00015",
      statut: "VALIDE",
      estSimule: true,
    },
  ],
  echeances: [{ idEcheance: 4, idFacture: 15, datePrevue: "2027-01-29", montantDu: 195000, statut: "EN_ATTENTE" }],
};

beforeEach(() => {
  jest.clearAllMocks();
  facturesService.detail.mockResolvedValue(DETAIL);
  utilisateurs.lister.mockResolvedValue({ items: [APPRENANT], total: 1, page: 1, taille: 50 });
});

describe("Détail d'une facture (administrateur, US179)", () => {
  it("affiche apprenant, abonnement, lignes, récapitulatif, paiements et échéances", async () => {
    afficher(<AdminFactureDetailView idFacture={15} />);

    expect(await screen.findByRole("heading", { name: "Facture FAC/2026/00015" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Retour aux factures/ })).toHaveAttribute("href", "/espace/admin/factures");
    expect(screen.getByText(/Émise le 29\/12\/2026/)).toBeInTheDocument();
    expect(await screen.findByText("Rova RAKOTO")).toBeInTheDocument();
    expect(screen.getByText("rova@example.mg")).toBeInTheDocument();
    expect(screen.getByText("Abonnement #12")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voir les abonnements de cet apprenant" })).toHaveAttribute(
      "href",
      "/espace/admin/abonnements?id_apprenant=7",
    );

    const lignes = screen.getByRole("region", { name: "Lignes de la facture" });
    expect(within(lignes).getByText("Abonnement Premium")).toBeInTheDocument();
    expect(within(lignes).getByText(/300.?000 Ar/)).toBeInTheDocument();

    const recap = screen.getByRole("region", { name: "Récapitulatif financier" });
    expect(within(recap).getByText(/5.?000 Ar/)).toBeInTheDocument();
    expect(within(recap).getByText(/300.?000 Ar/)).toBeInTheDocument();
    expect(within(recap).getByText(/200.?000 Ar/)).toBeInTheDocument();

    const paiements = screen.getByRole("region", { name: "Paiements" });
    expect(within(paiements).getByText("MVola")).toBeInTheDocument();
    expect(within(paiements).getByText("SIM-2026-00015")).toBeInTheDocument();
    expect(within(paiements).getByText("Paiement simulé")).toBeInTheDocument();

    const echeances = screen.getByRole("region", { name: "Échéances" });
    expect(within(echeances).getByText("29/01/2027")).toBeInTheDocument();
    expect(within(echeances).getByText(/195.?000 Ar/)).toBeInTheDocument();

    expect(screen.getByText("Digithèque-Centre de langues")).toBeInTheDocument();
    expect(
      screen.getByText("Lot 0051/B – Ambatotsidikaina, Andrainjato-Nord, Fianarantsoa 301"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/NIF/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/NIF\s*\/\s*STAT|STAT à renseigner/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Télécharger/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Imprimer/ })).not.toBeInTheDocument();
    expect(facturesService.detail).toHaveBeenCalledWith(15);
  });

  it("n'affiche pas les sections paiements ou échéances absentes de l'API", async () => {
    facturesService.detail.mockResolvedValue({ ...DETAIL, paiements: undefined, echeances: undefined });
    afficher(<AdminFactureDetailView idFacture={15} />);

    expect(await screen.findByRole("heading", { name: "Facture FAC/2026/00015" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Paiements" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Échéances" })).not.toBeInTheDocument();
  });

  it("télécharge le document via la boîte d'impression native (Enregistrer en PDF)", async () => {
    const imprimer = jest.fn();
    Object.defineProperty(window, "print", { value: imprimer, writable: true });
    afficher(<AdminFactureDetailView idFacture={15} />);

    fireEvent.click(await screen.findByRole("button", { name: /Télécharger/ }));
    expect(imprimer).toHaveBeenCalledTimes(1);
  });

  it("facture introuvable : message clair et bouton Réessayer", async () => {
    facturesService.detail.mockRejectedValue(new ApiError(404, "Facture introuvable."));
    afficher(<AdminFactureDetailView idFacture={99} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Cette facture est introuvable.");
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });
});
