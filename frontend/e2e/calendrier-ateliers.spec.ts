import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { handlePreflight, json, loginAs, type UtilisateurDto } from "./support/session";

/*
 * Calendrier des ateliers de l'apprenant (US61) : vues semaine et mois, liste, filtres et états d'interface.
 * L'API est simulée avec les mêmes filtres que GET /ateliers. Les séances sont placées la semaine prochaine, pour
 * rester à venir quel que soit le jour d'exécution.
 */

const PAGE_URL = "/espace/apprenant/ateliers/reserver";
const UN_JOUR = 86_400_000;
const DECALAGE_CENTRE = 3 * 3_600_000;

const APPRENANT: UtilisateurDto = {
  id_user: 1,
  nom: "RAKOTO",
  prenom: "Rova",
  email: "rova@exemple.com",
  telephone: null,
  role: "APPRENANT",
  statut: "ACTIF",
  date_inscription: "2026-10-07T10:00:00Z",
};

/** Lundi de la semaine prochaine, minuit au centre. */
function lundiProchain(): number {
  const local = new Date(Date.now() + DECALAGE_CENTRE);
  const minuit = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return minuit + (7 - ((local.getUTCDay() + 6) % 7)) * UN_JOUR - DECALAGE_CENTRE;
}

const LUNDI = lundiProchain();
/** Jour de la semaine prochaine au format de l'URL. */
const jourUrl = (decalage = 0) => new Date(LUNDI + DECALAGE_CENTRE + decalage * UN_JOUR).toISOString().slice(0, 10);

function atelierDto(id: number, titre: string, jour: number, heure: number, champs: object = {}) {
  const debut = LUNDI + jour * UN_JOUR + heure * 3_600_000;
  return {
    id_atelier: id,
    titre,
    description: "Conversation guidée.",
    date_heure: new Date(debut).toISOString(),
    fin: new Date(debut + 90 * 60_000).toISOString(),
    duree: 90,
    salle: "Salle Ivato",
    statut: "OUVERT",
    motif_annulation: null,
    capacite_max: 8,
    places_restantes: 5,
    langue: { code: "en", libelle: "Anglais" },
    niveau: { code: "B1", libelle: "Intermédiaire" },
    formateur: { id_user: 12, nom: "RANDRIA", prenom: "Hery" },
    ...champs,
  };
}

const ATELIERS = [
  atelierDto(1, "Small talk", 0, 9),
  atelierDto(2, "Débat", 1, 14, { statut: "COMPLET", places_restantes: 0, niveau: { code: "B2", libelle: "Avancé" } }),
  atelierDto(3, "Cinéma", 2, 10, { statut: "ANNULE", motif_annulation: "Formateur absent", places_restantes: 8 }),
  atelierDto(4, "Conversation", 3, 16, { langue: { code: "fr", libelle: "Français" }, niveau: { code: "A1", libelle: "Débutant" } }),
];

interface OptionsApi {
  ateliers?: typeof ATELIERS;
  /** Réponses 500 avant de répondre normalement. */
  pannes?: number;
}

/** Simule les langues, GET /ateliers (filtres compris) et le détail ; renvoie les requêtes de liste reçues. */
async function ouvrir(page: Page, query: string, { ateliers = ATELIERS, pannes = 0 }: OptionsApi = {}) {
  const requetes: URLSearchParams[] = [];
  let restantes = pannes;
  await page.route("**/api/v1/diagnostic/langues", async (route) => {
    if (await handlePreflight(route)) return;
    const langue = (code: string, libelle: string) => ({
      code,
      libelle,
      cadre: "CECRL",
      niveaux: ["A1", "A2", "B1", "B2"],
      nombre_questions: 20,
      disponible: true,
    });
    await json(route, 200, [langue("en", "Anglais"), langue("fr", "Français")]);
  });
  await page.route(/\/api\/v1\/ateliers\?/, async (route) => {
    if (await handlePreflight(route)) return;
    const params = new URL(route.request().url()).searchParams;
    requetes.push(params);
    if (restantes > 0) {
      restantes -= 1;
      return json(route, 500, { detail: "Erreur interne" });
    }
    const items = ateliers.filter(
      (a) =>
        a.date_heure >= params.get("a_partir_du")! &&
        (!params.get("code_langue") || a.langue.code === params.get("code_langue")) &&
        (!params.get("code_niveau") || a.niveau.code === params.get("code_niveau")),
    );
    await json(route, 200, { items, total: items.length, page: 1, page_size: Number(params.get("page_size")) });
  });
  await page.route(/\/api\/v1\/ateliers\/\d+$/, async (route) => {
    if (await handlePreflight(route)) return;
    const id = Number(route.request().url().split("/").pop());
    const atelier = ateliers.find((a) => a.id_atelier === id)!;
    const raison = { OUVERT: null, COMPLET: "ATELIER_COMPLET", ANNULE: "ATELIER_NON_OUVERT" }[atelier.statut] ?? null;
    await json(route, 200, { ...atelier, ma_reservation: null, reservable: raison === null, raison_non_reservable: raison });
  });
  await loginAs(page, APPRENANT);
  await page.goto(`${PAGE_URL}${query}`);
  return requetes;
}

