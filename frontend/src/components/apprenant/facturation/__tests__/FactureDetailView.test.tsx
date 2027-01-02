import { fireEvent, screen, within } from "@testing-library/react";
import FactureDetailView from "@/components/apprenant/facturation/FactureDetailView";
import { ApiError } from "@/lib/api-client";
import { MENTION_PAIEMENT_SIMULE } from "@/lib/facturation";
import { ROUTES } from "@/lib/routes";
import { facturationService } from "@/services/facturation.service";
import { profilService } from "@/services/profil.service";
import { afficher } from "@/test/rendu-avec-query";
import type { FactureDetail } from "@/types/facturation";
import type { Utilisateur } from "@/types/utilisateur";

jest.mock("@/services/facturation.service", () => ({
  facturationService: {
    listerFactures: jest.fn(),
    detailFacture: jest.fn(),
    listerModesPaiement: jest.fn(),
    payerSimule: jest.fn(),
  },
}));

jest.mock("@/services/profil.service", () => ({
  profilService: {
    getProfil: jest.fn(),
    updateProfil: jest.fn(),
    uploadPhoto: jest.fn(),
    supprimerPhoto: jest.fn(),
  },
}));

const service = facturationService as jest.Mocked<typeof facturationService>;
const profil = profilService as jest.Mocked<typeof profilService>;

const PROFIL: Utilisateur = {
  idUser: 1,
  nom: "RAKOTO",
  prenom: "Rova",
  email: "apprenant@digitheque.mg",
  telephone: null,
  role: "APPRENANT",
  statut: "ACTIF",
  dateInscription: "2026-12-24T12:28:07Z",
  photoUrl: null,
};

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
  profil.getProfil.mockResolvedValue(PROFIL);
});

describe("Détail d'une facture (apprenant, US178)", () => {
  it("affiche l'en-tête, les lignes, le récapitulatif, l'échéancier et la mention obligatoire", async () => {
    afficher(<FactureDetailView idFacture={2} />);

    expect(await screen.findByRole("heading", { name: "Facture FAC/2026/00002" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Retour aux factures/ })).toHaveAttribute("href", ROUTES.apprenant.factures);
    expect(screen.getByText("Partiellement payée")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(MENTION_PAIEMENT_SIMULE);
    expect(await screen.findByText("Rova RAKOTO")).toBeInTheDocument();
    expect(screen.getByText("Abonnement #1")).toBeInTheDocument();
    expect(screen.getByText("Émise le 30/10/2026")).toBeInTheDocument();
    expect(screen.getByText("Dernière échéance le 29/11/2026")).toBeInTheDocument();

    const lignes = screen.getByRole("region", { name: "Lignes de la facture" });
    expect(within(lignes).getByText("Abonnement Luxe")).toBeInTheDocument();
    expect(within(lignes).getByText("3")).toBeInTheDocument();
    expect(within(lignes).getByText(/60.?000 Ar/)).toBeInTheDocument();
    expect(within(lignes).getByText("Remise")).toBeInTheDocument();
    expect(within(lignes).getByText(/− 5.?000 Ar/)).toBeInTheDocument();

    const recap = screen.getByRole("region", { name: "Récapitulatif financier" });
    expect(within(recap).getByText(/60.?000 Ar/)).toBeInTheDocument();
    expect(within(recap).getByText(/Payé :/)).toBeInTheDocument();
    expect(within(recap).getByText(/20.?000 Ar/)).toBeInTheDocument();
    expect(within(recap).getByText(/Reste dû :/)).toBeInTheDocument();
    expect(within(recap).getByText(/40.?000 Ar/)).toBeInTheDocument();
    expect(within(recap).getByText("Devise : MGA")).toBeInTheDocument();

    const echeancier = screen.getByRole("region", { name: "Échéancier et paiements" });
    expect(within(echeancier).getByText("29/11/2026")).toBeInTheDocument();
    expect(within(echeancier).getByText("En retard")).toBeInTheDocument();
    expect(within(echeancier).getByText(/MVola SIM-2026-00002/)).toBeInTheDocument();
    expect(within(echeancier).getByText("Paiement simulé")).toBeInTheDocument();
    expect(within(echeancier).getByText(/20.?000 Ar/)).toBeInTheDocument();
    expect(service.detailFacture).toHaveBeenCalledWith(2);
  });

  it("n'affiche pas l'échéancier quand paiements et échéances sont absents du contrat", async () => {
    service.detailFacture.mockResolvedValue({ ...DETAIL, paiements: undefined, echeances: undefined });
    afficher(<FactureDetailView idFacture={2} />);

    expect(await screen.findByRole("heading", { name: "Facture FAC/2026/00002" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Échéancier et paiements" })).not.toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(MENTION_PAIEMENT_SIMULE);
  });

  it("paiements et échéances présents mais vides : messages dédiés", async () => {
    service.detailFacture.mockResolvedValue({ ...DETAIL, paiements: [], echeances: [] });
    afficher(<FactureDetailView idFacture={2} />);

    expect(await screen.findByText("Aucun paiement enregistré.")).toBeInTheDocument();
    expect(screen.getByText("Aucune échéance.")).toBeInTheDocument();
  });

  it("bouton Télécharger le PDF : appelle l'impression native du navigateur", async () => {
    const imprimer = jest.fn();
    Object.defineProperty(window, "print", { value: imprimer, writable: true });
    afficher(<FactureDetailView idFacture={2} />);

    fireEvent.click(await screen.findByRole("button", { name: /Télécharger le PDF/ }));
    expect(imprimer).toHaveBeenCalledTimes(1);
  });

  it("lien de téléchargement depuis la liste : imprime automatiquement une fois la facture chargée", async () => {
    const imprimer = jest.fn();
    Object.defineProperty(window, "print", { value: imprimer, writable: true });
    afficher(<FactureDetailView idFacture={2} telecharger />);

    expect(await screen.findByRole("heading", { name: "Facture FAC/2026/00002" })).toBeInTheDocument();
    expect(imprimer).toHaveBeenCalledTimes(1);
  });

  it("facture introuvable (404) : message clair et bouton Réessayer", async () => {
    service.detailFacture.mockRejectedValue(new ApiError(404, "Facture introuvable."));
    afficher(<FactureDetailView idFacture={99} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Cette facture est introuvable.");
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Télécharger/ })).not.toBeInTheDocument();
  });

  it("affiche un chargement accessible le temps de la requête", () => {
    service.detailFacture.mockReturnValue(new Promise(() => {}));
    afficher(<FactureDetailView idFacture={2} />);
    expect(screen.getByLabelText("Chargement de la facture")).toBeInTheDocument();
  });
});
