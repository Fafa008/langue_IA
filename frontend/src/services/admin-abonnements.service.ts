import { apiRequest } from "@/lib/api-client";
import { API_MOCK } from "@/lib/env";
import { adminAbonnementsMock } from "@/mocks/admin-facturation.mock";
import type { AbonnementAdmin, AbonnementsAdminFiltres } from "@/types/abonnement";
import type { Paginated } from "@/types/pagination";
import { toAbonnementAdmin, type AbonnementAdminDto } from "./abonnement.mapper";
import { ENDPOINTS } from "./endpoints";

/* Administration des abonnements (US179, rôle ADMINISTRATEUR vérifié par le backend). */

interface PageDto<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export const httpAdminAbonnementsService = {
  /** Liste paginée et filtrée : statut effectif, apprenant, formule et chevauchement de période. */
  async lister({
    statut,
    idApprenant,
    idFormule,
    dateDebut,
    dateFin,
    page,
    taille,
  }: AbonnementsAdminFiltres): Promise<Paginated<AbonnementAdmin>> {
    const dto = await apiRequest<PageDto<AbonnementAdminDto>>(ENDPOINTS.admin.abonnements, {
      query: {
        page,
        page_size: taille,
        statut,
        id_apprenant: idApprenant,
        id_formule: idFormule,
        date_debut: dateDebut,
        date_fin: dateFin,
      },
    });
    return {
      items: dto.items.map(toAbonnementAdmin),
      total: dto.total,
      page: dto.page,
      taille: dto.page_size,
    };
  },

  /** Suspend un abonnement ACTIF effectif ; 409 avec code si la transition est refusée. */
  async suspendre(idAbonnement: number): Promise<AbonnementAdmin> {
    const dto = await apiRequest<AbonnementAdminDto>(ENDPOINTS.admin.suspendreAbonnement(idAbonnement), {
      method: "POST",
    });
    return toAbonnementAdmin(dto);
  },

  /** Réactive un abonnement SUSPENDU non expiré et sans autre abonnement actif ; 409 avec code sinon. */
  async reactiver(idAbonnement: number): Promise<AbonnementAdmin> {
    const dto = await apiRequest<AbonnementAdminDto>(ENDPOINTS.admin.reactiverAbonnement(idAbonnement), {
      method: "POST",
    });
    return toAbonnementAdmin(dto);
  },
};

/** Données simulées tant que NEXT_PUBLIC_MODE=demo (voir .env.development). */
export const adminAbonnementsService: typeof httpAdminAbonnementsService = API_MOCK
  ? adminAbonnementsMock
  : httpAdminAbonnementsService;
