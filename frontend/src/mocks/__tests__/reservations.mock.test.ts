import { jourDuCentre } from "@/lib/calendrier";
import { ateliersMock } from "@/mocks/ateliers.mock";
import {
  abonnementDemoCourant,
  consommerQuotaAtelierDemo,
  reinitialiserFacturationMock,
} from "@/mocks/facturation.mock";
import { reinitialiserReservationsMock, reservationsMock } from "@/mocks/reservations.mock";

/*
 * Apprenant simulé : B1 en français, B2 en anglais, aucun test en mandarin ni en italien.
 * Ateliers du mock d'administration : 1 (fr A1, 8/10), 3 (zh HSK 1), 4 (fr B2), 6 (en A2, vide).
 */
const TOUS = { codeLangue: null, codeNiveau: null, aPartirDu: null, page: 1, taille: 50 };

describe("reservationsMock", () => {
  it("catalogue : ateliers à venir avec leur statut, filtrables par niveau", async () => {
    const { items } = await reservationsMock.catalogue(TOUS);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((a) => Date.parse(a.dateHeure) > Date.now())).toBe(true);
    expect(new Set(items.map((a) => a.statut))).toEqual(new Set(["OUVERT", "COMPLET", "ANNULE"]));
    const a2 = await reservationsMock.catalogue({ ...TOUS, codeNiveau: "A2" });
    expect(a2.items.every((a) => a.niveau.code === "A2")).toBe(true);
  });

  it("calendrier : séances de la période seulement", async () => {
    const { items } = await reservationsMock.catalogue(TOUS);
    const jour = jourDuCentre(items[0].dateHeure);
    const seances = await reservationsMock.calendrier({ codeLangue: null, codeNiveau: null, premierJour: jour, dernierJour: jour });
    expect(seances.length).toBeGreaterThan(0);
    expect(seances.every((a) => jourDuCentre(a.dateHeure) === jour)).toBe(true);
  });

  it("détail : raison de non-réservation selon le niveau", async () => {
    await expect(reservationsMock.detail(3)).resolves.toMatchObject({ reservable: false, raisonNonReservable: "NIVEAU_INCONNU" });
    await expect(reservationsMock.detail(4)).resolves.toMatchObject({ reservable: false, raisonNonReservable: "NIVEAU_INSUFFISANT" });
    await expect(reservationsMock.detail(6)).resolves.toMatchObject({ reservable: true, raisonNonReservable: null, maReservation: null });
  });

  it("réserve en consommant le quota, refuse le doublon, met les places à jour puis annule en restituant le quota", async () => {
    const avant = abonnementDemoCourant().ateliersConsommes ?? 0;
    const reservation = await reservationsMock.reserver(6);
    expect(abonnementDemoCourant().ateliersConsommes).toBe(avant + 1);
    expect(reservation).toMatchObject({ statut: "CONFIRMEE", atelier: { idAtelier: 6, formateur: { nom: "RAKOTO" } } });
    await expect(reservationsMock.reserver(6)).rejects.toMatchObject({ status: 409, detail: "Vous avez déjà réservé cet atelier." });
    const detail = await reservationsMock.detail(6);
    expect(detail).toMatchObject({ inscrits: 1, maReservation: { idReservation: reservation.idReservation }, raisonNonReservable: "DOUBLE_RESERVATION" });

    const aVenir = await reservationsMock.mesReservations({ aVenir: true, limite: 20 });
    expect(aVenir.map((r) => r.idAtelier)).toContain(6);

    const annulation = await reservationsMock.annuler(reservation.idReservation);
    expect(annulation).toMatchObject({ quotaRestitue: true, reservation: { statut: "ANNULEE" } });
    expect(abonnementDemoCourant().ateliersConsommes).toBe(avant);
    expect((await reservationsMock.detail(6)).inscrits).toBe(0);
    await expect(reservationsMock.annuler(reservation.idReservation)).rejects.toMatchObject({ status: 409 });

    const historique = await reservationsMock.mesReservations({ aVenir: false, limite: 20 });
    expect(historique.find((r) => r.idReservation === reservation.idReservation)?.statut).toBe("ANNULEE");
  });

  it("une réservation sur un atelier annulé par l'administration devient annulée", async () => {
    const reservation = await reservationsMock.reserver(1);
    await ateliersMock.annuler(1, "Formateur absent");
    const historique = await reservationsMock.mesReservations({ aVenir: false, limite: 20 });
    expect(historique.find((r) => r.idReservation === reservation.idReservation)).toMatchObject({
      statut: "ANNULEE",
      atelier: { statut: "ANNULE" },
    });
  });

  it("réservation introuvable (404)", async () => {
    await expect(reservationsMock.annuler(999)).rejects.toMatchObject({ status: 404 });
  });

  it("quota d'ateliers épuisé : refuse avec le message de lib/reservation, sans consommer davantage", async () => {
    reinitialiserReservationsMock();
    reinitialiserFacturationMock();
    for (let i = 0; i < abonnementDemoCourant().quotaAteliers; i += 1) consommerQuotaAtelierDemo();
    const consommesAvant = abonnementDemoCourant().ateliersConsommes;

    await expect(reservationsMock.reserver(6)).rejects.toMatchObject({
      status: 422,
      detail: "Vous avez utilisé tous les ateliers inclus dans votre abonnement.",
    });
    expect(abonnementDemoCourant().ateliersConsommes).toBe(consommesAvant);
    expect((await reservationsMock.detail(6)).raisonNonReservable).toBe("QUOTA_EPUISE");
  });

  it("abonnement inactif : refuse la réservation avec le message de lib/reservation", async () => {
    reinitialiserReservationsMock();
    reinitialiserFacturationMock();
    const abonnement = abonnementDemoCourant();
    abonnement.statut = "SUSPENDU";

    await expect(reservationsMock.reserver(6)).rejects.toMatchObject({
      status: 422,
      detail: "Vous n'avez pas d'abonnement actif.",
    });
    expect(abonnement.ateliersConsommes).toBe(0);
  });
});
