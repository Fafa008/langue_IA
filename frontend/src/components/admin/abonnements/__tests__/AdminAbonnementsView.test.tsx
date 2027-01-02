import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import AdminAbonnementsView from "@/components/admin/abonnements/AdminAbonnementsView";
import { ApiError } from "@/lib/api-client";
import { adminAbonnementsService } from "@/services/admin-abonnements.service";
import { adminFormulesService } from "@/services/admin-formules.service";
import { utilisateursService } from "@/services/utilisateurs.service";
import { afficher } from "@/test/rendu-avec-query";
import type { AbonnementAdmin } from "@/types/abonnement";
import type { FormuleAdmin } from "@/types/formule";
import type { Utilisateur } from "@/types/utilisateur";

const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockParams = new URLSearchParams();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
  usePathname: () => "/espace/admin/abonnements",
  useSearchParams: () => mockParams,
}));

jest.mock("@/services/admin-abonnements.service", () => ({
  adminAbonnementsService: { lister: jest.fn(), suspendre: jest.fn(), reactiver: jest.fn() },
}));

jest.mock("@/services/admin-formules.service", () => ({
  adminFormulesService: {
    lister: jest.fn(),
    detail: jest.fn(),
    creer: jest.fn(),
    modifier: jest.fn(),
    desactiver: jest.fn(),
    reactiver: jest.fn(),
  },
}));

jest.mock("@/services/utilisateurs.service", () => ({
  utilisateursService: { lister: jest.fn(), modifier: jest.fn() },
}));

const abonnementsService = adminAbonnementsService as jest.Mocked<typeof adminAbonnementsService>;
const formulesService = adminFormulesService as jest.Mocked<typeof adminFormulesService>;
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

const FORMULE: FormuleAdmin = {
  idFormule: 2,
  libelle: "Premium",
  prixMensuel: 180000,
  dureeMois: 3,
  quotaHeures: 30,
  quotaAteliers: 8,
  langues: [
    { code: "fr", libelle: "Français" },
    { code: "en", libelle: "Anglais" },
  ],
  estActif: true,
};

const ABONNEMENT: AbonnementAdmin = {
  idAbonnement: 12,
  idApprenant: 7,
  idFormule: 2,
  dateDebut: "2026-12-01",
  dateFin: "2027-03-01",
  statut: "ACTIF",
  quotaHeures: 30,
  quotaAteliers: 8,
  heuresConsommees: 5.5,
  formule: {
    idFormule: 2,
    libelle: "Premium",
    prixMensuel: 180000,
    dureeMois: 3,
    quotaHeures: 30,
    quotaAteliers: 8,
    langues: ["fr", "en"],
  },
};

const SUSPENDU: AbonnementAdmin = { ...ABONNEMENT, idAbonnement: 11, statut: "SUSPENDU", heuresConsommees: 12 };

beforeEach(() => {
  jest.clearAllMocks();
  abonnementsService.lister.mockResolvedValue({ items: [ABONNEMENT, SUSPENDU], total: 2, page: 1, taille: 10 });
  abonnementsService.suspendre.mockResolvedValue({ ...ABONNEMENT, statut: "SUSPENDU" });
  abonnementsService.reactiver.mockResolvedValue({ ...SUSPENDU, statut: "ACTIF" });
  formulesService.lister.mockResolvedValue({ items: [FORMULE], total: 1, page: 1, taille: 10 });
  formulesService.desactiver.mockResolvedValue({ ...FORMULE, estActif: false });
  formulesService.reactiver.mockResolvedValue(FORMULE);
  utilisateurs.lister.mockResolvedValue({ items: [APPRENANT], total: 1, page: 1, taille: 50 });
});

async function ligneAbonnement(idAbonnement = 12): Promise<HTMLElement> {
  const actions = await screen.findByRole("group", { name: `Actions pour l'abonnement ${idAbonnement}` });
  return actions.closest("tr")!;
}

