import { fireEvent, screen, within } from "@testing-library/react";
import FactureDetailView from "@/components/apprenant/facturation/FactureDetailView";
import { ApiError } from "@/lib/api-client";
import { ROUTES } from "@/lib/routes";
import { abonnementService } from "@/services/abonnement.service";
import { facturationService } from "@/services/facturation.service";
import { profilService } from "@/services/profil.service";
import { afficher } from "@/test/rendu-avec-query";
import type { Abonnement } from "@/types/abonnement";
import type { FactureDetail } from "@/types/facturation";
import type { Utilisateur } from "@/types/utilisateur";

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

jest.mock("@/services/profil.service", () => ({
  profilService: {
    getProfil: jest.fn(),
    updateProfil: jest.fn(),
    uploadPhoto: jest.fn(),
    supprimerPhoto: jest.fn(),
  },
}));

const facturation = facturationService as jest.Mocked<typeof facturationService>;
const abonnements = abonnementService as jest.Mocked<typeof abonnementService>;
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

const ABONNEMENT: Abonnement = {
  idAbonnement: 1,
  dateDebut: "2026-10-01",
  dateFin: "2026-12-31",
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
  facturation.detailFacture.mockResolvedValue(DETAIL);
  abonnements.monAbonnement.mockResolvedValue(ABONNEMENT);
  profil.getProfil.mockResolvedValue(PROFIL);
});

