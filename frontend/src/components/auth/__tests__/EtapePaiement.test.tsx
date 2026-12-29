import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import EtapePaiement from "@/components/auth/EtapePaiement";
import { queryKeys } from "@/hooks/queryKeys";
import { ApiError } from "@/lib/api-client";
import { facturationService } from "@/services/facturation.service";
import type { Abonnement } from "@/types/abonnement";
import type { ResultatPaiementSimule } from "@/types/facturation";

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/services/facturation.service", () => ({
  facturationService: { listerModesPaiement: jest.fn(), payerSimule: jest.fn() },
}));

const service = jest.mocked(facturationService);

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

const MODES = [
  { idModePaiement: 1, libelle: "Espèces" },
  { idModePaiement: 2, libelle: "MVola" },
  { idModePaiement: 5, libelle: "Carte bancaire" },
];

const resultat = (
  statuts: { paiement: "VALIDE" | "ECHOUE"; facture: "PAYEE" | "EN_ATTENTE"; abonnement: "ACTIF" | "EN_ATTENTE" } = {
    paiement: "VALIDE",
    facture: "PAYEE",
    abonnement: "ACTIF",
  },
): ResultatPaiementSimule => ({
  facture: {
    idFacture: 15,
    idApprenant: 7,
    idAbonnement: 8,
    numeroFacture: "FAC/2026/00015",
    dateEmission: "2026-12-29",
    dateEcheance: "2026-12-29",
    montantRemise: 0,
    montantTotal: 300000,
    montantPaye: statuts.paiement === "VALIDE" ? 300000 : 0,
    statut: statuts.facture,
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
    statut: statuts.paiement,
    estSimule: true,
  },
  abonnement: { ...ABONNEMENT, statut: statuts.abonnement },
});

function afficher(abonnement: Abonnement = ABONNEMENT) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const onRetour = jest.fn();
  render(
    <QueryClientProvider client={client}>
      <EtapePaiement abonnement={abonnement} onRetour={onRetour} />
    </QueryClientProvider>,
  );
  return { client, onRetour };
}

const choisirMode = async (libelle = "MVola") => {
  const radio = await screen.findByRole("radio", { name: libelle });
  fireEvent.click(radio);
  return radio;
};

beforeEach(() => {
  mockPush.mockReset();
  service.listerModesPaiement.mockReset();
  service.payerSimule.mockReset();
  service.listerModesPaiement.mockResolvedValue(MODES);
});

