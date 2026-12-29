import { expect, test, type Page, type Route } from "@playwright/test";

/*
 * User story : « En tant qu'apprenant, je veux m'inscrire via un formulaire en ligne,
 * afin de gagner du temps. »
 * Critères : champs validés ; parcours en 3 étapes (compte et formule, récapitulatif, paiement simulé),
 * connexion automatique et redirection vers l'espace apprenant avec abonnement actif.
 * À l'inscription, l'apprenant choisit au moins une langue et une formule d'abonnement.
 *
 * L'API est simulée avec page.route : ces tests ne dépendent pas du backend.
 */

const REGISTER_API = "**/api/v1/auth/register";
const LOGIN_API = "**/api/v1/auth/login";
const ABONNEMENT_API = "**/api/v1/abonnements/me";
const MODES_PAIEMENT_API = "**/api/v1/modes-paiement";
const PAIEMENT_API = "**/api/v1/abonnements/*/paiements/simules";
const PARCOURS_API = "**/api/v1/parcours/en-cours";
const FORMULES_API = "**/api/v1/formules";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

/** JWT non signé valable 1 h (le frontend lit seulement sa date d'expiration). */
const ACCESS_TOKEN = [
  Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url"),
  Buffer.from(JSON.stringify({ sub: "1", exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url"),
  "signature",
].join(".");

const FORMULES = [
  {
    id_formule: 1,
    libelle: "Simple",
    prix_mensuel: 60000,
    duree_mois: 1,
    quota_heures: 6,
    quota_ateliers: 1,
    langues: [
      { code: "fr", libelle: "Français" },
      { code: "en", libelle: "Anglais" },
    ],
  },
  { id_formule: 2, libelle: "Luxe", prix_mensuel: 100000, duree_mois: 3, quota_heures: 12, quota_ateliers: 3, langues: [] },
  { id_formule: 3, libelle: "Premium", prix_mensuel: 150000, duree_mois: 6, quota_heures: 24, quota_ateliers: 6, langues: [] },
];

const APPRENANT = {
  id_user: 1,
  prenom: "Rova Marie",
  nom: "RAKOTO",
  email: "rova@exemple.com",
  telephone: null,
  role: "APPRENANT",
  statut: "ACTIF",
  date_inscription: "2026-10-07T10:00:00Z",
  date_naissance: "2000-05-12",
  pays: null,
  ville: null,
  objectif: null,
};

const abonnement = (statut: "EN_ATTENTE" | "ACTIF") => ({
  id_abonnement: 8,
  date_debut: "2026-12-29",
  date_fin: "2027-01-29",
  statut,
  quota_heures: 6,
  quota_ateliers: 1,
  formule: FORMULES[0],
});

const FACTURE = {
  id_facture: 15,
  id_apprenant: 1,
  id_abonnement: 8,
  numero_facture: "FAC/2026/00015",
  date_emission: "2026-12-29",
  date_echeance: "2026-12-29",
  montant_remise: 0,
  montant_total: 60000,
  montant_paye: 60000,
  statut: "PAYEE",
  type_facture: "ABONNEMENT",
  devise: "MGA",
  lignes: [
    {
      id_ligne: 1,
      id_formule: 1,
      designation: "Abonnement Simple",
      quantite: 1,
      prix_unitaire: 60000,
      montant: 60000,
    },
  ],
};

const PAIEMENT = {
  id_paiement: 11,
  id_facture: 15,
  id_echeance: null,
  mode_paiement: { id_mode_paiement: 2, libelle: "MVola" },
  date_paiement: "2026-12-29T10:00:00Z",
  montant: 60000,
  reference: "SIM-2026-00015",
  statut: "VALIDE",
  est_simule: true,
};

/** Simule un endpoint (et la requête CORS préalable) ; renvoie les corps de requête reçus. */
async function mockApi(page: Page, url: string, status: number, body: unknown) {
  const requests: unknown[] = [];
  await page.route(url, async (route: Route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS_HEADERS });
    if (route.request().method() === "POST") requests.push(route.request().postDataJSON());
    await route.fulfill({ status, headers: CORS_HEADERS, contentType: "application/json", body: JSON.stringify(body) });
  });
  return requests;
}

const chooseLangue = async (page: Page, libelle: string) => {
  await page.getByRole("button", { name: "Choisir les langues souhaitées" }).click();
  await page.getByRole("checkbox", { name: libelle }).check();
  // Referme la liste déroulante pour ne pas masquer le champ suivant.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("group", { name: "Langues disponibles" })).toBeHidden();
};

/** Carte cliquable d'une formule (le champ radio est visuellement masqué dans le libellé). */
const carteFormule = (page: Page, libelle: string) =>
  page.locator("label").filter({ has: page.getByRole("radio", { name: new RegExp(`^${libelle}`) }) });
const chooseFormule = async (page: Page, libelle: "Simple" | "Luxe" | "Premium") => {
  await carteFormule(page, libelle).click();
};

/** Carte cliquable d'un mode de paiement à l'étape 3. */
const choisirModePaiement = async (page: Page, libelle: string) => {
  await page
    .locator("label")
    .filter({ has: page.getByRole("radio", { name: new RegExp(`^${libelle}`) }) })
    .click();
};

async function fillRequiredFields(page: Page, withLanguage = true) {
  await page.getByLabel("Prénom", { exact: true }).fill("rova marie");
  await page.getByLabel("Nom", { exact: true }).fill("rakoto");
  await page.getByLabel("Adresse e-mail").fill("Rova@Exemple.com");
  await page.getByLabel("Date de naissance").fill("2000-05-12");
  if (withLanguage) await chooseLangue(page, "Français");
  await chooseFormule(page, "Simple");
  await page.getByLabel("Mot de passe", { exact: true }).fill("Langue2026");
  await page.getByLabel("Confirmer le mot de passe").fill("Langue2026");
  await page.getByLabel(/J'accepte les/).check();
}

const submit = (page: Page) => page.getByRole("button", { name: "Créer mon compte" }).click();

/** Simule les appels suivant l'inscription : connexion, abonnement EN_ATTENTE, modes et parcours vide. */
async function mockParcoursPaiement(page: Page) {
  await mockApi(page, LOGIN_API, 200, {
    access_token: ACCESS_TOKEN,
    token_type: "bearer",
    utilisateur: APPRENANT,
  });
  await mockApi(page, ABONNEMENT_API, 200, abonnement("EN_ATTENTE"));
  await mockApi(page, MODES_PAIEMENT_API, 200, [
    { id_mode_paiement: 1, libelle: "Espèces" },
    { id_mode_paiement: 2, libelle: "MVola" },
  ]);
  await mockApi(page, PARCOURS_API, 404, { detail: "Aucun parcours" });
}

test.describe("Inscription d'un apprenant", () => {
  test.beforeEach(async ({ page }) => {
    await mockApi(page, FORMULES_API, 200, FORMULES);
    await page.goto("/register");
  });

  test("propose les formules Simple, Luxe et Premium en cartes comparables", async ({ page }) => {
    await expect(page.getByRole("radio")).toHaveCount(3);
    await expect(page.getByRole("radio", { name: /^Simple/ })).not.toBeChecked();

    const simple = carteFormule(page, "Simple");
    await expect(simple).toContainText(/60\s000 Ar/);
    await expect(simple).toContainText("1 mois · 6 h de cours · 1 atelier · Français, Anglais");
    await expect(simple).toContainText(/Total sur la période : 60\s000 Ar/);

    const premium = carteFormule(page, "Premium");
    await expect(premium).toContainText(/150\s000 Ar/);
    await expect(premium).toContainText("6 mois · 24 h de cours · 6 ateliers · toutes les langues");
    await expect(premium).toContainText(/Total sur la période : 900\s000 Ar/);

    await chooseFormule(page, "Premium");
    await expect(page.getByRole("radio", { name: /^Premium/ })).toBeChecked();
    await expect(page.getByRole("radio", { name: /^Simple/ })).not.toBeChecked();
  });

  test("préselectionne la langue passée dans l'URL", async ({ page }) => {
    await page.goto("/register?lang=zh");

    await page.getByRole("button", { name: "Choisir les langues souhaitées" }).click();
    await expect(page.getByRole("checkbox", { name: "Mandarin" })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: "Français" })).not.toBeChecked();
  });

  test("place le focus sur le sélecteur si aucune langue n'est choisie", async ({ page }) => {
    await fillRequiredFields(page, false);
    await submit(page);

    await expect(page.getByText("Choisissez au moins une langue.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Choisir les langues souhaitées" })).toBeFocused();
  });

  test("affiche les erreurs de validation et n'appelle pas l'API si le formulaire est vide", async ({ page }) => {
    const requests = await mockApi(page, REGISTER_API, 201, {});

    await submit(page);

    for (const message of [
      "Le prénom est requis.",
      "Le nom est requis.",
      "L'adresse e-mail est requise.",
      "La date de naissance est requise.",
      "Choisissez au moins une langue.",
      "Choisissez une formule d'abonnement.",
      "Le mot de passe est requis.",
      "Veuillez confirmer le mot de passe.",
      "Vous devez accepter les conditions.",
    ]) {
      await expect(page.getByText(message)).toBeVisible();
    }
    expect(requests).toHaveLength(0);
    // Le premier champ en erreur reçoit le focus
    await expect(page.getByLabel("Prénom", { exact: true })).toBeFocused();
  });

  test("place le focus sur le premier champ en erreur, même plus bas dans le formulaire", async ({ page }) => {
    await fillRequiredFields(page);
    await page.getByLabel("Confirmer le mot de passe").fill("different");
    await page.getByLabel("Prénom", { exact: true }).focus();

    await submit(page);

    await expect(page.getByLabel("Confirmer le mot de passe")).toBeFocused();
  });

  test("met le nom en majuscules et une majuscule à chaque prénom pendant la saisie", async ({ page }) => {
    await page.getByLabel("Prénom", { exact: true }).pressSequentially("jean-pierre rova");
    await page.getByLabel("Nom", { exact: true }).pressSequentially("rakoto");

    await expect(page.getByLabel("Prénom", { exact: true })).toHaveValue("Jean-Pierre Rova");
    await expect(page.getByLabel("Nom", { exact: true })).toHaveValue("RAKOTO");
  });

  test("la mise en forme fonctionne avec un clavier à composition (Android, accents)", async ({ page }) => {
    // Simule un clavier qui « compose » le mot lettre par lettre puis le valide (Gboard, touches mortes)
    const ime = await page.context().newCDPSession(page);
    const nom = page.getByLabel("Nom", { exact: true });
    await nom.click();
    for (const partiel of ["r", "ra", "rak", "rako", "rakot", "rakoto"]) {
      await ime.send("Input.imeSetComposition", { text: partiel, selectionStart: partiel.length, selectionEnd: partiel.length });
    }
    await ime.send("Input.insertText", { text: "rakoto" });

    await expect(nom).toHaveValue("RAKOTO");
  });

  test("met l'e-mail en minuscules et ignore les caractères interdits pendant la saisie", async ({ page }) => {
    const email = page.getByLabel("Adresse e-mail");
    await email.pressSequentially("Rova Rakoto@Exemple.MG");
    await expect(email).toHaveValue("rovarakoto@exemple.mg");

    // Correction au milieu du texte : le curseur reste à sa place
    await email.press("Home");
    for (let i = 0; i < 4; i++) await email.press("ArrowRight");
    await email.pressSequentially(".R");
    await expect(email).toHaveValue("rova.rrakoto@exemple.mg");
  });

  test("l'icône œil affiche puis masque le mot de passe", async ({ page }) => {
    const motDePasse = page.getByLabel("Mot de passe", { exact: true });
    await motDePasse.fill("Langue2026");
    await expect(motDePasse).toHaveAttribute("type", "password");

    await page.getByRole("button", { name: "Afficher le mot de passe" }).first().click();
    await expect(motDePasse).toHaveAttribute("type", "text");

    await page.getByRole("button", { name: "Masquer le mot de passe" }).click();
    await expect(motDePasse).toHaveAttribute("type", "password");
  });

  test("valide le format des champs", async ({ page }) => {
    await fillRequiredFields(page);
    await page.getByLabel("Adresse e-mail").fill("pas-un-email");
    await page.getByLabel("Mot de passe", { exact: true }).fill("court");
    await page.getByLabel("Confirmer le mot de passe").fill("different");

    await submit(page);

    await expect(page.getByText("Adresse e-mail invalide.")).toBeVisible();
    await expect(page.getByText(/Le mot de passe doit contenir/)).toBeVisible();
    await expect(page.getByText("Les mots de passe ne correspondent pas.")).toBeVisible();

    // Les erreurs disparaissent dès que le champ est corrigé
    await page.getByLabel("Adresse e-mail").fill("rova@exemple.com");
    await expect(page.getByText("Adresse e-mail invalide.")).toBeHidden();
  });

  test("refuse une formule qui ne couvre pas les langues choisies", async ({ page }) => {
    await fillRequiredFields(page);
    await chooseLangue(page, "Mandarin");

    await submit(page);
    await expect(page.getByText("La formule « Simple » ne couvre pas : Mandarin.")).toBeVisible();

    await chooseFormule(page, "Luxe");
    await expect(page.getByText(/ne couvre pas/)).toBeHidden();
  });

  test("crée le compte, affiche le récapitulatif, paie et confirme l'abonnement actif", async ({ page }) => {
    const registerRequests = await mockApi(page, REGISTER_API, 201, APPRENANT);
    await mockParcoursPaiement(page);
    const paymentRequests: unknown[] = [];
    await page.route(PAIEMENT_API, async (route: Route) => {
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS_HEADERS });
      paymentRequests.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        headers: CORS_HEADERS,
        contentType: "application/json",
        body: JSON.stringify({ facture: FACTURE, paiement: PAIEMENT, abonnement: abonnement("ACTIF") }),
      });
    });

    await fillRequiredFields(page);
    await chooseLangue(page, "Anglais");
    await submit(page);

    // Étape 2 : récapitulatif chargé depuis l'abonnement EN_ATTENTE
    const recap = page.getByRole("region", { name: "Récapitulatif de votre abonnement" });
    await expect(recap).toBeVisible();
    await expect(recap.getByText("Abonnement Simple")).toBeVisible();
    await expect(recap.getByText("1 mois", { exact: true })).toBeVisible();
    await expect(recap.getByText("6 h", { exact: true })).toBeVisible();
    await expect(recap.getByText("1 atelier", { exact: true })).toBeVisible();
    await expect(recap.getByText(/60\s000 Ar/).last()).toBeVisible();

    // Données envoyées au format de l'API (Apprenant + Abonnement à la formule)
    expect(registerRequests).toEqual([
      {
        prenom: "Rova Marie",
        nom: "RAKOTO",
        email: "rova@exemple.com",
        mot_de_passe: "Langue2026",
        date_naissance: "2000-05-12",
        langues: ["fr", "en"],
        id_formule: 1,
      },
    ]);
    // Connexion automatique après création du compte
    expect(await page.evaluate(() => window.sessionStorage.getItem("digitheque-auth"))).toContain(ACCESS_TOKEN);

    await page.getByRole("button", { name: "Continuer vers le paiement" }).click();

    // Étape 3 : modes de paiement, aucune donnée bancaire, aucun scénario visible
    await expect(page.getByRole("heading", { name: "Choisissez votre mode de paiement" })).toBeVisible();
    await expect(page.getByRole("radio", { name: /^Espèces/ })).toBeVisible();
    await expect(page.getByRole("radio", { name: /^MVola/ })).toBeVisible();
    await expect(page.getByLabel("Numéro de carte")).toHaveCount(0);
    await expect(page.getByText(/SUCCES|ECHEC|DEMO|simulation/i)).toHaveCount(0);

    await page.getByRole("button", { name: "Payer" }).click();
    await expect(page.getByText("Choisissez un mode de paiement pour continuer.")).toBeVisible();
    expect(paymentRequests).toHaveLength(0);

    await choisirModePaiement(page, "MVola");
    await expect(page.getByRole("radio", { name: /^MVola/ })).toBeChecked();
    await page.getByRole("button", { name: "Payer" }).click();

    // Redirection vers l'espace apprenant avec confirmation visuelle et abonnement actif
    await expect(page).toHaveURL(/\/espace\/apprenant\?paiement=confirme$/);
    await expect(page.getByText(/Votre paiement a été confirmé et votre abonnement est maintenant actif/)).toBeVisible();
    await expect(page.getByText(/FAC\/2026\/00015/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mon abonnement" })).toBeVisible();
    await expect(page.getByText("Formule Simple")).toBeVisible();
    await expect(page.getByText("Actif", { exact: true })).toBeVisible();

    expect(paymentRequests).toHaveLength(1);
    expect(paymentRequests[0]).toMatchObject({ id_formule: 1, mode_paiement: "MVola", scenario: "SUCCES" });
    expect((paymentRequests[0] as Record<string, unknown>).cle_idempotence).toMatch(/^paiement-/);
    expect(paymentRequests[0]).not.toHaveProperty("numero_carte");
  });

  test("reste sur l'écran paiement après un refus et réessaie avec une nouvelle clé", async ({ page }) => {
    await mockApi(page, REGISTER_API, 201, APPRENANT);
    await mockParcoursPaiement(page);
    const paymentRequests: Array<Record<string, unknown>> = [];
    await page.route(PAIEMENT_API, async (route: Route) => {
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS_HEADERS });
      const body = route.request().postDataJSON() as Record<string, unknown>;
      paymentRequests.push(body);
      const refuse = paymentRequests.length === 1;
      await route.fulfill({
        status: 200,
        headers: CORS_HEADERS,
        contentType: "application/json",
        body: JSON.stringify({
          facture: refuse ? { ...FACTURE, statut: "EN_ATTENTE", montant_paye: 0 } : FACTURE,
          paiement: refuse ? { ...PAIEMENT, statut: "ECHOUE" } : PAIEMENT,
          abonnement: abonnement(refuse ? "EN_ATTENTE" : "ACTIF"),
        }),
      });
    });

    await fillRequiredFields(page);
    await submit(page);
    await expect(page.getByRole("heading", { name: "Récapitulatif de votre abonnement" })).toBeVisible();
    await page.getByRole("button", { name: "Continuer vers le paiement" }).click();
    await choisirModePaiement(page, "MVola");

    await page.getByRole("button", { name: "Payer" }).click();
    await expect(page.getByText(/Votre paiement a été refusé/)).toBeVisible();
    await expect(page).toHaveURL(/\/register$/);
    await expect(page.getByRole("radio", { name: /^MVola/ })).toBeChecked();
    await expect(page.getByRole("button", { name: "Payer" })).toBeEnabled();

    await page.getByRole("button", { name: "Payer" }).click();
    await expect(page).toHaveURL(/\/espace\/apprenant\?paiement=confirme$/);
    expect(paymentRequests).toHaveLength(2);
    expect(paymentRequests[1].cle_idempotence).not.toBe(paymentRequests[0].cle_idempotence);
    expect(paymentRequests[1].mode_paiement).toBe("MVola");
  });

  test("affiche un message si l'adresse e-mail est déjà utilisée", async ({ page }) => {
    await mockApi(page, REGISTER_API, 409, { detail: "Email already registered" });

    await fillRequiredFields(page);
    await submit(page);

    await expect(page.getByText("Un compte existe déjà avec cette adresse e-mail.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Créer mon compte" })).toBeEnabled();

    // Le message disparaît dès que l'utilisateur corrige un champ
    await page.getByLabel("Adresse e-mail").fill("autre@exemple.com");
    await expect(page.getByText("Un compte existe déjà avec cette adresse e-mail.")).toBeHidden();
  });

  test("traduit les données refusées par le serveur sans afficher de détail technique", async ({ page }) => {
    await mockApi(page, REGISTER_API, 422, { detail: "La formule choisie n'est plus disponible." });

    await fillRequiredFields(page);
    await submit(page);

    await expect(page.getByText("Les informations saisies sont invalides. Vérifiez le formulaire.")).toBeVisible();
  });
});

