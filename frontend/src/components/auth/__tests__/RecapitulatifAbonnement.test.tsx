import { fireEvent, render, screen } from "@testing-library/react";
import RecapitulatifAbonnement from "@/components/auth/RecapitulatifAbonnement";
import type { Abonnement } from "@/types/abonnement";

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

describe("RecapitulatifAbonnement", () => {
  it("récapitule la formule, la période, les quotas et le montant total", () => {
    render(<RecapitulatifAbonnement abonnement={ABONNEMENT} onRetour={jest.fn()} onContinuer={jest.fn()} />);

    expect(screen.getByRole("heading", { name: "Récapitulatif de votre abonnement" })).toBeInTheDocument();
    expect(screen.getByText("Luxe")).toBeInTheDocument();
    expect(screen.getByText("3 mois")).toBeInTheDocument();
    expect(screen.getByText("29/12/2026")).toBeInTheDocument();
    expect(screen.getByText("29/03/2027")).toBeInTheDocument();
    expect(screen.getByText("12 h")).toBeInTheDocument();
    expect(screen.getByText("3 ateliers")).toBeInTheDocument();
    expect(screen.getByText("Abonnement Luxe")).toBeInTheDocument();
    expect(screen.getByText(/100\s000 Ar/)).toBeInTheDocument();
    expect(screen.getByText("Remise")).toBeInTheDocument();
    expect(screen.getByText("0 Ar")).toBeInTheDocument();
    // 100 000 Ar × 3 mois = 300 000 Ar (même calcul que le backend)
    expect(screen.getByText(/300\s000 Ar/)).toBeInTheDocument();
  });

  it("permet de revenir modifier ou de continuer vers le paiement", () => {
    const onRetour = jest.fn();
    const onContinuer = jest.fn();
    render(<RecapitulatifAbonnement abonnement={ABONNEMENT} onRetour={onRetour} onContinuer={onContinuer} />);

    fireEvent.click(screen.getByRole("button", { name: "Continuer vers le paiement" }));
    expect(onContinuer).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Retour pour modifier" }));
    expect(onRetour).toHaveBeenCalledTimes(1);
  });
});