describe("EtapePaiement", () => {
  it("affiche les modes actifs du backend sans demander de donnée bancaire ni exposer de scénario", async () => {
    afficher();

    expect(await screen.findByRole("radio", { name: "Espèces" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "MVola" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Carte bancaire" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    const texte = document.body.textContent ?? "";
    expect(texte).not.toMatch(/numéro de carte|date d'expiration|cryptogramme|cvv/i);
    expect(texte).not.toMatch(/SUCCES|ECHEC|idempotence|DEMO|simulation/i);
    expect(screen.getByText(/300\s000 Ar/)).toBeInTheDocument();
  });

  it("impose le choix d'un mode avant de déclencher le paiement", async () => {
    afficher();

    const payer = await screen.findByRole("button", { name: "Payer" });
    await waitFor(() => expect(payer).toBeEnabled());
    fireEvent.click(payer);

    expect(screen.getByText("Choisissez un mode de paiement pour continuer.")).toBeInTheDocument();
    expect(service.payerSimule).not.toHaveBeenCalled();
  });

  it("déclenche le paiement du mode sélectionné avec une clé d'idempotence et redirige au succès", async () => {
    service.payerSimule.mockResolvedValue(resultat());
    const { client } = afficher();

    const radio = await choisirMode("MVola");
    expect(radio).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Payer" }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/espace/apprenant?paiement=confirme"));
    expect(service.payerSimule).toHaveBeenCalledTimes(1);
    const payload = service.payerSimule.mock.calls[0][0];
    expect(payload).toEqual({
      idAbonnement: 8,
      idFormule: 2,
      cleIdempotence: expect.stringMatching(/^paiement-/),
      modePaiement: "MVola",
    });
    expect(document.body.textContent).not.toContain(payload.cleIdempotence);

    // Abonnement et facture issus de la réponse confirmée sont placés dans le cache
    expect(client.getQueryData(queryKeys.abonnement)).toMatchObject({ statut: "ACTIF" });
    expect(client.getQueryData(queryKeys.derniereFacture)).toMatchObject({ numeroFacture: "FAC/2026/00015" });
  });

  it("désactive le bouton pendant le traitement et empêche une double soumission", async () => {
    let resoudre: (v: ResultatPaiementSimule) => void = () => {};
    service.payerSimule.mockReturnValue(new Promise((resolve) => (resoudre = resolve)));
    afficher();

    await choisirMode();
    const payer = screen.getByRole("button", { name: "Payer" });
    fireEvent.click(payer);
    expect(payer).toBeDisabled();
    expect(payer).toHaveAttribute("aria-busy", "true");
    await waitFor(() => expect(service.payerSimule).toHaveBeenCalledTimes(1));
    fireEvent.click(payer);
    await act(async () => Promise.resolve());
    expect(service.payerSimule).toHaveBeenCalledTimes(1);

    await act(async () => resoudre(resultat()));
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
  });

  it("reste sur l'écran paiement après un échec confirmé, conserve le mode et réessaie avec une nouvelle clé", async () => {
    service.payerSimule
      .mockResolvedValueOnce(resultat({ paiement: "ECHOUE", facture: "EN_ATTENTE", abonnement: "EN_ATTENTE" }))
      .mockResolvedValueOnce(resultat());
    afficher();

    const radio = await choisirMode("MVola");
    fireEvent.click(screen.getByRole("button", { name: "Payer" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Votre paiement a été refusé");
    expect(radio).toBeChecked();
    expect(screen.getByRole("button", { name: "Payer" })).toBeEnabled();
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Payer" }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));

    const [premier, second] = service.payerSimule.mock.calls.map(([payload]) => payload);
    expect(second.cleIdempotence).not.toBe(premier.cleIdempotence);
    expect(second.modePaiement).toBe("MVola");
  });

  it("rejoue la même clé après une erreur réseau (issue incertaine) puis traduit l'erreur", async () => {
    service.payerSimule
      .mockRejectedValueOnce(new ApiError(0, "Impossible de joindre le serveur."))
      .mockResolvedValueOnce(resultat());
    afficher();

    await choisirMode("MVola");
    fireEvent.click(screen.getByRole("button", { name: "Payer" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Impossible de joindre le serveur");
    expect(screen.getByRole("button", { name: "Payer" })).toBeEnabled();
    expect(screen.getByRole("radio", { name: "MVola" })).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Payer" }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));

    const [premier, second] = service.payerSimule.mock.calls.map(([payload]) => payload);
    expect(second.cleIdempotence).toBe(premier.cleIdempotence);
  });

  it("traduit une erreur métier sans afficher le détail technique et renouvelle la clé", async () => {
    service.payerSimule
      .mockRejectedValueOnce(
        new ApiError(409, "Cet abonnement n'est pas en attente de paiement.", undefined, false, "ABONNEMENT_NON_PAYABLE"),
      )
      .mockResolvedValueOnce(resultat());
    afficher();

    await choisirMode("MVola");
    fireEvent.click(screen.getByRole("button", { name: "Payer" }));

    const alerte = await screen.findByRole("alert");
    expect(alerte).toHaveTextContent("Cet abonnement a déjà été payé ou n'est plus en attente de paiement.");
    expect(alerte).not.toHaveTextContent("n'est pas en attente de paiement.");

    fireEvent.click(screen.getByRole("button", { name: "Payer" }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
    const [premier, second] = service.payerSimule.mock.calls.map(([payload]) => payload);
    expect(second.cleIdempotence).not.toBe(premier.cleIdempotence);
  });

  it("empêche le paiement d'un abonnement qui n'est plus en attente", async () => {
    afficher({ ...ABONNEMENT, statut: "ACTIF" });

    expect(await screen.findByRole("alert")).toHaveTextContent("n'est plus en attente de paiement");
    expect(screen.getByRole("button", { name: "Payer" })).toBeDisabled();
    expect(service.payerSimule).not.toHaveBeenCalled();
  });

  it("propose de réessayer si les modes de paiement ne se chargent pas", async () => {
    service.listerModesPaiement.mockRejectedValue(new ApiError(500, "Erreur serveur"));
    afficher();

    expect(await screen.findByRole("alert", {}, { timeout: 3000 })).toHaveTextContent(
      "Le serveur rencontre un problème",
    );
    service.listerModesPaiement.mockResolvedValue(MODES);
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("radio", { name: "MVola" })).toBeInTheDocument();
  });

  it("retourne au récapitulatif", async () => {
    const { onRetour } = afficher();
    await screen.findByRole("radio", { name: "MVola" });
    fireEvent.click(screen.getByRole("button", { name: "Retour au récapitulatif" }));
    expect(onRetour).toHaveBeenCalledTimes(1);
  });
});
