import { ApiError, configureApiClient } from "@/lib/api-client";
import { messageErreurFormule } from "@/lib/formule";
import { httpAdminAbonnementsService } from "@/services/admin-abonnements.service";
import { httpAdminFacturesService } from "@/services/admin-factures.service";
import { httpAdminFormulesService } from "@/services/admin-formules.service";
import { fetchCall, mockFetch } from "@/test/fetch-mock";

const API = "http://localhost:8000/api/v1";

const FORMULE_ADMIN_DTO = {
  id_formule: 2,
  libelle: "Premium",
  prix_mensuel: 180000,
  duree_mois: 3,
  quota_heures: 30,
  quota_ateliers: 8,
  langues: [
    { code: "fr", libelle: "Français" },
    { code: "en", libelle: "Anglais" },
  ],
  est_actif: true,
};

const FORMULE_ADMIN = {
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

const ABONNEMENT_ADMIN_DTO = {
  id_abonnement: 12,
  id_apprenant: 7,
  id_formule: 2,
  date_debut: "2026-12-01",
  date_fin: "2027-03-01",
  statut: "ACTIF",
  quota_heures: 12,
  quota_ateliers: 3,
  heures_consommees: 1.5,
  formule: {
    id_formule: 2,
    libelle: "Luxe",
    prix_mensuel: 100000,
    duree_mois: 3,
    quota_heures: 12,
    quota_ateliers: 3,
    langues: [{ code: "en", libelle: "Anglais" }],
  },
};

const ABONNEMENT_ADMIN = {
  idAbonnement: 12,
  idApprenant: 7,
  idFormule: 2,
  dateDebut: "2026-12-01",
  dateFin: "2027-03-01",
  statut: "ACTIF",
  quotaHeures: 12,
  quotaAteliers: 3,
  heuresConsommees: 1.5,
  formule: {
    idFormule: 2,
    libelle: "Luxe",
    prixMensuel: 100000,
    dureeMois: 3,
    quotaHeures: 12,
    quotaAteliers: 3,
    langues: ["en"],
  },
};

const FACTURE_ADMIN_DTO = {
  id_facture: 15,
  id_apprenant: 7,
  id_abonnement: 12,
  numero_facture: "FAC/2026/00015",
  date_emission: "2026-12-29",
  date_echeance: "2026-12-29",
  montant_remise: 0,
  montant_total: 300000,
  montant_paye: 100000,
  statut: "PARTIELLEMENT_PAYEE",
  type_facture: "ABONNEMENT",
  devise: "MGA",
};

const FACTURE_ADMIN = {
  idFacture: 15,
  idApprenant: 7,
  idAbonnement: 12,
  numeroFacture: "FAC/2026/00015",
  dateEmission: "2026-12-29",
  dateEcheance: "2026-12-29",
  montantRemise: 0,
  montantTotal: 300000,
  montantPaye: 100000,
  statut: "PARTIELLEMENT_PAYEE",
  typeFacture: "ABONNEMENT",
  devise: "MGA",
};

beforeEach(() => {
  configureApiClient({ getToken: () => "jwt-admin", onUnauthorized: jest.fn() });
});

describe("httpAdminAbonnementsService", () => {
  it("lister : GET /admin/abonnements avec statut, apprenant, formule, période et pagination", async () => {
    const fetchMock = mockFetch({
      body: { items: [ABONNEMENT_ADMIN_DTO], total: 31, page: 2, page_size: 20 },
    });

    const page = await httpAdminAbonnementsService.lister({
      statut: "ACTIF",
      idApprenant: 7,
      idFormule: 2,
      dateDebut: "2026-01-01",
      dateFin: "2026-12-31",
      page: 2,
      taille: 20,
    });

    const { url, init, headers } = fetchCall(fetchMock);
    expect([url, init.method]).toEqual([
      `${API}/admin/abonnements?page=2&page_size=20&statut=ACTIF&id_apprenant=7&id_formule=2&date_debut=2026-01-01&date_fin=2026-12-31`,
      "GET",
    ]);
    expect(headers.Authorization).toBe("Bearer jwt-admin");
    expect(page).toEqual({ items: [ABONNEMENT_ADMIN], total: 31, page: 2, taille: 20 });
  });

  it("lister : omet les filtres vides et conserve la pagination", async () => {
    const fetchMock = mockFetch({ body: { items: [], total: 0, page: 1, page_size: 10 } });

    const page = await httpAdminAbonnementsService.lister({
      statut: null,
      idApprenant: null,
      idFormule: null,
      dateDebut: null,
      dateFin: null,
      page: 1,
      taille: 10,
    });

    expect(fetchCall(fetchMock).url).toBe(`${API}/admin/abonnements?page=1&page_size=10`);
    expect(page).toEqual({ items: [], total: 0, page: 1, taille: 10 });
  });

  it("suspendre : POST /admin/abonnements/{id}/suspendre et conversion du statut", async () => {
    const fetchMock = mockFetch({ body: { ...ABONNEMENT_ADMIN_DTO, statut: "SUSPENDU" } });

    const abonnement = await httpAdminAbonnementsService.suspendre(12);

    const { url, init, body } = fetchCall(fetchMock);
    expect([url, init.method]).toEqual([`${API}/admin/abonnements/12/suspendre`, "POST"]);
    expect(body).toBeUndefined();
    expect(abonnement).toEqual({ ...ABONNEMENT_ADMIN, statut: "SUSPENDU" });
  });

  it("reactiver : POST /admin/abonnements/{id}/reactiver et conversion du statut", async () => {
    const fetchMock = mockFetch({ body: { ...ABONNEMENT_ADMIN_DTO, statut: "ACTIF" } });

    const abonnement = await httpAdminAbonnementsService.reactiver(12);

    const { url, init } = fetchCall(fetchMock);
    expect([url, init.method]).toEqual([`${API}/admin/abonnements/12/reactiver`, "POST"]);
    expect(abonnement).toEqual({ ...ABONNEMENT_ADMIN, statut: "ACTIF" });
  });

  it("propage les erreurs métier du backend (409 TRANSITION_ABONNEMENT_INVALIDE)", async () => {
    mockFetch({
      status: 409,
      body: { detail: "Transition d'abonnement invalide.", code: "TRANSITION_ABONNEMENT_INVALIDE" },
    });

    await expect(httpAdminAbonnementsService.suspendre(12)).rejects.toMatchObject({
      name: "ApiError",
      status: 409,
      detail: "Transition d'abonnement invalide.",
      code: "TRANSITION_ABONNEMENT_INVALIDE",
    } satisfies Partial<ApiError>);
  });

  it("propage les erreurs de validation et de droits (422, 403)", async () => {
    mockFetch({ status: 422, body: { detail: "Période invalide : date_debut après date_fin." } });

    await expect(
      httpAdminAbonnementsService.lister({
        statut: null,
        idApprenant: null,
        idFormule: null,
        dateDebut: "2026-12-31",
        dateFin: "2026-01-01",
        page: 1,
        taille: 10,
      }),
    ).rejects.toMatchObject({ status: 422, detail: "Période invalide : date_debut après date_fin." });

    mockFetch({ status: 403, body: { detail: "Droits insuffisants." } });
    await expect(httpAdminAbonnementsService.reactiver(12)).rejects.toMatchObject({
      status: 403,
      detail: "Droits insuffisants.",
    });
  });
});

describe("httpAdminFacturesService", () => {
  it("lister : GET /admin/factures avec statut, période et pagination ; conversion sans lignes", async () => {
    const fetchMock = mockFetch({
      body: { items: [FACTURE_ADMIN_DTO], total: 4, page: 2, page_size: 20 },
    });

    const page = await httpAdminFacturesService.lister({
      statut: "PARTIELLEMENT_PAYEE",
      dateDebut: "2026-01-01",
      dateFin: "2026-01-31",
      page: 2,
      taille: 20,
    });

    const { url, init, headers } = fetchCall(fetchMock);
    expect([url, init.method]).toEqual([
      `${API}/admin/factures?page=2&page_size=20&statut=PARTIELLEMENT_PAYEE&date_debut=2026-01-01&date_fin=2026-01-31`,
      "GET",
    ]);
    expect(headers.Authorization).toBe("Bearer jwt-admin");
    expect(page).toEqual({ items: [FACTURE_ADMIN], total: 4, page: 2, taille: 20 });
    expect(page.items[0]).not.toHaveProperty("lignes");
  });

  it("detail : GET /admin/factures/{id} avec lignes, paiements et échéances optionnels", async () => {
    const fetchMock = mockFetch({
      body: {
        ...FACTURE_ADMIN_DTO,
        lignes: [
          {
            id_ligne: 3,
            id_formule: 2,
            designation: "Abonnement Premium",
            quantite: 3,
            prix_unitaire: 100000,
            montant: 300000,
          },
        ],
        paiements: [
          {
            id_paiement: 11,
            id_facture: 15,
            id_echeance: null,
            mode_paiement: { id_mode_paiement: 2, libelle: "MVola" },
            date_paiement: "2026-12-29T10:00:00Z",
            montant: 100000,
            reference: "SIM-2026-00015",
            statut: "VALIDE",
            est_simule: true,
          },
        ],
        echeances: [
          { id_echeance: 4, id_facture: 15, date_prevue: "2027-01-30", montant_du: 200000, statut: "EN_ATTENTE" },
        ],
      },
    });

    const detail = await httpAdminFacturesService.detail(15);

    const { url, init } = fetchCall(fetchMock);
    expect([url, init.method]).toEqual([`${API}/admin/factures/15`, "GET"]);
    expect(detail).toMatchObject({
      ...FACTURE_ADMIN,
      lignes: [
        {
          idLigne: 3,
          idFormule: 2,
          designation: "Abonnement Premium",
          quantite: 3,
          prixUnitaire: 100000,
          montant: 300000,
        },
      ],
      paiements: [{ idPaiement: 11, reference: "SIM-2026-00015", montant: 100000, estSimule: true }],
      echeances: [{ idEcheance: 4, datePrevue: "2027-01-30", montantDu: 200000, statut: "EN_ATTENTE" }],
    });
  });

  it("detail : sans paiements ni échéances, ces champs ne sont pas inventés", async () => {
    mockFetch({ body: { ...FACTURE_ADMIN_DTO, lignes: [] } });

    const detail = await httpAdminFacturesService.detail(15);

    expect(detail.lignes).toEqual([]);
    expect(detail).not.toHaveProperty("paiements");
    expect(detail).not.toHaveProperty("echeances");
  });

  it("detail : propage le 404 facture introuvable", async () => {
    mockFetch({ status: 404, body: { detail: "Facture introuvable." } });

    await expect(httpAdminFacturesService.detail(99)).rejects.toMatchObject({
      name: "ApiError",
      status: 404,
      detail: "Facture introuvable.",
    });
  });
});

describe("httpAdminFormulesService", () => {
  it("lister : GET /admin/formules avec recherche, état actif et pagination ; langues complètes", async () => {
    const fetchMock = mockFetch({
      body: { items: [FORMULE_ADMIN_DTO], total: 3, page: 1, page_size: 10 },
    });

    const page = await httpAdminFormulesService.lister({
      recherche: "  premium ",
      estActif: true,
      page: 1,
      taille: 10,
    });

    const { url, init, headers } = fetchCall(fetchMock);
    expect([url, init.method]).toEqual([
      `${API}/admin/formules?page=1&page_size=10&search=premium&est_actif=true`,
      "GET",
    ]);
    expect(headers.Authorization).toBe("Bearer jwt-admin");
    expect(page).toEqual({ items: [FORMULE_ADMIN], total: 3, page: 1, taille: 10 });
  });

  it("lister : sans recherche ni état, seuls page et page_size sont envoyés", async () => {
    const fetchMock = mockFetch({ body: { items: [], total: 0, page: 1, page_size: 20 } });

    await httpAdminFormulesService.lister({ recherche: "", estActif: null, page: 1, taille: 20 });

    expect(fetchCall(fetchMock).url).toBe(`${API}/admin/formules?page=1&page_size=20`);
  });

  it("detail : GET /admin/formules/{id}", async () => {
    const fetchMock = mockFetch({ body: { ...FORMULE_ADMIN_DTO, est_actif: false } });

    const formule = await httpAdminFormulesService.detail(2);

    const { url, init } = fetchCall(fetchMock);
    expect([url, init.method]).toEqual([`${API}/admin/formules/2`, "GET"]);
    expect(formule).toEqual({ ...FORMULE_ADMIN, estActif: false });
  });

  it("creer : POST /admin/formules en snake_case, langues par code et sans id_langues", async () => {
    const fetchMock = mockFetch({ body: FORMULE_ADMIN_DTO });

    const formule = await httpAdminFormulesService.creer({
      libelle: "Premium",
      prixMensuel: 180000,
      dureeMois: 3,
      quotaHeures: 30,
      quotaAteliers: 8,
      langues: ["fr", "en"],
    });

    const { url, init, body } = fetchCall(fetchMock);
    expect([url, init.method]).toEqual([`${API}/admin/formules`, "POST"]);
    expect(body).toEqual({
      libelle: "Premium",
      prix_mensuel: 180000,
      duree_mois: 3,
      quota_heures: 30,
      quota_ateliers: 8,
      langues: ["fr", "en"],
    });
    expect(body).not.toHaveProperty("id_langues");
    expect(body).not.toHaveProperty("prixMensuel");
    expect(formule).toEqual(FORMULE_ADMIN);
  });

  it("modifier : PATCH /admin/formules/{id} partiel, seuls les champs fournis sont envoyés", async () => {
    const fetchMock = mockFetch({ body: { ...FORMULE_ADMIN_DTO, prix_mensuel: 200000, quota_heures: 35 } });

    const formule = await httpAdminFormulesService.modifier(2, { prixMensuel: 200000, quotaHeures: 35 });

    const { url, init, body } = fetchCall(fetchMock);
    expect([url, init.method]).toEqual([`${API}/admin/formules/2`, "PATCH"]);
    expect(body).toEqual({ prix_mensuel: 200000, quota_heures: 35 });
    expect(formule).toMatchObject({ idFormule: 2, prixMensuel: 200000, quotaHeures: 35 });
  });

  it("desactiver et reactiver : POST sur les routes dédiées et mise à jour de est_actif", async () => {
    const fetchMock = mockFetch(
      { body: { ...FORMULE_ADMIN_DTO, est_actif: false } },
      { body: { ...FORMULE_ADMIN_DTO, est_actif: true } },
    );

    await expect(httpAdminFormulesService.desactiver(2)).resolves.toMatchObject({ estActif: false });
    await expect(httpAdminFormulesService.reactiver(2)).resolves.toMatchObject({ estActif: true });

    expect(fetchCall(fetchMock, 0).url).toBe(`${API}/admin/formules/2/desactiver`);
    expect(fetchCall(fetchMock, 0).init.method).toBe("POST");
    expect(fetchCall(fetchMock, 1).url).toBe(`${API}/admin/formules/2/reactiver`);
    expect(fetchCall(fetchMock, 1).init.method).toBe("POST");
  });

  it.each([
    ["LANGUE_INCONNUE", 422, "Langue inconnue."],
    ["FORMULE_INTROUVABLE", 404, "Formule introuvable."],
    ["FORMULE_UTILISEE", 409, "Cette formule est utilisée par un abonnement ou une facture : suppression refusée."],
    ["FORMULE_INACTIVE", 422, "Cette formule est désactivée."],
  ])("propage l'erreur métier %s (HTTP %s)", async (code, status, detail) => {
    mockFetch({ status, body: { detail, code } });

    await expect(httpAdminFormulesService.detail(99)).rejects.toMatchObject({
      name: "ApiError",
      status,
      detail,
      code,
    } satisfies Partial<ApiError>);
  });

  it("messageErreurFormule : traduit chaque code métier et retombe sur le message HTTP sinon", () => {
    expect(messageErreurFormule(new ApiError(404, "x", "x", false, "FORMULE_INTROUVABLE"))).toBe(
      "Cette formule est introuvable.",
    );
    expect(messageErreurFormule(new ApiError(409, "x", "x", false, "FORMULE_UTILISEE"))).toContain("utilisée");
    expect(messageErreurFormule(new ApiError(422, "x", "x", false, "FORMULE_INACTIVE"))).toBe(
      "Cette formule est désactivée.",
    );
    expect(messageErreurFormule(new ApiError(422, "x", "x", false, "LANGUE_INCONNUE"))).toContain("langue");
    expect(messageErreurFormule(new ApiError(400, "Requête invalide", "Requête invalide"))).toBe("Requête invalide");
  });
});
