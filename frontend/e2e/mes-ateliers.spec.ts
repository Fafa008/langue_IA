import { expect, test, type Page } from "@playwright/test";
import { handlePreflight, json, loginAs, type UtilisateurDto } from "./support/session";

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

type Statut = "CONFIRMEE" | "ANNULEE";

function reservationDto(id: number, heures: number, statut: Statut = "CONFIRMEE") {
  const debut = new Date(Date.now() + heures * 3_600_000).toISOString();
  return {
    id_reservation: id,
    id_atelier: id,
    statut,
    date_reservation: new Date().toISOString(),
    date_annulation: statut === "ANNULEE" ? new Date().toISOString() : null,
    atelier: {
      id_atelier: id,
      titre: `Atelier ${id}`,
      date_heure: debut,
      fin: new Date(Date.parse(debut) + 90 * 60_000).toISOString(),
      duree: 90,
      salle: "Salle Ivato",
      statut: "OUVERT",
      motif_annulation: null,
      langue: { code: "en", libelle: "Anglais" },
      niveau: { code: "B1", libelle: "Intermédiaire" },
      formateur: { id_user: 12, nom: "RANDRIA", prenom: "Hery" },
    },
  };
}

interface Options {
  refusAnnulation?: boolean;
}

async function ouvrirMesAteliers(page: Page, { refusAnnulation = false }: Options = {}) {
  const reservations = [reservationDto(1, 96), reservationDto(2, 12), reservationDto(3, -48), reservationDto(4, 72, "ANNULEE")];
  const annulations: number[] = [];

  await page.route(/\/api\/v1\/reservations\/mes(?:\?.*)?$/, async (route) => {
    if (await handlePreflight(route)) return;
    const { searchParams } = new URL(route.request().url());
    const resultat =
      searchParams.get("a_venir") === "true"
        ? reservations.filter((reservation) => reservation.statut === "CONFIRMEE" && Date.parse(reservation.atelier.date_heure) > Date.now())
        : reservations;
    await json(route, 200, resultat);
  });

  await page.route(/\/api\/v1\/reservations\/\d+$/, async (route) => {
    if (await handlePreflight(route)) return;
    const id = Number(new URL(route.request().url()).pathname.split("/").at(-1));
    annulations.push(id);
    if (refusAnnulation) {
      const reservation = reservations.find((item) => item.id_reservation === id);
      if (reservation) {
        reservation.atelier.date_heure = new Date(Date.now() + 12 * 3_600_000).toISOString();
        reservation.atelier.fin = new Date(Date.parse(reservation.atelier.date_heure) + 90 * 60_000).toISOString();
      }
      return json(route, 409, {
        detail: "L'annulation n'est plus possible à moins de 24 h du début de l'atelier.",
        code: "DELAI_ANNULATION_DEPASSE",
      });
    }
    const reservation = reservations.find((item) => item.id_reservation === id);
    if (!reservation) return json(route, 404, { detail: "Réservation introuvable." });
    reservation.statut = "ANNULEE";
    reservation.date_annulation = new Date().toISOString();
    await json(route, 200, { reservation, quota_restitue: null });
  });

  await loginAs(page, APPRENANT);
  await page.goto("/espace/apprenant/ateliers");
  return { annulations };
}

const ligne = (page: Page, titre: string) => page.getByRole("row").filter({ hasText: titre });

test.describe("Mes ateliers (apprenant)", () => {
  test("affiche les onglets, les statuts et le délai exact avant la limite d'annulation", async ({ page }) => {
    await ouvrirMesAteliers(page);

    await expect(page.getByRole("tab", { name: "À venir (2)" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Historique (2)" })).toBeVisible();
    await expect(ligne(page, "Atelier 1").getByText("Confirmée")).toBeVisible();
    await expect(ligne(page, "Atelier 1").getByText(/^Annulable jusqu'au /)).toBeVisible();
    await expect(ligne(page, "Atelier 2").getByText("Annulation impossible à moins de 24 h")).toBeVisible();
    await expect(ligne(page, "Atelier 2").getByRole("button", { name: "Annuler" })).toHaveCount(0);

    await page.getByRole("tab", { name: "Historique (2)" }).click();
    await expect(ligne(page, "Atelier 3").getByText("Confirmée")).toBeVisible();
    await expect(ligne(page, "Atelier 4").getByText("Annulée")).toBeVisible();
  });

  test("annule via DELETE et déplace la réservation dans l'historique", async ({ page }) => {
    const { annulations } = await ouvrirMesAteliers(page);

    await ligne(page, "Atelier 1").getByRole("button", { name: "Annuler" }).click();
    const confirmation = page.getByRole("dialog", { name: "Annuler la réservation ?" });
    await confirmation.getByRole("button", { name: "Annuler la réservation" }).click();

    await expect(page.getByText("Réservation annulée.")).toBeVisible();
    await expect(page.getByRole("tab", { name: "À venir (1)" })).toBeVisible();
    await expect(ligne(page, "Atelier 1")).toHaveCount(0);
    expect(annulations).toEqual([1]);

    await page.getByRole("tab", { name: "Historique (3)" }).click();
    await expect(ligne(page, "Atelier 1").getByText("Annulée")).toBeVisible();
  });

  test("affiche le refus 409 si la limite d'annulation est dépassée", async ({ page }) => {
    const { annulations } = await ouvrirMesAteliers(page, { refusAnnulation: true });

    await ligne(page, "Atelier 1").getByRole("button", { name: "Annuler" }).click();
    const confirmation = page.getByRole("dialog", { name: "Annuler la réservation ?" });
    await confirmation.getByRole("button", { name: "Annuler la réservation" }).click();

    await expect(confirmation.getByRole("alert")).toHaveText(
      "L'annulation n'est plus possible à moins de 24 h du début de l'atelier.",
    );
    await expect(ligne(page, "Atelier 1").getByText("Annulation impossible à moins de 24 h")).toBeVisible();
    await expect(ligne(page, "Atelier 1").getByRole("button", { name: "Annuler" })).toHaveCount(0);
    expect(annulations).toEqual([1]);
  });
});
