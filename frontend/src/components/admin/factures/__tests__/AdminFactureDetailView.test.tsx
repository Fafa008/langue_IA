import { fireEvent, screen, within } from "@testing-library/react";
import AdminFactureDetailView from "@/components/admin/factures/AdminFactureDetailView";
import { ApiError } from "@/lib/api-client";
import { adminAbonnementsService } from "@/services/admin-abonnements.service";
import { adminFacturesService } from "@/services/admin-factures.service";
import { utilisateursService } from "@/services/utilisateurs.service";
import { afficher } from "@/test/rendu-avec-query";
import type { AbonnementAdmin } from "@/types/abonnement";
import type { FactureDetail } from "@/types/facturation";
import type { Utilisateur } from "@/types/utilisateur";

jest.mock("@/services/admin-abonnements.service", () => ({
  adminAbonnementsService: { lister: jest.fn(), suspendre: jest.fn(), reactiver: jest.fn() },
}));

jest.mock("@/services/admin-factures.service", () => ({
  adminFacturesService: { lister: jest.fn(), detail: jest.fn() },
}));

jest.mock("@/services/utilisateurs.service", () => ({
  utilisateursService: { lister: jest.fn(), modifier: jest.fn() },
}));

const abonnementsService = adminAbonnementsService as jest.Mocked<typeof adminAbonnementsService>;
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

const ABONNEMENT: AbonnementAdmin = {
  idAbonnement: 12,
  idApprenant: 7,
  idFormule: 2,
  dateDebut: "2026-11-01",
  dateFin: "2027-01-31",
  statut: "ACTIF",
  quotaHeures: 30,
  quotaAteliers: 8,
  heuresConsommees: 5,
  formule: {
    idFormule: 2,
    libelle: "Premium",
    prixMensuel: 180000,
    dureeMois: 3,
    quotaHeures: 30,
    quotaAteliers: 8,
    langues: [],
  },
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
    {
      idPaiement: 12,
      idFacture: 15,
      idEcheance: null,
      modePaiement: { idModePaiement: 2, libelle: "MVola" },
      datePaiement: "2026-12-30T10:00:00Z",
      montant: 50000,
      reference: "ECHEC-00015",
      statut: "ECHOUE",
      estSimule: false,
    },
  ],
  echeances: [{ idEcheance: 4, idFacture: 15, datePrevue: "2027-01-29", montantDu: 195000, statut: "EN_ATTENTE" }],
};

beforeEach(() => {
  jest.clearAllMocks();
  facturesService.detail.mockResolvedValue(DETAIL);
  abonnementsService.lister.mockResolvedValue({ items: [ABONNEMENT], total: 1, page: 1, taille: 50 });
  utilisateurs.lister.mockResolvedValue({ items: [APPRENANT], total: 1, page: 1, taille: 50 });
});

describe("Détail d'une facture (administrateur, US179/US180)", () => {
  it("affiche le document A4 conforme à la maquette PDF", async () => {
    afficher(<AdminFactureDetailView idFacture={15} />);

    expect(await screen.findByRole("heading", { name: "FACTURE" })).toBeInTheDocument();
    expect(screen.getByText("FAC/2026/00015")).toBeInTheDocument();
    expect(screen.getByText("Partiellement payée")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Retour aux factures/ })).toHaveAttribute(
      "href",
      "/espace/admin/factures",
    );

    // Identité du centre sans NIF ni STAT
    expect(screen.getByText("Digithèque-Centre de langues")).toBeInTheDocument();
    expect(
      screen.getByText("Lot 0051/B – Ambatotsidikaina, Andrainjato-Nord, Fianarantsoa 301"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/NIF/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/NIF\s*\/\s*STAT|STAT à renseigner/i)).not.toBeInTheDocument();

    // Bloc facturé à + détails
    expect(await screen.findByText("Rova RAKOTO")).toBeInTheDocument();
    expect(screen.getByText("Apprenant · Abonnement #12")).toBeInTheDocument();
    expect(await screen.findByText("Formule Premium")).toBeInTheDocument();
    expect(screen.getByText("Type : abonnement")).toBeInTheDocument();
    expect(screen.getByText("Date d’émission : 29/12/2026")).toBeInTheDocument();
    expect(screen.getByText("Date d’échéance : 29/01/2027")).toBeInTheDocument();
    expect(await screen.findByText("Période : 01/11/2026 – 31/01/2027")).toBeInTheDocument();

    // Lignes de facture
    expect(screen.getByText("Abonnement Premium")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getAllByText(/100.?000 Ar/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/300.?000 Ar/).length).toBeGreaterThanOrEqual(1);

    // Récapitulatif financier
    expect(screen.getByText("Sous-total")).toBeInTheDocument();
    expect(screen.getByText("Remise (2 %)")).toBeInTheDocument();
    expect(screen.getByText("− 5 000 Ar")).toBeInTheDocument();
    expect(screen.getByText("Montant total")).toBeInTheDocument();
    expect(screen.getByText("Montant payé")).toBeInTheDocument();
    expect(screen.getByText("Reste à payer")).toBeInTheDocument();
    expect(screen.getAllByText(/200.?000 Ar/).length).toBeGreaterThanOrEqual(1);

    // Échéancier
    const echeancier = screen.getByRole("region", { name: "Échéancier" });
    expect(within(echeancier).getByText("29/01/2027")).toBeInTheDocument();
    expect(within(echeancier).getByText(/195.?000 Ar/)).toBeInTheDocument();
    expect(within(echeancier).getByText("À régler")).toBeInTheDocument();

    // Paiements validés uniquement
    const paiements = screen.getByRole("region", { name: "Paiements validés" });
    expect(within(paiements).getByText("MVola")).toBeInTheDocument();
    expect(within(paiements).getByText("SIM-2026-00015")).toBeInTheDocument();
    expect(within(paiements).queryByText("ECHEC-00015")).not.toBeInTheDocument();

    // Pied de page de la maquette
    expect(
      screen.getByText("Montants en ariary (MGA). Chaque échéance bénéficie de 3 jours calendaires de grâce."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Document de démonstration : données fictives, paiements simulés."),
    ).toBeInTheDocument();

    expect(screen.getByRole("button", { name: /Télécharger/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Imprimer/ })).not.toBeInTheDocument();
    expect(facturesService.detail).toHaveBeenCalledWith(15);
  });

  it("n'affiche pas les sections paiements ou échéances absentes de l'API", async () => {
    facturesService.detail.mockResolvedValue({ ...DETAIL, paiements: undefined, echeances: undefined });
    afficher(<AdminFactureDetailView idFacture={15} />);

    expect(await screen.findByRole("heading", { name: "FACTURE" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Paiements validés" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Échéancier" })).not.toBeInTheDocument();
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
