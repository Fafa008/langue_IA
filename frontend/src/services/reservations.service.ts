import { apiRequest } from "@/lib/api-client";
import { API_MOCK } from "@/lib/env";
import { ajouterJours, debutDuJour } from "@/lib/calendrier";
import { reservationsMock } from "@/mocks/reservations.mock";
import type { AnnulationReservation, Atelier, AtelierDetail, CalendrierFiltres, CatalogueFiltres, Reservation } from "@/types/atelier";
import type { Paginated } from "@/types/pagination";
import {
  toAnnulation,
  toAtelier,
  toAtelierDetail,
  toReservation,
  type AnnulationDto,
  type AtelierDetailDto,
  type AtelierDto,
  type ReservationDto,
} from "./atelier.mapper";
import { ENDPOINTS } from "./endpoints";

/*
 * Ateliers côté apprenant : catalogue, détail, réservation et « Mes ateliers ». Le backend vérifie les règles
 * pédagogiques et la disponibilité ; en cas de refus, son message est dans ApiError.detail.
 */

interface PageDto<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

/** Taille maximale d'une page du backend. */
const TAILLE_MAX = 50;

/** Début du jour demandé, ou maintenant s'il est déjà passé : seules les séances à venir sont proposées. */
const aPartirDe = (jour: string | null): string => {
  const maintenant = Date.now();
  return new Date(jour ? Math.max(Date.parse(debutDuJour(jour)), maintenant) : maintenant).toISOString();
};

export const httpReservationsService = {
  /** Ateliers qui n'ont pas encore commencé (complets et annulés compris), du plus proche au plus lointain. */
  async catalogue({ codeLangue, codeNiveau, aPartirDu, page, taille }: CatalogueFiltres): Promise<Paginated<Atelier>> {
    const dto = await apiRequest<PageDto<AtelierDto>>(ENDPOINTS.ateliers.liste, {
      query: {
        page,
        page_size: taille,
        a_partir_du: aPartirDe(aPartirDu),
        code_langue: codeLangue,
        code_niveau: codeNiveau,
      },
    });
    return { items: dto.items.map(toAtelier), total: dto.total, page: dto.page, taille: dto.page_size };
  },

  /**
   * Séances à venir d'une période. Le backend ne connaît que la date de début : les pages, triées par date, sont lues
   * jusqu'à la fin de la période.
   */
  async calendrier({ codeLangue, codeNiveau, premierJour, dernierJour }: CalendrierFiltres): Promise<Atelier[]> {
    const fin = Date.parse(debutDuJour(ajouterJours(dernierJour, 1)));
    const seances: Atelier[] = [];
    for (let page = 1; ; page += 1) {
      const { items, total } = await this.catalogue({ codeLangue, codeNiveau, aPartirDu: premierJour, page, taille: TAILLE_MAX });
      const dansLaPeriode = items.filter((a) => Date.parse(a.dateHeure) < fin);
      seances.push(...dansLaPeriode);
      if (items.length === 0 || dansLaPeriode.length < items.length || page * TAILLE_MAX >= total) return seances;
    }
  },

  /** Détail, avec la réservation de l'apprenant et la raison pour laquelle il ne peut pas réserver. */
  async detail(idAtelier: number): Promise<AtelierDetail> {
    return toAtelierDetail(await apiRequest<AtelierDetailDto>(ENDPOINTS.ateliers.atelier(idAtelier)));
  },

  /** Réservation immédiatement confirmée (pas de liste d'attente). */
  async reserver(idAtelier: number): Promise<Reservation> {
    return toReservation(await apiRequest<ReservationDto>(ENDPOINTS.ateliers.reserver(idAtelier), { method: "POST" }));
  },

  /** Annulation au plus tard 24 h avant le début (D-AT-6) ; au-delà, refus 409 avec le message du backend. */
  async annuler(idReservation: number): Promise<AnnulationReservation> {
    return toAnnulation(
      await apiRequest<AnnulationDto>(ENDPOINTS.ateliers.reservation(idReservation), { method: "DELETE" }),
    );
  },

  /**
   * aVenir : réservations confirmées des ateliers à venir, les plus proches d'abord.
   * Sinon : toutes les réservations (passées, annulées comprises), les plus récentes d'abord.
   */
  async mesReservations({ aVenir, limite }: { aVenir: boolean; limite: number }): Promise<Reservation[]> {
    const dto = await apiRequest<ReservationDto[]>(ENDPOINTS.ateliers.mesReservations, {
      query: { a_venir: aVenir, limite },
    });
    return dto.map(toReservation);
  },
};

/** Données simulées tant que NEXT_PUBLIC_MODE=demo (voir .env.development). */
export const reservationsService: typeof httpReservationsService = API_MOCK ? reservationsMock : httpReservationsService;
