import type { Page } from "@playwright/test";
import { handlePreflight, json, loginAs, type UtilisateurDto } from "./session";

/*
 * API simulée des ateliers côté apprenant : liste avec les filtres de GET /ateliers, détail et réservation. Les séances
 * sont placées la semaine prochaine, pour rester à venir quel que soit le jour d'exécution.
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
export const jourUrl = (decalage = 0) => new Date(LUNDI + DECALAGE_CENTRE + decalage * UN_JOUR).toISOString().slice(0, 10);

export function atelierDto(id: number, titre: string, jour: number, heure: number, champs: object = {}) {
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

export const ATELIERS = [
  atelierDto(1, "Small talk", 0, 9),
  atelierDto(2, "Débat", 1, 14, { statut: "COMPLET", places_restantes: 0, niveau: { code: "B2", libelle: "Avancé" } }),
  atelierDto(3, "Cinéma", 2, 10, { statut: "ANNULE", motif_annulation: "Formateur absent", places_restantes: 8 }),
  atelierDto(4, "Conversation", 3, 16, { langue: { code: "fr", libelle: "Français" }, niveau: { code: "A1", libelle: "Débutant" } }),
];

type AtelierDto = (typeof ATELIERS)[number];

interface OptionsApi {
  ateliers?: AtelierDto[];
  /** Réponses 500 à la liste avant de répondre normalement. */
  pannes?: number;
  /** Refus de la réservation ; `effet` met l'atelier dans l'état réel que la fiche relira ensuite. */
  refus?: { status: number; detail: string; code: string; effet?: (atelier: AtelierDto, reserver: () => void) => void };
}

/** Ouvre « Réserver un atelier » sur l'API simulée (copie propre au test) ; renvoie les requêtes de liste reçues. */
export async function ouvrirAteliers(page: Page, query: string, { ateliers = ATELIERS, pannes = 0, refus }: OptionsApi = {}) {
  const db = structuredClone(ateliers);
  const reservations = new Set<number>();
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
    const items = db.filter(
      (a) =>
        a.date_heure >= params.get("a_partir_du")! &&
        (!params.get("code_langue") || a.langue.code === params.get("code_langue")) &&
        (!params.get("code_niveau") || a.niveau.code === params.get("code_niveau")),
    );
    await json(route, 200, { items, total: items.length, page: 1, page_size: Number(params.get("page_size")) });
  });
  await page.route(/\/api\/v1\/reservations\/mes(?:\?.*)?$/, async (route) => {
    if (await handlePreflight(route)) return;
    const items = [...reservations].flatMap((idAtelier) => {
      const atelier = db.find((a) => a.id_atelier === idAtelier);
      return atelier
        ? [
            {
              id_reservation: 40 + idAtelier,
              id_atelier: idAtelier,
              statut: "CONFIRMEE",
              date_reservation: new Date().toISOString(),
              date_annulation: null,
              atelier,
            },
          ]
        : [];
    });
    await json(route, 200, items);
  });
  await page.route(/\/api\/v1\/ateliers\/\d+$/, async (route) => {
    if (await handlePreflight(route)) return;
    const atelier = db.find((a) => a.id_atelier === Number(route.request().url().split("/").pop()))!;
    const inscrit = reservations.has(atelier.id_atelier);
    const raison = inscrit
      ? "DOUBLE_RESERVATION"
      : ({ COMPLET: "ATELIER_COMPLET", ANNULE: "ATELIER_NON_OUVERT" } as Record<string, string>)[atelier.statut] ?? null;
    await json(route, 200, {
      ...atelier,
      ma_reservation: inscrit ? { id_reservation: 40 + atelier.id_atelier, statut: "CONFIRMEE" } : null,
      reservable: raison === null,
      raison_non_reservable: raison,
    });
  });
  await page.route(/\/api\/v1\/ateliers\/\d+\/reservations$/, async (route) => {
    if (await handlePreflight(route)) return;
    const atelier = db.find((a) => a.id_atelier === Number(route.request().url().split("/").at(-2)))!;
    if (refus) {
      refus.effet?.(atelier, () => reservations.add(atelier.id_atelier));
      return json(route, refus.status, { detail: refus.detail, code: refus.code });
    }
    reservations.add(atelier.id_atelier);
    atelier.places_restantes -= 1;
    if (atelier.places_restantes === 0) atelier.statut = "COMPLET";
    await json(route, 201, {
      id_reservation: 40 + atelier.id_atelier,
      id_atelier: atelier.id_atelier,
      statut: "CONFIRMEE",
      date_reservation: new Date().toISOString(),
      date_annulation: null,
      atelier,
    });
  });
  await loginAs(page, APPRENANT);
  await page.goto(`${PAGE_URL}${query}`);
  return requetes;
}
