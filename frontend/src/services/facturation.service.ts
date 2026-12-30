import { apiRequest } from "@/lib/api-client";
import { API_MOCK } from "@/lib/env";
import { facturationMock } from "@/mocks/facturation.mock";
import type {
  Facture,
  FactureDetail,
  ModePaiement,
  PaiementSimulePayload,
  ResultatPaiementSimule,
} from "@/types/facturation";
import { ENDPOINTS } from "./endpoints";
import {
  toFacture,
  toFactureDetail,
  toModePaiement,
  toResultatPaiementSimule,
  type FactureDetailDto,
  type FactureDto,
  type ModePaiementDto,
  type ResultatPaiementSimuleDto,
} from "./facturation.mapper";

/* Modes de paiement, paiement simulé et factures de l'apprenant (US172/US177/US178). */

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

  /** Factures de l'apprenant connecté, de la plus récente à la plus ancienne. */
  async listerFactures(): Promise<Facture[]> {
    const dtos = await apiRequest<FactureDto[]>(ENDPOINTS.factures.liste);
    return dtos.map(toFacture);
  },

  /** Détail d'une facture de l'apprenant connecté (lignes, paiements, échéances si présentes). */
  async detailFacture(idFacture: number): Promise<FactureDetail> {
    const dto = await apiRequest<FactureDetailDto>(ENDPOINTS.factures.detail(idFacture));
    return toFactureDetail(dto);
  },
};

export const facturationService: typeof httpFacturationService = API_MOCK
  ? facturationMock
  : httpFacturationService;
