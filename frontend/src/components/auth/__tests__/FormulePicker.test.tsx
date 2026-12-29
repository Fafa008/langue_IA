import { fireEvent, screen } from "@testing-library/react";
import FormulePicker from "@/components/auth/FormulePicker";
import { formuleService } from "@/services/formule.service";
import { afficher as afficherAvecClient } from "@/test/rendu-avec-query";
import type { Formule } from "@/types/formule";

jest.mock("@/services/formule.service", () => ({
  formuleService: { list: jest.fn() },
}));

const mockList = jest.mocked(formuleService.list);

const FORMULES: Formule[] = [
  { idFormule: 1, libelle: "Simple", prixMensuel: 60000, dureeMois: 1, quotaHeures: 6, quotaAteliers: 1, langues: [] },
  { idFormule: 2, libelle: "Luxe", prixMensuel: 100000, dureeMois: 3, quotaHeures: 12, quotaAteliers: 3, langues: [] },
  { idFormule: 3, libelle: "Premium", prixMensuel: 150000, dureeMois: 6, quotaHeures: 24, quotaAteliers: 6, langues: ["en"] },
];

beforeEach(() => {
  mockList.mockReset();
  mockList.mockResolvedValue(FORMULES);
});

describe("FormulePicker", () => {
  it("affiche les formules en cartes comparables avec prix, durée et quotas du backend", async () => {
    afficherAvecClient(<FormulePicker value={null} onChange={jest.fn()} />);

    expect(await screen.findByRole("radio", { name: /Simple/ })).not.toBeChecked();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByRole("radio", { name: /Luxe/ })).toBeInTheDocument();
    expect(screen.getByText(/3 mois · 12 h de cours · 3 ateliers/)).toBeInTheDocument();
    expect(screen.getByText(/6 mois · 24 h de cours · 6 ateliers · Anglais/)).toBeInTheDocument();
    const carteSimple = screen.getByRole("radio", { name: /Simple/ }).closest("label");
    expect(carteSimple).toHaveTextContent(/60\s000 Ar/);
    // Total sur la période calculé depuis le prix mensuel et la durée de la formule
    const carteLuxe = screen.getByRole("radio", { name: /Luxe/ }).closest("label");
    expect(carteLuxe).toHaveTextContent(/Total sur la période : 300\s000 Ar/);
  });

  it("signale la formule sélectionnée et remonte le choix", async () => {
    const onChange = jest.fn();
    afficherAvecClient(<FormulePicker value={2} onChange={onChange} />);

    const luxe = await screen.findByRole("radio", { name: /Luxe/ });
    expect(luxe).toBeChecked();
    expect(screen.getByRole("radio", { name: /Simple/ })).not.toBeChecked();

    fireEvent.click(screen.getByRole("radio", { name: /Premium/ }));
    expect(onChange).toHaveBeenCalledWith(3);
  });

  it("affiche l'erreur de validation de la formule", async () => {
    afficherAvecClient(<FormulePicker value={null} onChange={jest.fn()} error="Choisissez une formule d'abonnement." />);

    expect(await screen.findByRole("radio", { name: /Simple/ })).toBeInTheDocument();
    expect(screen.getByText("Choisissez une formule d'abonnement.")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Formule d'abonnement" })).toHaveAttribute("aria-invalid", "true");
  });
});
