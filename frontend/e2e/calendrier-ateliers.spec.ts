import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { atelierDto, jourUrl, ouvrirAteliers } from "./support/ateliers";

/*
 * Planning des ateliers de l'apprenant (US61) : cartes en vue liste, semaine et mois.
 * L'API est simulée (support/ateliers.ts).
 */

const periode = (page: Page) => page.getByRole("region", { name: "Ateliers de la période" });
const carte = (page: Page, titre: string) => page.getByRole("heading", { name: titre, exact: true }).locator("xpath=ancestor::article");

test.describe("Planning des ateliers (apprenant)", () => {
  test("semaine : les ateliers de la période sont présentés en cartes", async ({ page }) => {
    await ouvrirAteliers(page, `?vue=semaine&date=${jourUrl()}`);
    const smallTalk = carte(page, "Small talk");
    await expect(smallTalk).toContainText("09:00:00 – 10:30:00 · 90 min");
    await expect(smallTalk).toContainText("Anglais");
    await expect(smallTalk).toContainText("B1");
    await expect(smallTalk).toContainText("Hery RANDRIA");
    await expect(smallTalk.getByRole("button", { name: "Détails Small talk" })).toBeEnabled();
    await expect(smallTalk.getByRole("button", { name: "Réserver Small talk" })).toBeEnabled();

    await smallTalk.getByRole("button", { name: "Détails Small talk" }).click();
    const detail = page.getByRole("dialog", { name: "Détail de l'atelier" });
    await expect(detail.getByRole("button", { name: "Réserver ma place" })).toBeVisible();
  });

  test("mois : cartes complètes et annulées, détail toujours accessible", async ({ page }) => {
    const ateliers = [
      atelierDto(2, "Débat", 2, 14, { statut: "COMPLET", places_restantes: 0 }),
      atelierDto(3, "Cinéma", 2, 10, { statut: "ANNULE", motif_annulation: "Formateur absent" }),
    ];
    await ouvrirAteliers(page, `?vue=mois&date=${jourUrl(2)}`, { ateliers });
    await expect(carte(page, "Débat").getByRole("button", { name: "Complet Débat" })).toBeDisabled();
    const cinema = carte(page, "Cinéma");
    await expect(cinema.getByRole("button", { name: "Annulé Cinéma" })).toBeDisabled();
    await cinema.getByRole("button", { name: "Détails Cinéma" }).click();
    const detail = page.getByRole("dialog", { name: "Détail de l'atelier" });
    await expect(detail.getByText("Motif : Formateur absent")).toBeVisible();
    await expect(detail.getByRole("button", { name: "Réserver ma place" })).toHaveCount(0);
  });

  test("filtres langue, niveau, recherche et date : cartes mises à jour dans chaque vue", async ({ page }) => {
    const requetes = await ouvrirAteliers(page, `?vue=semaine&date=${jourUrl()}`);
    await expect(carte(page, "Conversation")).toBeVisible();
    await page.getByRole("searchbox", { name: "Rechercher un atelier" }).fill("Small talk");
    await expect(carte(page, "Small talk")).toBeVisible();
    await expect(carte(page, "Conversation")).toHaveCount(0);
    await page.getByRole("searchbox", { name: "Rechercher un atelier" }).fill("");

    await page.getByLabel("Filtrer par langue").selectOption("en");
    await expect(carte(page, "Conversation")).toHaveCount(0);
    await page.getByLabel("Filtrer par niveau requis").selectOption("B2");
    await expect(carte(page, "Small talk")).toHaveCount(0);
    await expect(carte(page, "Débat")).toBeVisible();
    expect(requetes.at(-1)!.get("code_langue")).toBe("en");
    expect(requetes.at(-1)!.get("code_niveau")).toBe("B2");

    await page.getByRole("button", { name: "Liste" }).click();
    const liste = page.getByRole("region", { name: "Ateliers proposés" });
    await expect(liste.getByText("Débat")).toBeVisible();
    await expect(liste.getByText("Small talk")).toHaveCount(0);
    await page.getByLabel("Filtrer par date").fill(jourUrl(2));
    await expect(liste.getByText("Aucun atelier à venir ne correspond à ces filtres.")).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`langue=en&niveau=B2&date=${jourUrl(2)}`));
  });

  test("navigation de période : cartes du mois suivant, puis retour à aujourd'hui", async ({ page }) => {
    await ouvrirAteliers(page, `?vue=mois&date=${jourUrl()}`);
    await expect(carte(page, "Small talk")).toBeVisible();
    await page.getByRole("button", { name: "Mois suivant" }).click();
    await page.getByRole("button", { name: "Mois suivant" }).click();
    await expect(periode(page).getByText("Aucun atelier à venir sur cette période.")).toBeVisible();
    await page.getByRole("button", { name: "Aujourd'hui" }).click();
    await expect(page.getByRole("button", { name: "Mois précédent" })).toBeDisabled();
  });

  test("erreur du serveur : message, navigation possible et nouvel essai", async ({ page }) => {
    await ouvrirAteliers(page, `?vue=semaine&date=${jourUrl()}`, { pannes: 2 });
    await expect(periode(page).getByRole("alert")).toBeVisible();
    await expect(page.getByRole("button", { name: "Semaine suivante" })).toBeEnabled();
    await page.getByRole("button", { name: "Réessayer" }).click();
    await expect(carte(page, "Small talk")).toBeVisible();
  });

  for (const vue of ["semaine", "mois"]) {
    test(`vue ${vue} : cartes accessibles et sans débordement horizontal`, async ({ page }) => {
      await ouvrirAteliers(page, `?vue=${vue}&date=${jourUrl()}`);
      await expect(carte(page, "Small talk")).toBeVisible();
      const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(debordement).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(violations).toEqual([]);
    });
  }
});
