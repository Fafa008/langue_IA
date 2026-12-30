
export type StatutFacture = "EN_ATTENTE" | "IMPAYEE" | "PARTIELLEMENT_PAYEE"| "PAYEE";

export type TypeFacture = "FRAIS_COURS" | "SERVICES_COMPLEMENTAIRES";

export interface Facture {
  idFacture: number;
  numeroFacture: string;
  dateEmission: Date;
  dateEcheance: Date;
  montantTotal: number;
  montantPaye: number;
  statut : StatutFacture;
  typeFacture : TypeFacture;
}

export interface FactureDetail extends Facture {
  
  maFacture: { idFacture: number; 
    numeroFacture : String; 
    statut: StatutFacture; 
    dateEmission: Date;
    dateEcheance: Date;
    montantTotal: number;
    montantPaye: number;} | null;

}