test("propose de réessayer si les formules ne se chargent pas", async ({ page }) => {
  let calls = 0;
  await page.route(FORMULES_API, async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS_HEADERS });
    calls += 1;
    // Échoue au 1er appel et à la nouvelle tentative automatique, puis réussit
    if (calls <= 2) return route.fulfill({ status: 500, headers: CORS_HEADERS, body: "" });
    await route.fulfill({ status: 200, headers: CORS_HEADERS, contentType: "application/json", body: JSON.stringify(FORMULES) });
  });
  await page.goto("/register");

  await expect(page.getByText("Impossible de charger les formules.")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.getByRole("radio", { name: /^Simple/ })).toBeVisible();
});

test.describe("Responsive", () => {
  test.beforeEach(async ({ page }) => {
    await mockApi(page, FORMULES_API, 200, FORMULES);
    await page.goto("/register");
    await expect(page.getByRole("radio", { name: /^Simple/ })).toBeVisible();
  });

  test("la page ne défile pas horizontalement", async ({ page }) => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("le visuel latéral n'apparaît que sur grand écran", async ({ page, isMobile }) => {
    const sidePanel = page.getByText("Le meilleur de l'IA et de l'humain");
    if (isMobile) await expect(sidePanel).toBeHidden();
    else await expect(sidePanel).toBeVisible();
  });
});
