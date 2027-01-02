import { ApiError, configureApiClient } from "@/lib/api-client";
import { httpAbonnementService } from "@/services/abonnement.service";
import { httpFacturationService } from "@/services/facturation.service";
import { fetchCall, mockFetch } from "@/test/fetch-mock";

const API = "http://localhost:8000/api/v1";

const FORMULE_DTO = {
  id_formule: 2,
  libelle: "Luxe",
  prix_mensuel: 100000,
  duree_mois: 3,
  quota_heures: 12,
  quota_ateliers: 3,
  langues: [{ code: "en", libelle: "Anglais" }],
};

const ABONNEMENT_DTO = {
  id_abonnement: 8,
  date_debut: "2026-12-29",
  date_fin: "2027-03-29",
  statut: "EN_ATTENTE",
  quota_heures: 12,
  quota_ateliers: 3,
  formule: FORMULE_DTO,
};

const FACTURE_DTO = {
  id_facture: 15,
  id_apprenant: 7,
  id_abonnement: 8,
  numero_facture: "FAC/2026/00015",
  date_emission: "2026-12-29",
  date_echeance: "2026-12-29",
  montant_remise: 0,
  montant_total: 300000,
  montant_paye: 300000,
  statut: "PAYEE",
  type_facture: "ABONNEMENT",
  devise: "MGA",
  lignes: [
    {
      id_ligne: 3,
      id_formule: 2,
      designation: "Abonnement Luxe",
      quantite: 3,
      prix_unitaire: 100000,
      montant: 300000,
    },
  ],
};

const PAIEMENT_DTO = {
  id_paiement: 11,
  id_facture: 15,
  id_echeance: null,
  mode_paiement: { id_mode_paiement: 2, libelle: "MVola" },
  date_paiement: "2026-12-29T10:00:00Z",
  montant: 300000,
  reference: "SIM-2026-00015",
  statut: "VALIDE",
  est_simule: true,
};

beforeEach(() => {
  configureApiClient({ getToken: () => "jwt-123", onUnauthorized: jest.fn() });
});

