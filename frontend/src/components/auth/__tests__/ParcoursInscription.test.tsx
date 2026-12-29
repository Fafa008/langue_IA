import { fireEvent, screen, waitFor } from "@testing-library/react";
import ParcoursInscription from "@/components/auth/ParcoursInscription";
import { ApiError } from "@/lib/api-client";
import { abonnementService } from "@/services/abonnement.service";
import { authService } from "@/services/auth.service";
import { facturationService } from "@/services/facturation.service";
import { formuleService } from "@/services/formule.service";
import { useAuthStore } from "@/store/auth.store";
import { afficher as afficherAvecClient } from "@/test/rendu-avec-query";
import type { Abonnement } from "@/types/abonnement";
import type { ResultatPaiementSimule } from "@/types/facturation";
import type { Apprenant } from "@/types/utilisateur";
import type { Formule } from "@/types/formule";

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/services/formule.service", () => ({
  formuleService: { list: jest.fn() },
}));
jest.mock("@/services/auth.service", () => ({
  authService: { register: jest.fn(), login: jest.fn() },
}));
jest.mock("@/services/abonnement.service", () => ({
  abonnementService: { monAbonnement: jest.fn() },
}));
jest.mock("@/services/facturation.service", () => ({
  facturationService: { listerModesPaiement: jest.fn(), payerSimule: jest.fn() },
}));

const formulesService = jest.mocked(formuleService);
const auth = jest.mocked(authService);
const abonnementSvc = jest.mocked(abonnementService);
const facturation = jest.mocked(facturationService);

const APPRENANT: Apprenant = {
  idUser: 12,
  nom: "RAKOTO",
  prenom: "Rova",
  email: "rova@exemple.com",
  telephone: null,
  role: "APPRENANT",
  statut: "ACTIF",
  dateInscription: "2026-12-29T10:00:00Z",
  photoUrl: null,
  dateNaissance: "2000-05-12",
  pays: null,
  ville: null,
  objectif: null,
};

const ABONNEMENT: Abonnement = {
  idAbonnement: 8,
  dateDebut: "2026-12-29",
  dateFin: "2027-03-29",
  statut: "EN_ATTENTE",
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

const RESULTAT_PAIEMENT: ResultatPaiementSimule = {
  facture: {
    idFacture: 15,
    idApprenant: 12,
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
  },
  paiement: {
    idPaiement: 11,
    idFacture: 15,
    idEcheance: null,
    modePaiement: { idModePaiement: 2, libelle: "MVola" },
    datePaiement: "2026-12-29T10:00:00Z",
    montant: 300000,
    reference: "SIM-2026-00015",
    statut: "VALIDE",
    estSimule: true,
  },
  abonnement: { ...ABONNEMENT, statut: "ACTIF" },
};

function remplirFormulaireValide() {
  fireEvent.change(screen.getByLabelText("Prénom"), { target: { value: "rova" } });
  fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "rakoto" } });
  fireEvent.change(screen.getByLabelText("Adresse e-mail"), { target: { value: "Rova@Exemple.com" } });
  fireEvent.change(screen.getByLabelText("Date de naissance"), { target: { value: "2000-05-12" } });
  fireEvent.click(screen.getByRole("button", { name: "Choisir les langues souhaitées" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Français" }));
  fireEvent.click(screen.getByRole("radio", { name: /Luxe/ }));
  fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: "Langue2026" } });
  fireEvent.change(screen.getByLabelText("Confirmer le mot de passe"), { target: { value: "Langue2026" } });
  fireEvent.click(screen.getByLabelText(/J'accepte les/));
}

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ utilisateur: null, accessToken: null, remember: false });
  const formules: Formule[] = [
    { idFormule: 1, libelle: "Simple", prixMensuel: 60000, dureeMois: 1, quotaHeures: 6, quotaAteliers: 1, langues: [] },
    ABONNEMENT.formule,
  ];
  formulesService.list.mockResolvedValue(formules);
  auth.register.mockResolvedValue(APPRENANT);
  auth.login.mockResolvedValue({ accessToken: "jwt-test", utilisateur: APPRENANT });
  abonnementSvc.monAbonnement.mockResolvedValue(ABONNEMENT);
  facturation.listerModesPaiement.mockResolvedValue([{ idModePaiement: 2, libelle: "MVola" }]);
  facturation.payerSimule.mockResolvedValue(RESULTAT_PAIEMENT);
});