describe("Abonnements et formules (administrateur, US179/US180)", () => {
  it("affiche les abonnements avec apprenant, formule, période, quotas et statut effectif", async () => {
    afficher(<AdminAbonnementsView />);

    const ligne = await ligneAbonnement();
    const contenu = within(ligne);
    expect(contenu.getByText("Premium")).toBeInTheDocument();
    expect(contenu.getByText(/Du 01\/12\/2026 au 01\/03\/2027/)).toBeInTheDocument();
    expect(contenu.getByText(/5,5 h/)).toBeInTheDocument();
    expect(contenu.getByText(/Restant : 24,5 h/)).toBeInTheDocument();
    expect(contenu.getByText("Actif")).toBeInTheDocument();
    expect(abonnementsService.lister).toHaveBeenCalledWith({
      statut: null,
      idApprenant: null,
      idFormule: null,
      dateDebut: null,
      dateFin: null,
      page: 1,
      taille: 10,
    });
  });

  it("affiche les formules avec tarif, durée, quotas, langues et actions", async () => {
    afficher(<AdminAbonnementsView />);

    const titre = await screen.findByRole("heading", { name: "Premium" });
    const carte = within(titre.closest("article")!);
    expect(carte.getByText(/180.?000 Ar/)).toBeInTheDocument();
    expect(carte.getByText(/3 mois/)).toBeInTheDocument();
    expect(carte.getByText(/30 h IA/)).toBeInTheDocument();
    expect(carte.getByText(/8 ateliers/)).toBeInTheDocument();
    expect(carte.getByText("Français")).toBeInTheDocument();
    expect(carte.getByText("Anglais")).toBeInTheDocument();
    expect(carte.getByText("Active")).toBeInTheDocument();
    expect(carte.getByRole("link", { name: "Modifier la formule Premium" })).toHaveAttribute(
      "href",
      "/espace/admin/abonnements/formules/2",
    );
    expect(carte.getByRole("button", { name: "Désactiver la formule Premium" })).toBeInTheDocument();
  });

  it("suspend un abonnement après confirmation et affiche une confirmation", async () => {
    afficher(<AdminAbonnementsView />);

    const ligne = await ligneAbonnement();
    fireEvent.click(within(ligne).getByRole("button", { name: /Suspendre/ }));
    const dialogue = within(await screen.findByRole("dialog", { name: "Suspendre l'abonnement ?" }));
    fireEvent.click(dialogue.getByRole("button", { name: "Suspendre l'abonnement" }));

    await waitFor(() => expect(abonnementsService.suspendre).toHaveBeenCalledWith(12));
    expect(await screen.findByText(/L'abonnement de Rova RAKOTO a été suspendu/)).toBeInTheDocument();
  });

  it("affiche le refus serveur d'une suspension sans fermer la confirmation", async () => {
    abonnementsService.suspendre.mockRejectedValueOnce(
      new ApiError(409, "Période terminée", "Période terminée", false, "PERIODE_ABONNEMENT_TERMINEE"),
    );
    afficher(<AdminAbonnementsView />);

    const ligne = await ligneAbonnement();
    fireEvent.click(within(ligne).getByRole("button", { name: /Suspendre/ }));
    const dialogue = within(await screen.findByRole("dialog", { name: "Suspendre l'abonnement ?" }));
    fireEvent.click(dialogue.getByRole("button", { name: "Suspendre l'abonnement" }));

    expect(await dialogue.findByRole("alert")).toHaveTextContent(/période de cet abonnement est terminée/);
    expect(screen.getByRole("dialog", { name: "Suspendre l'abonnement ?" })).toBeInTheDocument();
  });

  it("réactive un abonnement suspendu après confirmation", async () => {
    afficher(<AdminAbonnementsView />);

    const ligne = await ligneAbonnement(11);
    fireEvent.click(within(ligne).getByRole("button", { name: /Réactiver/ }));
    const dialogue = within(await screen.findByRole("dialog", { name: "Réactiver l'abonnement ?" }));
    fireEvent.click(dialogue.getByRole("button", { name: "Réactiver l'abonnement" }));

    await waitFor(() => expect(abonnementsService.reactiver).toHaveBeenCalledWith(11));
    expect(await screen.findByText(/a été réactivé/)).toBeInTheDocument();
  });

  it("désactive une formule après confirmation", async () => {
    afficher(<AdminAbonnementsView />);

    fireEvent.click(await screen.findByRole("button", { name: "Désactiver la formule Premium" }));
    const dialogue = within(await screen.findByRole("dialog", { name: "Désactiver la formule ?" }));
    fireEvent.click(dialogue.getByRole("button", { name: "Désactiver la formule" }));

    await waitFor(() => expect(formulesService.desactiver).toHaveBeenCalledWith(2));
    expect(await screen.findByText(/La formule « Premium » a été désactivée/)).toBeInTheDocument();
  });

  it("réactive une formule inactive après confirmation", async () => {
    formulesService.lister.mockResolvedValue({
      items: [{ ...FORMULE, estActif: false }],
      total: 1,
      page: 1,
      taille: 10,
    });
    afficher(<AdminAbonnementsView />);

    fireEvent.click(await screen.findByRole("button", { name: "Réactiver la formule Premium" }));
    const dialogue = within(await screen.findByRole("dialog", { name: "Réactiver la formule ?" }));
    fireEvent.click(dialogue.getByRole("button", { name: "Réactiver la formule" }));

    await waitFor(() => expect(formulesService.reactiver).toHaveBeenCalledWith(2));
    expect(await screen.findByText(/La formule « Premium » a été réactivée/)).toBeInTheDocument();
  });

  it("affiche le refus serveur d'une désactivation de formule sans fermer la confirmation", async () => {
    formulesService.desactiver.mockRejectedValueOnce(
      new ApiError(409, "Formule utilisée", "Formule utilisée", false, "FORMULE_UTILISEE"),
    );
    afficher(<AdminAbonnementsView />);

    fireEvent.click(await screen.findByRole("button", { name: "Désactiver la formule Premium" }));
    const dialogue = within(await screen.findByRole("dialog", { name: "Désactiver la formule ?" }));
    fireEvent.click(dialogue.getByRole("button", { name: "Désactiver la formule" }));

    expect(await dialogue.findByRole("alert")).toHaveTextContent(/utilisée par un abonnement ou une facture/);
    expect(screen.getByRole("dialog", { name: "Désactiver la formule ?" })).toBeInTheDocument();
  });

  it("présente la recherche d'apprenant au-dessus des seuls filtres statut, formule et période", async () => {
    afficher(<AdminAbonnementsView />);
    await ligneAbonnement();

    const recherche = screen.getByLabelText("Rechercher un apprenant");
    const statut = screen.getByLabelText("Filtrer par statut d'abonnement");
    const formule = screen.getByLabelText("Filtrer par formule");
    const debut = screen.getByLabelText("Date de début de la période");
    const fin = screen.getByLabelText("Date de fin de la période");

    // La recherche apprenant est placée avant les filtres de la rangée
    expect(recherche.compareDocumentPosition(statut) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // L'ancien select d'apprenant et l'ancien champ de recherche accélérée ont disparu
    expect(screen.queryByLabelText("Filtrer par apprenant")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Rechercher un apprenant dans la liste")).not.toBeInTheDocument();
    // Les filtres conservés sont bien ceux demandés
    const filtres = within(screen.getByRole("search", { name: "Filtrer les abonnements" }));
    expect(filtres.getByLabelText("Filtrer par statut d'abonnement")).toBe(statut);
    expect(filtres.getByLabelText("Filtrer par formule")).toBe(formule);
    expect(filtres.getByLabelText("Date de début de la période")).toBe(debut);
    expect(filtres.getByLabelText("Date de fin de la période")).toBe(fin);
    expect(filtres.queryByRole("combobox", { name: /apprenant/i })).not.toBeInTheDocument();
  });

  it("filtre par apprenant en le choisissant dans la recherche au-dessus des filtres", async () => {
    afficher(<AdminAbonnementsView />);
    await ligneAbonnement();

    fireEvent.change(screen.getByLabelText("Rechercher un apprenant"), { target: { value: "rova" } });
    const liste = await screen.findByRole("list", { name: "Apprenants correspondants" });
    fireEvent.click(within(liste).getByRole("button", { name: /Rova RAKOTO/ }));

    expect(mockReplace).toHaveBeenCalledWith("/espace/admin/abonnements?id_apprenant=7", { scroll: false });
  });

  it("applique le filtre de statut dans l'URL et revient à la première page", async () => {
    afficher(<AdminAbonnementsView />);
    await ligneAbonnement();

    fireEvent.change(screen.getByLabelText("Filtrer par statut d'abonnement"), { target: { value: "SUSPENDU" } });

    expect(mockReplace).toHaveBeenCalledWith("/espace/admin/abonnements?statut=SUSPENDU", { scroll: false });
  });

  it("affiche un état vide quand aucun abonnement ne correspond", async () => {
    abonnementsService.lister.mockResolvedValue({ items: [], total: 0, page: 1, taille: 10 });
    afficher(<AdminAbonnementsView />);

    expect(await screen.findByText("Aucun abonnement ne correspond à ces filtres.")).toBeInTheDocument();
    expect(formulesService.lister).toHaveBeenCalled();
  });
});
