import type { AbonnementDto } from "./abonnement.mapper";
import { toAbonnement } from "./abonnement.mapper";
import type {
  Echeance,
  Facture,
  FactureAdmin,
  FactureDetail,
  LigneFacture,
  ModePaiement,
  Paiement,
  ResultatPaiementSimule,
} from "@/types/facturation";

/* Conversion des objets Facturation (snake_case de l'API → types du frontend). */

export interface ModePaiementDto {
  id_mode_paiement: number;
  libelle: string;
  est_actif?: boolean;
}

export interface LigneFactureDto {
  id_ligne: number;
  id_formule: number | null;
  designation: string;
  quantite: number;
  prix_unitaire: number;
  montant: number;
}

export interface FactureDto {
  id_facture: number;
  /** Absents de FactureListOut (GET /abonnements/factures) : présents sur le détail et le paiement. */
  id_apprenant?: number;
  id_abonnement?: number;
  numero_facture: string;
  date_emission: string;
  date_echeance: string;
  montant_remise?: number;
  montant_total: number;
  montant_paye: number;
  statut: Facture["statut"];
  type_facture: string;
  devise: string;
  /** Absentes de FactureListOut : renvoyées par le détail et le résultat de paiement. */
  lignes?: LigneFactureDto[];
}

export interface EcheanceDto {
  id_echeance: number;
  id_facture: number;
  date_prevue: string;
  montant_du: number;
  statut: Echeance["statut"];
}

export interface PaiementDto {
  id_paiement: number;
  id_facture: number;
  id_echeance: number | null;
  mode_paiement: ModePaiementDto;
  date_paiement: string;
  montant: number;
  reference: string;
  statut: Paiement["statut"];
  est_simule: boolean;
}

/** Détail d'une facture (US178) : mêmes champs que `FactureDto` + paiements et échéances optionnelles. */
export interface FactureDetailDto extends FactureDto {
  paiements?: PaiementDto[];
  echeances?: EcheanceDto[];
}

export interface ResultatPaiementSimuleDto {
  facture: FactureDto;
  paiement: PaiementDto;
  abonnement: AbonnementDto;
}

export const toModePaiement = (dto: ModePaiementDto): ModePaiement => ({
  idModePaiement: dto.id_mode_paiement,
  libelle: dto.libelle,
});

const toLigneFacture = (dto: LigneFactureDto): LigneFacture => ({
  idLigne: dto.id_ligne,
  idFormule: dto.id_formule,
  designation: dto.designation,
  quantite: dto.quantite,
  prixUnitaire: dto.prix_unitaire,
  montant: dto.montant,
});

/** Facture de la liste d'administration (US179) : mêmes champs que `Facture` sans les lignes. */
export type FactureAdminDto = Omit<FactureDto, "lignes">;

const champsFacture = (dto: FactureDto) => ({
  idFacture: dto.id_facture,
  idApprenant: dto.id_apprenant ?? 0,
  idAbonnement: dto.id_abonnement ?? 0,
  numeroFacture: dto.numero_facture,
  dateEmission: dto.date_emission,
  dateEcheance: dto.date_echeance,
  montantRemise: dto.montant_remise ?? 0,
  montantTotal: dto.montant_total,
  montantPaye: dto.montant_paye,
  statut: dto.statut,
  typeFacture: dto.type_facture,
  devise: dto.devise,
});

export const toFactureAdmin = (dto: FactureAdminDto): FactureAdmin => champsFacture(dto);

export const toFacture = (dto: FactureDto): Facture => ({
  ...champsFacture(dto),
  lignes: (dto.lignes ?? []).map(toLigneFacture),
});

export const toPaiement = (dto: PaiementDto): Paiement => ({
  idPaiement: dto.id_paiement,
  idFacture: dto.id_facture,
  idEcheance: dto.id_echeance,
  modePaiement: toModePaiement(dto.mode_paiement),
  datePaiement: dto.date_paiement,
  montant: dto.montant,
  reference: dto.reference,
  statut: dto.statut,
  estSimule: dto.est_simule,
});

export const toEcheance = (dto: EcheanceDto): Echeance => ({
  idEcheance: dto.id_echeance,
  idFacture: dto.id_facture,
  datePrevue: dto.date_prevue,
  montantDu: dto.montant_du,
  statut: dto.statut,
});

export const toFactureDetail = (dto: FactureDetailDto): FactureDetail => ({
  ...toFacture(dto),
  ...(dto.paiements ? { paiements: dto.paiements.map(toPaiement) } : {}),
  ...(dto.echeances ? { echeances: dto.echeances.map(toEcheance) } : {}),
});

export const toResultatPaiementSimule = (dto: ResultatPaiementSimuleDto): ResultatPaiementSimule => ({
  facture: toFacture(dto.facture),
  paiement: toPaiement(dto.paiement),
  abonnement: toAbonnement(dto.abonnement),
});
