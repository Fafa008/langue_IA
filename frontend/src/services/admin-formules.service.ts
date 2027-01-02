import { apiRequest } from "@/lib/api-client";
import { API_MOCK } from "@/lib/env";
import { adminFormulesMock } from "@/mocks/admin-facturation.mock";
import type { FormuleAdmin, FormuleModification, FormulePayload, FormulesAdminFiltres } from "@/types/formule";
import type { Paginated } from "@/types/pagination";
import { ENDPOINTS } from "./endpoints";
import { toFormuleAdmin, type FormuleAdminDto } from "./formule.mapper";

/* Administration des formules d'abonnement (US180, rôle ADMINISTRATEUR vérifié par le backend). */

interface PageDto<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

/** Convertit les champs saisis (camelCase) en corps d'API (snake_case), sans les champs absents. */
function versCorps(formule: FormuleModification): Record<string, unknown> {
  const champs: Record<string, unknown> = {
    libelle: formule.libelle,
    prix_mensuel: formule.prixMensuel,
    duree_mois: formule.dureeMois,
    quota_heures: formule.quotaHeures,
    quota_ateliers: formule.quotaAteliers,
    langues: formule.langues,
  };
  return Object.fromEntries(Object.entries(champs).filter(([, valeur]) => valeur !== undefined));
}

export const httpAdminFormulesService = {
  /** Liste paginée des formules actives et inactives, avec recherche sur le libellé. */
  async lister({ recherche, estActif, page, taille }: FormulesAdminFiltres): Promise<Paginated<FormuleAdmin>> {
    const dto = await apiRequest<PageDto<FormuleAdminDto>>(ENDPOINTS.admin.formules, {
      query: {
        page,
        page_size: taille,
        search: recherche.trim(),
        est_actif: estActif,
      },
    });
    return {
      items: dto.items.map(toFormuleAdmin),
      total: dto.total,
      page: dto.page,
      taille: dto.page_size,
    };
  },

  async detail(idFormule: number): Promise<FormuleAdmin> {
    const dto = await apiRequest<FormuleAdminDto>(ENDPOINTS.admin.formule(idFormule));
    return toFormuleAdmin(dto);
  },

  /** Crée une formule active ; les langues sont envoyées par leur code dans `langues`. */
  async creer(payload: FormulePayload): Promise<FormuleAdmin> {
    const dto = await apiRequest<FormuleAdminDto>(ENDPOINTS.admin.formules, {
      method: "POST",
      body: versCorps(payload),
    });
    return toFormuleAdmin(dto);
  },

  /** Modification partielle (PATCH) : seuls les champs fournis sont envoyés. */
  async modifier(idFormule: number, payload: FormuleModification): Promise<FormuleAdmin> {
    const dto = await apiRequest<FormuleAdminDto>(ENDPOINTS.admin.formule(idFormule), {
      method: "PATCH",
      body: versCorps(payload),
    });
    return toFormuleAdmin(dto);
  },

  async desactiver(idFormule: number): Promise<FormuleAdmin> {
    const dto = await apiRequest<FormuleAdminDto>(ENDPOINTS.admin.desactiverFormule(idFormule), {
      method: "POST",
    });
    return toFormuleAdmin(dto);
  },

  async reactiver(idFormule: number): Promise<FormuleAdmin> {
    const dto = await apiRequest<FormuleAdminDto>(ENDPOINTS.admin.reactiverFormule(idFormule), {
      method: "POST",
    });
    return toFormuleAdmin(dto);
  },
};

/** Données simulées tant que NEXT_PUBLIC_MODE=demo (voir .env.development). */
export const adminFormulesService: typeof httpAdminFormulesService = API_MOCK
  ? adminFormulesMock
  : httpAdminFormulesService;
