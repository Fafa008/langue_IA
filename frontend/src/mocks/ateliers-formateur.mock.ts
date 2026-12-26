import { ApiError } from "@/lib/api-client";
import type {
  AteliersFormateur,
  PresenceParticipant,
  StatutPresence,
  StatutPresenceSaisi,
} from "@/types/atelier";
import { ateliersMock } from "./ateliers.mock";
import { delay } from "./delay";

/*
 * Ateliers du formateur de démonstration (id 2 dans les mocks), avec présences conservées en mémoire
 * jusqu'au rechargement, comme les autres données simulées.
 */
const ID_FORMATEUR_DEMO = 2;
const BASE_RESERVATION = 10_000;

const STATUTS_PRESENCE = new Map<number, { statutPresence: StatutPresence; dateSaisiePresence: string }>();

const idReservationDemo = (idAtelier: number, idUser: number) => idAtelier * BASE_RESERVATION + idUser;

async function participants(idAtelier: number): Promise<PresenceParticipant[]> {
  const inscrits = await ateliersMock.inscrits(idAtelier);
  return inscrits.map((personne) => {
    const idReservation = idReservationDemo(idAtelier, personne.idUser);
    const saisie = STATUTS_PRESENCE.get(idReservation);
    return {
      idReservation,
      idUser: personne.idUser,
      nom: personne.nom,
      prenom: personne.prenom,
      statutPresence: saisie?.statutPresence ?? "NON_RENSEIGNE",
      dateSaisiePresence: saisie?.dateSaisiePresence ?? null,
    };
  });
}

export const ateliersFormateurMock = {
  async mesAteliers(): Promise<AteliersFormateur> {
    const { items } = await ateliersMock.lister({ statut: null, codeLangue: null, page: 1, taille: 1000 });
    const siens = items.filter((a) => a.formateur.idUser === ID_FORMATEUR_DEMO);
    const maintenant = Date.now();
    const debut = (a: { dateHeure: string }) => Date.parse(a.dateHeure);
    return {
      aVenir: siens.filter((a) => debut(a) > maintenant).sort((a, b) => debut(a) - debut(b)),
      passes: siens.filter((a) => debut(a) <= maintenant).sort((a, b) => debut(b) - debut(a)),
    };
  },

  async presences(idAtelier: number): Promise<PresenceParticipant[]> {
    await delay(250);
    return participants(idAtelier);
  },

  async enregistrerPresence(
    idAtelier: number,
    idReservation: number,
    statutPresence: StatutPresenceSaisi,
  ): Promise<PresenceParticipant> {
    await delay(250);
    const participant = (await participants(idAtelier)).find((p) => p.idReservation === idReservation);
    if (!participant) {
      throw new ApiError(404, "Réservation introuvable.", "Réservation introuvable.");
    }
    const saisie = { statutPresence, dateSaisiePresence: new Date().toISOString() };
    STATUTS_PRESENCE.set(idReservation, saisie);
    return { ...participant, ...saisie };
  },
};
