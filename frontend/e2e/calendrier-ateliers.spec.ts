import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { jourUrl, ouvrirAteliers } from "./support/ateliers";

/*
 * Calendrier des ateliers de l'apprenant (US61) : vues semaine et mois, liste, filtres et états d'interface.
 * L'API est simulée (support/ateliers.ts).
 */

const calendrier = (page: Page) => page.getByRole("region", { name: "Calendrier des ateliers" });
const seance = (page: Page, titre: string) => calendrier(page).getByRole("button", { name: new RegExp(titre) });

test.describe("Calendrier des ateliers (apprenant)", () => {
  test("semaine : séances avec titre, langue, niveau, durée et formateur ; détail au clic", async ({ page }) => {
    await ouvrirAteliers(page, `?vue=semaine&date=${jourUrl()}`);
    const smallTalk = seance(page, "Small talk");
    await expect(smallTalk).toContainText("09:00 – 10:30 (90 min)");
    await expect(smallTalk).toContainText("Anglais · B1");
    await expect(smallTalk).toContainText("Hery RANDRIA");

    await smallTalk.click();
    const detail = page.getByRole("dialog", { name: "Détail de l'atelier" });
    await expect(detail.getByRole("button", { name: "Réserver ma place" })).toBeVisible();
  });

  test("complet et annulé : badges distincts, motif d'annulation dans le détail", async ({ page }) => {
    await ouvrirAteliers(page, `?vue=semaine&date=${jourUrl()}`);
    await expect(seance(page, "Débat").getByText("Complet")).toBeVisible();
    await expect(seance(page, "Cinéma").getByText("Annulé")).toBeVisible();
    await seance(page, "Cinéma").click();
    const detail = page.getByRole("dialog", { name: "Détail de l'atelier" });
    await expect(detail.getByText("Motif : Formateur absent")).toBeVisible();
    await expect(detail.getByRole("button", { name: "Réserver ma place" })).toHaveCount(0);
  });

  test("filtres langue, niveau et date : envoyés à l'API et gardés d'une vue à l'autre", async ({ page }) => {
    const requetes = await ouvrirAteliers(page, `?vue=semaine&date=${jourUrl()}`);
    await expect(seance(page, "Conversation")).toBeVisible();
    await page.getByRole("searchbox", { name: "Rechercher un atelier" }).fill("Small talk");
    await expect(seance(page, "Small talk")).toBeVisible();
    await expect(seance(page, "Conversation")).toHaveCount(0);
    await page.getByRole("searchbox", { name: "Rechercher un atelier" }).fill("");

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
    await ouvrirAteliers(page, `?vue=mois&date=${jourUrl()}`);
    await expect(seance(page, "Small talk")).toBeVisible();
    await page.getByRole("button", { name: "Mois suivant" }).click();
    await page.getByRole("button", { name: "Mois suivant" }).click();
    await expect(calendrier(page).getByText("Aucun atelier à venir sur cette période.")).toBeVisible();
    await page.getByRole("button", { name: "Aujourd'hui" }).click();
    await expect(page.getByRole("button", { name: "Mois précédent" })).toBeDisabled();
  });

  test("erreur du serveur : message, navigation possible et nouvel essai", async ({ page }) => {
    // Une relance automatique a lieu : deux pannes de suite pour voir l'erreur
    await ouvrirAteliers(page, `?vue=semaine&date=${jourUrl()}`, { pannes: 2 });
    await expect(calendrier(page).getByRole("alert")).toBeVisible();
    await expect(page.getByRole("button", { name: "Semaine suivante" })).toBeEnabled();
    await page.getByRole("button", { name: "Réessayer" }).click();
    await expect(seance(page, "Small talk")).toBeVisible();
  });

  for (const vue of ["semaine", "mois"]) {
    test(`vue ${vue} : accessible et sans débordement horizontal`, async ({ page }) => {
      await ouvrirAteliers(page, `?vue=${vue}&date=${jourUrl()}`);
      await expect(seance(page, "Small talk")).toBeVisible();
      const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(debordement).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(violations).toEqual([]);
    });
  }
});
