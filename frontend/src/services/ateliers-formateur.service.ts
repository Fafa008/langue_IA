import { apiRequest } from "@/lib/api-client";
import { API_MOCK } from "@/lib/env";
import { ateliersFormateurMock } from "@/mocks/ateliers-formateur.mock";
import type { AteliersFormateur, PresenceParticipant, StatutPresenceSaisi } from "@/types/atelier";
import {
  toAteliersFormateur,
  toPresenceParticipant,
  type AteliersFormateurDto,
  type PresenceParticipantDto,
} from "./atelier.mapper";
import { ENDPOINTS } from "./endpoints";

/*
 * Ateliers du formateur connecté (rôle FORMATEUR) : il ne voit que ceux qu'il anime.
 * Présences (US65) : lecture par le formateur responsable ou l'administrateur, écriture par le formateur seul.
 */

export const httpAteliersFormateurService = {
  async mesAteliers(): Promise<AteliersFormateur> {
    return toAteliersFormateur(await apiRequest<AteliersFormateurDto>(ENDPOINTS.ateliers.duFormateur));
  },

  /** Participants confirmés avec leur présence ; NON_RENSEIGNE sans saisie enregistrée. */
  async presences(idAtelier: number): Promise<PresenceParticipant[]> {
    const dto = await apiRequest<PresenceParticipantDto[]>(ENDPOINTS.ateliers.presences(idAtelier));
    return dto.map(toPresenceParticipant);
  },

  /** Enregistre ou modifie la présence d'une réservation confirmée (formateur responsable seulement). */
  async enregistrerPresence(
    idAtelier: number,
    idReservation: number,
    statutPresence: StatutPresenceSaisi,
  ): Promise<PresenceParticipant> {
    return toPresenceParticipant(
      await apiRequest<PresenceParticipantDto>(ENDPOINTS.ateliers.presence(idAtelier, idReservation), {
        method: "PUT",
        body: { statut_presence: statutPresence },
      }),
    );
  },
};

/** Données simulées tant que NEXT_PUBLIC_MODE=demo (voir .env.development). */
export const ateliersFormateurService: typeof httpAteliersFormateurService = API_MOCK
  ? ateliersFormateurMock
  : httpAteliersFormateurService;