describe("Détail d'une facture (apprenant, US178)", () => {
  it("affiche le même document A4 que l'administration, avec l'identité du centre sans NIF ni STAT", async () => {
    afficher(<FactureDetailView idFacture={2} />);

    expect(await screen.findByRole("heading", { name: "FACTURE" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Facture FAC/2026/00002" })).toBeInTheDocument();
    expect(screen.getByText("FAC/2026/00002")).toBeInTheDocument();
    expect(screen.getAllByText("Partiellement payée").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("link", { name: "Factures" })).toHaveAttribute("href", ROUTES.apprenant.factures);
    expect(screen.getByRole("link", { name: /Retour aux factures/ })).toHaveAttribute("href", ROUTES.apprenant.factures);

    // Identité du centre sans NIF ni STAT
    expect(screen.getByText("Digithèque-Centre de langues")).toBeInTheDocument();
    expect(
      screen.getByText("Lot 0051/B – Ambatotsidikaina, Andrainjato-Nord, Fianarantsoa 301"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/NIF/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/NIF\s*\/\s*STAT|STAT à renseigner/i)).not.toBeInTheDocument();

    // Bloc facturé à + détails
    expect(await screen.findByText("Rova RAKOTO")).toBeInTheDocument();
    expect(screen.getByText("Apprenant · Abonnement #1")).toBeInTheDocument();
    expect(screen.getByText("Formule Luxe")).toBeInTheDocument();
    expect(screen.getByText("Type : abonnement")).toBeInTheDocument();
    expect(screen.getByText("Date d’émission : 30/10/2026")).toBeInTheDocument();
    expect(screen.getByText("Date d’échéance : 29/11/2026")).toBeInTheDocument();
    expect(screen.getByText("Période : 01/10/2026 – 31/12/2026")).toBeInTheDocument();

    // Lignes de facture
    expect(screen.getByText("Abonnement Luxe")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();

    // Récapitulatif financier
    expect(screen.getByText("Sous-total")).toBeInTheDocument();
    expect(screen.getByText("Remise (8 %)")).toBeInTheDocument();
    expect(screen.getByText("− 5 000 Ar")).toBeInTheDocument();
    expect(screen.getByText("Montant total")).toBeInTheDocument();
    expect(screen.getByText("Montant payé")).toBeInTheDocument();
    expect(screen.getByText("Reste à payer")).toBeInTheDocument();
    expect(screen.getAllByText(/40.?000 Ar/).length).toBeGreaterThanOrEqual(1);

    // Échéancier
    const echeancier = screen.getByRole("region", { name: "Échéancier" });
    expect(within(echeancier).getByText("29/11/2026")).toBeInTheDocument();
    expect(within(echeancier).getByText(/20.?000 Ar/)).toBeInTheDocument();
    expect(within(echeancier).getByText("En retard")).toBeInTheDocument();

    // Paiements validés
    const paiements = screen.getByRole("region", { name: "Paiements validés" });
    expect(within(paiements).getByText("MVola")).toBeInTheDocument();
    expect(within(paiements).getByText("SIM-2026-00002")).toBeInTheDocument();
    expect(within(paiements).getByText(/20.?000 Ar/)).toBeInTheDocument();

    // Pied de page de la maquette
    expect(
      screen.getByText("Montants en ariary (MGA). Chaque échéance bénéficie de 3 jours calendaires de grâce."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Document de démonstration : données fictives, paiements simulés."),
    ).toBeInTheDocument();

    expect(screen.getByRole("button", { name: /Télécharger le PDF/ })).toBeInTheDocument();
    expect(facturation.detailFacture).toHaveBeenCalledWith(2);
  });

  it("sans abonnement correspondant à la facture : repli sur la ligne, aucune période inventée", async () => {
    abonnements.monAbonnement.mockResolvedValue({ ...ABONNEMENT, idAbonnement: 99 });
    afficher(<FactureDetailView idFacture={2} />);

    expect(await screen.findByRole("heading", { name: "FACTURE" })).toBeInTheDocument();
    expect(screen.getAllByText("Abonnement Luxe").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/^Période :/)).not.toBeInTheDocument();
  });

  it("n'affiche pas les sections paiements ou échéances absentes de l'API", async () => {
    facturation.detailFacture.mockResolvedValue({ ...DETAIL, paiements: undefined, echeances: undefined });
    afficher(<FactureDetailView idFacture={2} />);

    expect(await screen.findByRole("heading", { name: "FACTURE" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Paiements validés" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Échéancier" })).not.toBeInTheDocument();
    expect(screen.getByText("Document de facturation émis par Digithèque-Centre de langues.")).toBeInTheDocument();
  });

  it("paiements et échéances présents mais vides : messages dédiés", async () => {
    facturation.detailFacture.mockResolvedValue({ ...DETAIL, paiements: [], echeances: [] });
    afficher(<FactureDetailView idFacture={2} />);

    expect(await screen.findByText("Aucune échéance.")).toBeInTheDocument();
    expect(screen.getByText("Aucun paiement validé.")).toBeInTheDocument();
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

    expect(await screen.findByRole("heading", { name: "FACTURE" })).toBeInTheDocument();
    expect(imprimer).toHaveBeenCalledTimes(1);
  });

  it("facture d'un autre apprenant (404) avec ?telecharger=1 : erreur, aucun document ni impression", async () => {
    const imprimer = jest.fn();
    Object.defineProperty(window, "print", { value: imprimer, writable: true });
    facturation.detailFacture.mockRejectedValue(new ApiError(404, "Facture introuvable."));
    afficher(<FactureDetailView idFacture={99} telecharger />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Cette facture est introuvable.");
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "FACTURE" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Télécharger/ })).not.toBeInTheDocument();
    expect(imprimer).not.toHaveBeenCalled();
  });

  it("facture introuvable (404) : message clair et bouton Réessayer", async () => {
    facturation.detailFacture.mockRejectedValue(new ApiError(404, "Facture introuvable."));
    afficher(<FactureDetailView idFacture={99} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Cette facture est introuvable.");
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });

  it("affiche un chargement accessible le temps de la requête", () => {
    facturation.detailFacture.mockReturnValue(new Promise(() => {}));
    afficher(<FactureDetailView idFacture={2} />);
    expect(screen.getByLabelText("Chargement de la facture")).toBeInTheDocument();
  });
});
