import { apiRequest } from "@/lib/api-client";
import { API_MOCK } from "@/lib/env";
import { abonnementMock } from "@/mocks/facturation.mock";
import type { Abonnement } from "@/types/abonnement";
import { ENDPOINTS } from "./endpoints";
import { toAbonnement, type AbonnementDto } from "./abonnement.mapper";

/*
 * Abonnement de l'apprenant connecté. Le backend actuel n'expose pas encore GET /abonnements/me
 * (voir docs/api/contrat-frontend.md, « Incompatibilités backend US177 ») : la route est appelée ici
 * une fois disponible, et simulée quand NEXT_PUBLIC_MODE=demo.
 */
export const httpAbonnementService = {
  /** `idFormule` n'est utile qu'au mock de démonstration ; l'API renvoie l'abonnement du compte connecté. */
  async monAbonnement(_idFormule?: number): Promise<Abonnement> {
    const dto = await apiRequest<AbonnementDto>(ENDPOINTS.abonnements.monAbonnement);
    return toAbonnement(dto);
  },
};

export const abonnementService: typeof httpAbonnementService = API_MOCK
  ? abonnementMock
  : httpAbonnementService;