const calendrier = (page: Page) => page.getByRole("region", { name: "Calendrier des ateliers" });
const seance = (page: Page, titre: string) => calendrier(page).getByRole("button", { name: new RegExp(titre) });

test.describe("Calendrier des ateliers (apprenant)", () => {
  test("semaine : séances avec titre, langue, niveau, durée et formateur ; détail au clic", async ({ page }) => {
    await ouvrir(page, `?vue=semaine&date=${jourUrl()}`);
    const smallTalk = seance(page, "Small talk");
    await expect(smallTalk).toContainText("09:00 – 10:30 (90 min)");
    await expect(smallTalk).toContainText("Anglais · B1");
    await expect(smallTalk).toContainText("Hery RANDRIA");

    await smallTalk.click();
    const detail = page.getByRole("dialog", { name: "Détail de l'atelier" });
    await expect(detail.getByRole("button", { name: "Réserver ma place" })).toBeVisible();
  });

  test("complet et annulé : badges distincts, motif d'annulation dans le détail", async ({ page }) => {
    await ouvrir(page, `?vue=semaine&date=${jourUrl()}`);
    await expect(seance(page, "Débat").getByText("Complet")).toBeVisible();
    await expect(seance(page, "Cinéma").getByText("Annulé")).toBeVisible();
    await seance(page, "Cinéma").click();
    const detail = page.getByRole("dialog", { name: "Détail de l'atelier" });
    await expect(detail.getByText("Motif : Formateur absent")).toBeVisible();
    await expect(detail.getByRole("button", { name: "Réserver ma place" })).toHaveCount(0);
  });

  test("filtres langue, niveau et date : envoyés à l'API et gardés d'une vue à l'autre", async ({ page }) => {
    const requetes = await ouvrir(page, `?vue=semaine&date=${jourUrl()}`);
    await expect(seance(page, "Conversation")).toBeVisible();
    await page.getByLabel("Filtrer par langue").selectOption("en");
    await expect(seance(page, "Conversation")).toHaveCount(0);
    await page.getByLabel("Filtrer par niveau requis").selectOption("B2");
    await expect(seance(page, "Small talk")).toHaveCount(0);
    await expect(seance(page, "Débat")).toBeVisible();
    expect(requetes.at(-1)!.get("code_langue")).toBe("en");
    expect(requetes.at(-1)!.get("code_niveau")).toBe("B2");

    await page.getByRole("button", { name: "Liste" }).click();
    const liste = page.getByRole("region", { name: "Ateliers proposés" });
    await expect(liste.getByText("Débat")).toBeVisible();
    await expect(liste.getByText("Small talk")).toHaveCount(0);
    // Mercredi : l'atelier du mardi n'est plus dans la liste
    await page.getByLabel("Filtrer par date").fill(jourUrl(2));
    await expect(liste.getByText("Aucun atelier à venir ne correspond à ces filtres.")).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`langue=en&niveau=B2&date=${jourUrl(2)}`));
  });

  test("mois et navigation : mois suivant sans séance, puis retour à aujourd'hui", async ({ page }) => {
    await ouvrir(page, `?vue=mois&date=${jourUrl()}`);
    await expect(seance(page, "Small talk")).toBeVisible();
    await page.getByRole("button", { name: "Mois suivant" }).click();
    await page.getByRole("button", { name: "Mois suivant" }).click();
    await expect(calendrier(page).getByText("Aucun atelier à venir sur cette période.")).toBeVisible();
    await page.getByRole("button", { name: "Aujourd'hui" }).click();
    await expect(page.getByRole("button", { name: "Mois précédent" })).toBeDisabled();
  });

  test("erreur du serveur : message, navigation possible et nouvel essai", async ({ page }) => {
    // Une relance automatique a lieu : deux pannes de suite pour voir l'erreur
    await ouvrir(page, `?vue=semaine&date=${jourUrl()}`, { pannes: 2 });
    await expect(calendrier(page).getByRole("alert")).toBeVisible();
    await expect(page.getByRole("button", { name: "Semaine suivante" })).toBeEnabled();
    await page.getByRole("button", { name: "Réessayer" }).click();
    await expect(seance(page, "Small talk")).toBeVisible();
  });

  for (const vue of ["semaine", "mois"]) {
    test(`vue ${vue} : accessible et sans débordement horizontal`, async ({ page }) => {
      await ouvrir(page, `?vue=${vue}&date=${jourUrl()}`);
      await expect(seance(page, "Small talk")).toBeVisible();
      const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(debordement).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(violations).toEqual([]);
    });
  }
});
