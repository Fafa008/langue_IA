import { apiRequest } from "@/lib/api-client";
import { API_MOCK } from "@/lib/env";
import { adminFacturesMock } from "@/mocks/admin-facturation.mock";
import type { FactureAdmin, FactureDetail, FacturesAdminFiltres } from "@/types/facturation";
import type { Paginated } from "@/types/pagination";
import { ENDPOINTS } from "./endpoints";
import {
  toFactureAdmin,
  toFactureDetail,
  type FactureAdminDto,
  type FactureDetailDto,
} from "./facturation.mapper";

/* Administration des factures (US179, rôle ADMINISTRATEUR vérifié par le backend). */

interface PageDto<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export const httpAdminFacturesService = {
  /** Liste paginée et filtrée de toutes les factures (statut et période sur la date d'émission). */
  async lister({
    statut,
    dateDebut,
    dateFin,
    page,
    taille,
  }: FacturesAdminFiltres): Promise<Paginated<FactureAdmin>> {
    const dto = await apiRequest<PageDto<FactureAdminDto>>(ENDPOINTS.admin.factures, {
      query: {
        page,
        page_size: taille,
        statut,
        date_debut: dateDebut,
        date_fin: dateFin,
      },
    });
    return {
      items: dto.items.map(toFactureAdmin),
      total: dto.total,
      page: dto.page,
      taille: dto.page_size,
    };
  },

  /** Détail complet d'une facture (lignes, paiements et échéances si présents) ; 404 si inconnue. */
  async detail(idFacture: number): Promise<FactureDetail> {
    const dto = await apiRequest<FactureDetailDto>(ENDPOINTS.admin.facture(idFacture));
    return toFactureDetail(dto);
  },
};

/** Données simulées tant que NEXT_PUBLIC_MODE=demo (voir .env.development). */
export const adminFacturesService: typeof httpAdminFacturesService = API_MOCK
  ? adminFacturesMock
  : httpAdminFacturesService;
