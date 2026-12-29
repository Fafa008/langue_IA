import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { atelierDto, jourUrl, ouvrirAteliers } from "./support/ateliers";

/*
 * Réservation d'un atelier par l'apprenant (US62) : fiche avec les places restantes, réservation, conflits 409.
 * L'API est simulée (support/ateliers.ts). Pas de liste d'attente : un atelier complet n'est pas réservable (D-AT-2).
 */

const fiche = (page: Page) => page.getByRole("dialog", { name: "Détail de l'atelier" });
/** Valeur d'une ligne de la fiche, par son libellé. */
const valeur = (page: Page, terme: string) =>
  fiche(page).locator("dl > div").filter({ has: page.getByText(terme, { exact: true }) }).locator("dd");
const reserver = (page: Page) => fiche(page).getByRole("button", { name: "Réserver ma place" });

/** Ouvre la fiche d'un atelier depuis la liste. */
async function ouvrirFiche(page: Page, titre: string, action: "Détails" | "Réserver" = "Détails") {
  const carte = page.locator("article").filter({ hasText: titre });
  await carte.getByRole("button", { name: `${action} ${titre}` }).click();
  await expect(fiche(page).getByRole("heading", { name: titre })).toBeVisible();
}

test.describe("Réservation d'un atelier (apprenant)", () => {
  test("fiche complète, puis place réservée et places décrémentées partout", async ({ page }) => {
    await ouvrirAteliers(page, "");
    await ouvrirFiche(page, "Small talk");
    await expect(valeur(page, "Date")).not.toBeEmpty();
    await expect(valeur(page, "Horaire")).toContainText("09:00:00 – 10:30:00");
    await expect(valeur(page, "Durée")).toHaveText("90 min");
    await expect(valeur(page, "Lieu")).toHaveText("Salle Ivato");
    await expect(valeur(page, "Formateur")).toHaveText("Hery RANDRIA");
    await expect(valeur(page, "Places restantes")).toHaveText("5 sur 8");
    const { violations } = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(violations).toEqual([]);

    await reserver(page).click();
    await expect(page.getByText(/Votre place est réservée : « Small talk »/)).toBeVisible();
    await expect(valeur(page, "Places restantes")).toHaveText("4 sur 8");
    await expect(fiche(page).getByText("Confirmée")).toBeVisible();
    await expect(reserver(page)).toHaveCount(0);
    const carte = page.locator("article").filter({ hasText: "Small talk" });
    await expect(carte).toContainText("4/8 places");
    await expect(carte.getByRole("button", { name: "Déjà réservé Small talk" })).toBeDisabled();
  });

  test("depuis la vue Semaine : la dernière place réservée rend l'atelier complet", async ({ page }) => {
    await ouvrirAteliers(page, `?vue=semaine&date=${jourUrl()}`, { ateliers: [atelierDto(1, "Small talk", 0, 9, { places_restantes: 1 })] });
    const carte = page.locator("article").filter({ hasText: "Small talk" });
    await carte.getByRole("button", { name: "Réserver Small talk" }).click();
    await expect(valeur(page, "Places restantes")).toHaveText("1 sur 8");
    await reserver(page).click();
    await expect(valeur(page, "Places restantes")).toHaveText("0 sur 8");
    await expect(carte.getByText("Complet", { exact: true }).first()).toBeVisible();
    await expect(carte.getByRole("button", { name: "Déjà réservé Small talk" })).toBeDisabled();
  });

  test("409 atelier complet : message explicite et fiche rafraîchie, sans bouton", async ({ page }) => {
    await ouvrirAteliers(page, "", {
      refus: {
        status: 409,
        detail: "Cet atelier est complet.",
        code: "ATELIER_COMPLET",
        effet: (atelier) => Object.assign(atelier, { statut: "COMPLET", places_restantes: 0 }),
      },
    });
    await ouvrirFiche(page, "Small talk");
    await reserver(page).click();
    await expect(fiche(page).getByRole("alert")).toHaveText("Cet atelier est complet.");
    await expect(valeur(page, "Places restantes")).toHaveText("0 sur 8");
    await expect(reserver(page)).toHaveCount(0);
    // La raison n'est pas répétée sous le message, et la liste est à jour
    await expect(fiche(page).getByText("Cet atelier est complet.")).toHaveCount(1);
    await expect(page.locator("article").filter({ hasText: "Small talk" })).toContainText("Complet");
  });

  test("409 déjà inscrit (autre onglet) : message et réservation existante affichée", async ({ page }) => {
    await ouvrirAteliers(page, "", {
      refus: {
        status: 409,
        detail: "Vous avez déjà réservé cet atelier.",
        code: "DOUBLE_RESERVATION",
        effet: (atelier, inscrire) => {
          inscrire();
          atelier.places_restantes -= 1;
        },
      },
    });
    await ouvrirFiche(page, "Small talk");
    await reserver(page).click();
    await expect(fiche(page).getByRole("alert")).toHaveText("Vous avez déjà réservé cet atelier.");
    await expect(fiche(page).getByText("Confirmée")).toBeVisible();
    await expect(valeur(page, "Places restantes")).toHaveText("4 sur 8");
  });

  test("atelier déjà complet : raison affichée, ni réservation ni liste d'attente", async ({ page }) => {
    await ouvrirAteliers(page, "");
    await ouvrirFiche(page, "Débat");
    await expect(fiche(page).getByText("Cet atelier est complet.")).toBeVisible();
    await expect(valeur(page, "Places restantes")).toHaveText("0 sur 8");
    await expect(reserver(page)).toHaveCount(0);
  });
});