describe("facturationService", () => {
  it("listerModesPaiement : GET /modes-paiement et filtre les modes inactifs", async () => {
    const fetchMock = mockFetch({
      body: [
        { id_mode_paiement: 1, libelle: "Espèces", est_actif: true },
        { id_mode_paiement: 2, libelle: "MVola" },
        { id_mode_paiement: 3, libelle: "Ancien mode", est_actif: false },
      ],
    });

    await expect(httpFacturationService.listerModesPaiement()).resolves.toEqual([
      { idModePaiement: 1, libelle: "Espèces" },
      { idModePaiement: 2, libelle: "MVola" },
    ]);
    const { url, init, headers } = fetchCall(fetchMock);
    expect([url, init.method]).toEqual([`${API}/modes-paiement`, "GET"]);
    expect(headers.Authorization).toBe("Bearer jwt-123");
  });

  it("payerSimule : POST /abonnements/{id}/paiements/simules avec clé d'idempotence, mode et scénario", async () => {
    const fetchMock = mockFetch({
      body: { facture: FACTURE_DTO, paiement: PAIEMENT_DTO, abonnement: { ...ABONNEMENT_DTO, statut: "ACTIF" } },
    });

    const resultat = await httpFacturationService.payerSimule({
      idAbonnement: 8,
      idFormule: 2,
      cleIdempotence: "paiement-cle-1",
      modePaiement: "MVola",
    });

    const { url, init, headers, body } = fetchCall(fetchMock);
    expect([url, init.method]).toEqual([`${API}/abonnements/8/paiements/simules`, "POST"]);
    expect(headers.Authorization).toBe("Bearer jwt-123");
    expect(body).toEqual({
      id_formule: 2,
      cle_idempotence: "paiement-cle-1",
      mode_paiement: "MVola",
      scenario: "SUCCES",
    });
    expect(body).not.toHaveProperty("numero_carte");
    expect(body).not.toHaveProperty("cvv");
    expect(resultat).toEqual({
      facture: {
        idFacture: 15,
        idApprenant: 7,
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
        lignes: [
          {
            idLigne: 3,
            idFormule: 2,
            designation: "Abonnement Luxe",
            quantite: 3,
            prixUnitaire: 100000,
            montant: 300000,
          },
        ],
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
      abonnement: {
        idAbonnement: 8,
        dateDebut: "2026-12-29",
        dateFin: "2027-03-29",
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
          langues: ["en"],
        },
      },
    });
  });

  it("listerFactures : GET /factures et conversion des factures de l'apprenant", async () => {
    const fetchMock = mockFetch({
      body: [
        FACTURE_DTO,
        { ...FACTURE_DTO, id_facture: 14, numero_facture: "FAC/2026/00014", statut: "PARTIELLEMENT_PAYEE", montant_paye: 100000 },
      ],
    });

    const factures = await httpFacturationService.listerFactures();

    expect(factures).toHaveLength(2);
    expect(factures[0]).toMatchObject({ idFacture: 15, numeroFacture: "FAC/2026/00015", statut: "PAYEE", montantPaye: 300000 });
    expect(factures[1]).toMatchObject({ idFacture: 14, statut: "PARTIELLEMENT_PAYEE", montantPaye: 100000 });
    const { url, init, headers } = fetchCall(fetchMock);
    expect([url, init.method]).toEqual([`${API}/abonnements/factures`, "GET"]);
    expect(headers.Authorization).toBe("Bearer jwt-123");
  });

  it("listerFactures : accepte la forme FactureListOut du backend (sans lignes ni identifiants)", async () => {
    const fetchMock = mockFetch({
      body: [
        {
          id_facture: 15,
          numero_facture: "FAC/2026/00015",
          date_emission: "2026-12-29",
          date_echeance: "2027-01-29",
          montant_total: 300000,
          montant_paye: 100000,
          statut: "PARTIELLEMENT_PAYEE",
          type_facture: "ABONNEMENT",
          devise: "MGA",
        },
      ],
    });

    const factures = await httpFacturationService.listerFactures();

    expect(factures).toEqual([
      {
        idFacture: 15,
        idApprenant: 0,
        idAbonnement: 0,
        numeroFacture: "FAC/2026/00015",
        dateEmission: "2026-12-29",
        dateEcheance: "2027-01-29",
        montantRemise: 0,
        montantTotal: 300000,
        montantPaye: 100000,
        statut: "PARTIELLEMENT_PAYEE",
        typeFacture: "ABONNEMENT",
        devise: "MGA",
        lignes: [],
      },
    ]);
    const { url } = fetchCall(fetchMock);
    expect(url).toBe(`${API}/abonnements/factures`);
  });

  it("detailFacture : GET /factures/{id} avec paiements et échéances optionnels", async () => {
    const fetchMock = mockFetch({
      body: {
        ...FACTURE_DTO,
        statut: "PARTIELLEMENT_PAYEE",
        montant_paye: 100000,
        paiements: [{ ...PAIEMENT_DTO, montant: 100000 }],
        echeances: [
          { id_echeance: 4, id_facture: 15, date_prevue: "2027-01-30", montant_du: 100000, statut: "EN_RETARD" },
        ],
      },
    });

    const detail = await httpFacturationService.detailFacture(15);

    expect(detail).toMatchObject({
      idFacture: 15,
      numeroFacture: "FAC/2026/00015",
      statut: "PARTIELLEMENT_PAYEE",
      paiements: [{ idPaiement: 11, reference: "SIM-2026-00015", montant: 100000, estSimule: true }],
      echeances: [{ idEcheance: 4, datePrevue: "2027-01-30", montantDu: 100000, statut: "EN_RETARD" }],
    });
    const { url, init } = fetchCall(fetchMock);
    expect([url, init.method]).toEqual([`${API}/abonnements/factures/15`, "GET"]);
  });

  it("detailFacture : les champs optionnels absents ne sont pas inventés", async () => {
    mockFetch({ body: FACTURE_DTO });

    const detail = await httpFacturationService.detailFacture(15);

    expect(detail).not.toHaveProperty("paiements");
    expect(detail).not.toHaveProperty("echeances");
    expect(detail.lignes).toHaveLength(1);
  });

  it("payerSimule : l'échec simulé (200 avec paiement ECHOUE) est converti sans être transformé en exception", async () => {
    mockFetch({
      body: {
        facture: { ...FACTURE_DTO, statut: "EN_ATTENTE", montant_paye: 0 },
        paiement: { ...PAIEMENT_DTO, statut: "ECHOUE" },
        abonnement: ABONNEMENT_DTO,
      },
    });

    const resultat = await httpFacturationService.payerSimule({
      idAbonnement: 8,
      idFormule: 2,
      cleIdempotence: "paiement-cle-2",
      modePaiement: "MVola",
    });

    expect(resultat.paiement.statut).toBe("ECHOUE");
    expect(resultat.abonnement.statut).toBe("EN_ATTENTE");
    expect(resultat.facture.statut).toBe("EN_ATTENTE");
    expect(resultat.facture.montantPaye).toBe(0);
  });

  it("payerSimule : propage les codes métier du backend (409 FORMULE_INCOMPATIBLE)", async () => {
    mockFetch({ status: 409, body: { detail: "La formule indiquée ne correspond pas.", code: "FORMULE_INCOMPATIBLE" } });

    await expect(
      httpFacturationService.payerSimule({
        idAbonnement: 8,
        idFormule: 1,
        cleIdempotence: "paiement-cle-3",
        modePaiement: "MVola",
      }),
    ).rejects.toMatchObject({
      name: "ApiError",
      status: 409,
      code: "FORMULE_INCOMPATIBLE",
      detail: "La formule indiquée ne correspond pas.",
    } satisfies Partial<ApiError>);
  });

  it("payerSimule : une panne réseau devient une ApiError de statut 0", async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError("Failed to fetch")) as unknown as typeof fetch;

    await expect(
      httpFacturationService.payerSimule({
        idAbonnement: 8,
        idFormule: 2,
        cleIdempotence: "paiement-cle-4",
        modePaiement: "MVola",
      }),
    ).rejects.toMatchObject({ name: "ApiError", status: 0 });
  });
});

describe("abonnementService", () => {
  it("monAbonnement : GET /abonnements/me et conversion de la formule et des quotas", async () => {
    const fetchMock = mockFetch({ body: ABONNEMENT_DTO });

    await expect(httpAbonnementService.monAbonnement(2)).resolves.toEqual({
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
        langues: ["en"],
      },
    });
    const { url, init, headers } = fetchCall(fetchMock);
    expect([url, init.method]).toEqual([`${API}/abonnements/me`, "GET"]);
    expect(headers.Authorization).toBe("Bearer jwt-123");
  });

  it("monAbonnement : mappe la consommation et les restants seulement si le backend les expose", async () => {
    mockFetch({
      body: {
        ...ABONNEMENT_DTO,
        statut: "ACTIF",
        heures_consommees: 3.5,
        ateliers_consommes: 2,
        quota_heures_restant: 8.5,
        quota_atelier_restant: 1,
      },
    });

    const abonnement = await httpAbonnementService.monAbonnement();

    expect(abonnement).toMatchObject({
      heuresConsommees: 3.5,
      ateliersConsommes: 2,
      quotaHeuresRestant: 8.5,
      quotaAtelierRestant: 1,
    });
  });
});