describe("Parcours d'inscription en 3 étapes", () => {
  it("affiche la progression et valide les champs et la formule avant tout appel", async () => {
    afficherAvecClient(<ParcoursInscription />);
    await screen.findByRole("radio", { name: /Simple/ });

    const progression = screen.getByRole("list", { name: "Étapes de l'inscription" });
    expect(progression).toHaveTextContent("Inscription");
    expect(progression).toHaveTextContent("Récapitulatif");
    expect(progression).toHaveTextContent("Paiement");

    fireEvent.click(screen.getByRole("button", { name: "Créer mon compte" }));

    expect(screen.getByText("Le prénom est requis.")).toBeInTheDocument();
    expect(screen.getByText("Choisissez une formule d'abonnement.")).toBeInTheDocument();
    expect(screen.getByText("Vous devez accepter les conditions.")).toBeInTheDocument();
    expect(auth.register).not.toHaveBeenCalled();
  });

  it("crée le compte, connecte l'apprenant, affiche le récapitulatif puis paie et redirige", async () => {
    afficherAvecClient(<ParcoursInscription />);
    await screen.findByRole("radio", { name: /Luxe/ });

    remplirFormulaireValide();
    fireEvent.click(screen.getByRole("button", { name: "Créer mon compte" }));

    await waitFor(() =>
      expect(auth.register).toHaveBeenCalledWith({
        prenom: "Rova",
        nom: "RAKOTO",
        email: "rova@exemple.com",
        motDePasse: "Langue2026",
        dateNaissance: "2000-05-12",
        langues: ["fr"],
        idFormule: 2,
      }),
    );
    expect(auth.login).toHaveBeenCalledWith({ email: "rova@exemple.com", motDePasse: "Langue2026" });
    expect(useAuthStore.getState().accessToken).toBe("jwt-test");
    expect(useAuthStore.getState().utilisateur).toEqual(APPRENANT);

    expect(await screen.findByRole("heading", { name: "Récapitulatif de votre abonnement" })).toBeInTheDocument();
    expect(abonnementSvc.monAbonnement).toHaveBeenCalledWith(2);
    expect(screen.getByText("Abonnement Luxe")).toBeInTheDocument();
    expect(screen.getAllByText(/300\s000 Ar/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("12 h")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Continuer vers le paiement" }));

    const mode = await screen.findByRole("radio", { name: "MVola" });
    expect(screen.getByRole("heading", { name: "Choisissez votre mode de paiement" })).toBeInTheDocument();
    fireEvent.click(mode);
    fireEvent.click(screen.getByRole("button", { name: "Payer" }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/espace/apprenant?paiement=confirme"));
    expect(facturation.payerSimule).toHaveBeenCalledWith({
      idAbonnement: 8,
      idFormule: 2,
      cleIdempotence: expect.stringMatching(/^paiement-/),
      modePaiement: "MVola",
    });
  });

  it("permet de revenir au formulaire depuis le récapitulatif en conservant la saisie", async () => {
    afficherAvecClient(<ParcoursInscription />);
    await screen.findByRole("radio", { name: /Luxe/ });
    remplirFormulaireValide();
    fireEvent.click(screen.getByRole("button", { name: "Créer mon compte" }));
    await screen.findByRole("heading", { name: "Récapitulatif de votre abonnement" });

    fireEvent.click(screen.getByRole("button", { name: "Retour pour modifier" }));

    expect(screen.getByRole("heading", { name: "Créez votre compte" })).toBeInTheDocument();
    expect(screen.getByLabelText("Prénom")).toHaveValue("Rova");
    expect(screen.getByLabelText("Adresse e-mail")).toHaveValue("rova@exemple.com");
    expect(screen.getByRole("radio", { name: /Luxe/ })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Revenir au récapitulatif" }));
    expect(await screen.findByRole("heading", { name: "Récapitulatif de votre abonnement" })).toBeInTheDocument();
  });

  it("n'appelle l'inscription qu'une fois en cas de double clic", async () => {
    let resoudre: (v: Apprenant) => void = () => {};
    auth.register.mockReturnValue(new Promise((resolve) => (resoudre = resolve)));
    afficherAvecClient(<ParcoursInscription />);
    await screen.findByRole("radio", { name: /Luxe/ });
    remplirFormulaireValide();

    const bouton = screen.getByRole("button", { name: "Créer mon compte" });
    fireEvent.click(bouton);
    expect(bouton).toBeDisabled();
    await waitFor(() => expect(auth.register).toHaveBeenCalledTimes(1));
    fireEvent.click(bouton);
    expect(auth.register).toHaveBeenCalledTimes(1);

    resoudre(APPRENANT);
    expect(await screen.findByRole("heading", { name: "Récapitulatif de votre abonnement" })).toBeInTheDocument();
  });

  it("traduit une erreur d'inscription (e-mail déjà utilisé) sans détail technique", async () => {
    auth.register.mockRejectedValue(new ApiError(409, "Email already registered"));
    afficherAvecClient(<ParcoursInscription />);
    await screen.findByRole("radio", { name: /Luxe/ });
    remplirFormulaireValide();
    fireEvent.click(screen.getByRole("button", { name: "Créer mon compte" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Un compte existe déjà avec cette adresse e-mail.");
    expect(screen.getByRole("alert")).not.toHaveTextContent("Email already registered");
    expect(auth.login).not.toHaveBeenCalled();
  });

  it("signale l'échec de la connexion automatique sans refaire l'inscription", async () => {
    auth.login.mockRejectedValueOnce(new ApiError(503, "Service unavailable"));
    afficherAvecClient(<ParcoursInscription />);
    await screen.findByRole("radio", { name: /Luxe/ });
    remplirFormulaireValide();
    fireEvent.click(screen.getByRole("button", { name: "Créer mon compte" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Votre compte a été créé, mais la connexion automatique a échoué. Connectez-vous pour poursuivre votre paiement.",
    );
    expect(screen.getByRole("link", { name: "Se connecter" })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("alert")).not.toHaveTextContent("Service unavailable");
    expect(auth.register).toHaveBeenCalledTimes(1);
    expect(abonnementSvc.monAbonnement).not.toHaveBeenCalled();
  });

  it("propose de réessayer si l'abonnement en attente ne se charge pas", async () => {
    abonnementSvc.monAbonnement.mockRejectedValueOnce(new ApiError(500, "Erreur serveur"));
    afficherAvecClient(<ParcoursInscription />);
    await screen.findByRole("radio", { name: /Luxe/ });
    remplirFormulaireValide();
    fireEvent.click(screen.getByRole("button", { name: "Créer mon compte" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("votre abonnement n'a pas pu être chargé");
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { name: "Récapitulatif de votre abonnement" })).toBeInTheDocument();
  });
});
