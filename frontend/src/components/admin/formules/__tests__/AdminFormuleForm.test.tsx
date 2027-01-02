import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import AdminFormuleForm from "@/components/admin/formules/AdminFormuleForm";
import { ApiError } from "@/lib/api-client";
import { adminFormulesService } from "@/services/admin-formules.service";
import { languesService } from "@/services/langues.service";
import { afficher } from "@/test/rendu-avec-query";
import type { FormuleAdmin } from "@/types/formule";
import type { LangueAvecNiveaux } from "@/types/langue";

const mockPush = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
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

jest.mock("@/services/langues.service", () => ({
  languesService: {
    lister: jest.fn(),
    creer: jest.fn(),
    modifier: jest.fn(),
    supprimer: jest.fn(),
  },
}));

const formules = adminFormulesService as jest.Mocked<typeof adminFormulesService>;
const langues = languesService as jest.Mocked<typeof languesService>;

const LANGUES: LangueAvecNiveaux[] = [
  { idLangue: 1, code: "fr", libelle: "Français", niveaux: [], certifications: [] },
  { idLangue: 2, code: "en", libelle: "Anglais", niveaux: [], certifications: [] },
];

const FORMULE: FormuleAdmin = {
  idFormule: 2,
  libelle: "Premium",
  prixMensuel: 180000,
  dureeMois: 3,
  quotaHeures: 30,
  quotaAteliers: 8,
  langues: [{ code: "fr", libelle: "Français" }],
  estActif: true,
};

beforeEach(() => {
  jest.clearAllMocks();
  langues.lister.mockResolvedValue({ items: LANGUES, total: 2, page: 1, taille: 50 });
  formules.detail.mockResolvedValue(FORMULE);
  formules.creer.mockResolvedValue({ ...FORMULE, idFormule: 4, libelle: "DELF Pro" });
  formules.modifier.mockResolvedValue({ ...FORMULE, libelle: "Premium Plus" });
});

async function remplirCreation() {
  fireEvent.change(await screen.findByLabelText("Libellé *"), { target: { value: "  DELF   Pro " } });
  fireEvent.change(screen.getByLabelText("Prix mensuel (Ar) *"), { target: { value: "150000" } });
  fireEvent.change(screen.getByLabelText("Durée (mois) *"), { target: { value: "3" } });
  fireEvent.change(screen.getByLabelText("Quota d'heures IA *"), { target: { value: "20" } });
  fireEvent.change(screen.getByLabelText("Quota d'ateliers *"), { target: { value: "4" } });
  await waitFor(() => expect(screen.getByRole("checkbox", { name: /Anglais/ })).toBeInTheDocument());
}

describe("formulaire de formule (administrateur, US180)", () => {
  it("crée une formule avec les langues cochées par leur code et revient à la liste", async () => {
    afficher(<AdminFormuleForm />);
    await remplirCreation();
    fireEvent.click(screen.getByRole("checkbox", { name: /Anglais/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Français/ }));
    fireEvent.click(screen.getByRole("button", { name: "Créer la formule" }));

    await waitFor(() =>
      expect(formules.creer).toHaveBeenCalledWith({
        libelle: "DELF Pro",
        prixMensuel: 150000,
        dureeMois: 3,
        quotaHeures: 20,
        quotaAteliers: 4,
        langues: ["en", "fr"],
      }),
    );
    expect(mockPush).toHaveBeenCalledWith("/espace/admin/abonnements?notification=formule-creee");
  });

  it("refuse l'envoi d'un formulaire incomplet avec les messages par champ", async () => {
    afficher(<AdminFormuleForm />);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /Anglais/ })).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Créer la formule" }));

    expect(await screen.findByText("Le libellé est requis.")).toBeInTheDocument();
    expect(screen.getByText("Le prix mensuel est requis.")).toBeInTheDocument();
    expect(screen.getByText("La durée est requise.")).toBeInTheDocument();
    expect(screen.getByText("Le quota d'heures IA est requis.")).toBeInTheDocument();
    expect(screen.getByText("Le quota d'ateliers est requis.")).toBeInTheDocument();
    expect(screen.getByText("Choisissez au moins une langue.")).toBeInTheDocument();
    expect(formules.creer).not.toHaveBeenCalled();
  });

  it("modifie une formule existante : préremplissage et PATCH des seuls champs changés", async () => {
    afficher(<AdminFormuleForm idFormule={2} />);

    expect(await screen.findByRole("heading", { name: "Modifier la formule" })).toBeInTheDocument();
    expect(await screen.findByLabelText("Libellé *")).toHaveValue("Premium");
    expect(screen.getByLabelText("Prix mensuel (Ar) *")).toHaveValue(180000);
    expect(await screen.findByRole("checkbox", { name: /Français/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Anglais/ })).not.toBeChecked();

    fireEvent.change(screen.getByLabelText("Libellé *"), { target: { value: "Premium Plus" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer les modifications" }));

    await waitFor(() => expect(formules.modifier).toHaveBeenCalledWith(2, { libelle: "Premium Plus" }));
    expect(formules.detail).toHaveBeenCalledWith(2);
    expect(mockPush).toHaveBeenCalledWith("/espace/admin/abonnements?notification=formule-modifiee");
  });

  it("affiche l'erreur LANGUE_INCONNUE et conserve les valeurs saisies", async () => {
    formules.creer.mockRejectedValueOnce(
      new ApiError(422, "Langue inconnue.", "Langue inconnue.", false, "LANGUE_INCONNUE"),
    );
    afficher(<AdminFormuleForm />);
    await remplirCreation();
    fireEvent.click(screen.getByRole("checkbox", { name: /Anglais/ }));
    fireEvent.click(screen.getByRole("button", { name: "Créer la formule" }));

    await waitFor(() => expect(formules.creer).toHaveBeenCalled());
    expect(await screen.findByRole("alert")).toHaveTextContent("Une des langues sélectionnées est inconnue.");
    const groupeLangues = within(screen.getByRole("group", { name: "Langues incluses *" }));
    expect(groupeLangues.getByText("Une des langues sélectionnées est inconnue.")).toBeInTheDocument();
    expect(screen.getByLabelText("Libellé *")).toHaveValue("  DELF   Pro ");
    expect(screen.getByLabelText("Prix mensuel (Ar) *")).toHaveValue(150000);
    expect(screen.getByRole("checkbox", { name: /Anglais/ })).toBeChecked();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("affiche l'erreur FORMULE_INACTIVE en modification sans perdre la saisie", async () => {
    formules.modifier.mockRejectedValueOnce(
      new ApiError(422, "Cette formule est désactivée.", "Cette formule est désactivée.", false, "FORMULE_INACTIVE"),
    );
    afficher(<AdminFormuleForm idFormule={2} />);

    await screen.findByRole("checkbox", { name: /Français/ });
    fireEvent.change(screen.getByLabelText("Quota d'heures IA *"), { target: { value: "35" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer les modifications" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Cette formule est désactivée.");
    expect(screen.getByLabelText("Quota d'heures IA *")).toHaveValue(35);
    expect(formules.modifier).toHaveBeenCalledWith(2, { quotaHeures: 35 });
  });

  it("formule introuvable en modification : message clair et bouton Réessayer", async () => {
    formules.detail.mockRejectedValueOnce(
      new ApiError(404, "Formule introuvable.", "Formule introuvable.", false, "FORMULE_INTROUVABLE"),
    );
    afficher(<AdminFormuleForm idFormule={99} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Cette formule est introuvable.");
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });
});
