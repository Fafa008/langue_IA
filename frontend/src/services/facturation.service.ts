import { apiRequest } from "@/lib/api-client";
import { API_MOCK } from "@/lib/env";
import { facturationMock } from "@/mocks/facturation.mock";
import type { ModePaiement, PaiementSimulePayload, ResultatPaiementSimule } from "@/types/facturation";
import { ENDPOINTS } from "./endpoints";
import {
  toModePaiement,
  toResultatPaiementSimule,
  type ModePaiementDto,
  type ResultatPaiementSimuleDto,
} from "./facturation.mapper";

/* Modes de paiement et paiement simulé d'un abonnement en attente (US172/US177). */

/** Toujours SUCCES depuis l'interface : aucun sélecteur de scénario n'est exposé à l'apprenant. */
const SCENARIO_INTERFACE = "SUCCES";

export const httpFacturationService = {
  /** Modes de paiement actifs, filtrés côté backend (seuls les actifs doivent être renvoyés). */
  async listerModesPaiement(): Promise<ModePaiement[]> {
    const dtos = await apiRequest<ModePaiementDto[]>(ENDPOINTS.modesPaiement);
    return dtos.filter((dto) => dto.est_actif !== false).map(toModePaiement);
  },

  async payerSimule({
    idAbonnement,
    idFormule,
    cleIdempotence,
    modePaiement,
  }: PaiementSimulePayload): Promise<ResultatPaiementSimule> {
    const dto = await apiRequest<ResultatPaiementSimuleDto>(ENDPOINTS.abonnements.paiementSimule(idAbonnement), {
      method: "POST",
      body: {
        id_formule: idFormule,
        cle_idempotence: cleIdempotence,
        mode_paiement: modePaiement,
        scenario: SCENARIO_INTERFACE,
      },
    });
    return toResultatPaiementSimule(dto);
  },
};

export const facturationService: typeof httpFacturationService = API_MOCK
  ? facturationMock
  : httpFacturationService;
