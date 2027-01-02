import type { FiltresContenus, TypeEntite } from "@/lib/contenus/types";
import type { AbonnementsAdminFiltres } from "@/types/abonnement";
import type { AteliersFiltres, CalendrierFiltres, CatalogueFiltres } from "@/types/atelier";
import type { FacturesAdminFiltres } from "@/types/facturation";
import type { FormateursFiltres } from "@/types/formateur";
import type { FormulesAdminFiltres } from "@/types/formule";
import type { LanguesFiltres } from "@/types/langue";
import type { PeriodeInscriptions } from "@/types/tableau-de-bord";
import type { UtilisateursFiltres } from "@/types/utilisateur";

/** Clés du cache React Query, en un seul endroit pour les lire et les invalider sans faute de frappe. */
export const queryKeys = {
  profil: ["profil"] as const,
  /** Abonnement de l'apprenant connecté (relu après paiement et affiché sur son tableau de bord). */
  abonnement: ["abonnement"] as const,
  /** Modes de paiement actifs proposés à l'étape paiement (référentiel peu changeant). */
  modesPaiement: ["modes-paiement"] as const,
  /** Dernière facture/mutation de paiement confirmée, gardée pour la confirmation visuelle. */
  derniereFacture: ["derniere-facture"] as const,
  /** Factures de l'apprenant connecté (US178) et détail d'une facture. */
  factures: ["factures"] as const,
  facture: (idFacture: number) => ["factures", idFacture] as const,
  formules: ["formules"] as const,
  /** Préfixe commun à toutes les pages de la liste (pour les recharger toutes après une modification). */
  utilisateursTous: ["utilisateurs"] as const,
  utilisateurs: (filtres: UtilisateursFiltres) => ["utilisateurs", filtres] as const,
  languesToutes: ["langues"] as const,
  langues: (filtres: LanguesFiltres) => ["langues", filtres] as const,
  niveaux: ["niveaux"] as const,
  formateursTous: ["formateurs"] as const,
  formateurs: (filtres: FormateursFiltres) => ["formateurs", filtres] as const,
  /** Toutes les langues, pour les choisir dans un formulaire. */
  languesChoix: ["langues", "choix"] as const,
  /** Langues proposées sur l'écran d'accueil du test de positionnement. */
  languesDiagnostic: ["diagnostic", "langues"] as const,
  /** Tentative interrompue de l'apprenant connecté, à reprendre ou abandonner. */
  testInterrompu: ["diagnostic", "test-interrompu"] as const,
  /** Parcours en cours de l'apprenant connecté et exercices de ce parcours. */
  parcours: ["parcours", "en-cours"] as const,
  exercicesParcours: (idParcours: number) => ["parcours", idParcours, "exercices"] as const,
  leconParcours: (idParcours: number, numeroLecon: number) => ["parcours", idParcours, "lecon", numeroLecon] as const,
  /** Préfixe commun : tout le parcours est relu après une réponse (statuts, leçon atteinte, phase). */
  parcoursTout: ["parcours"] as const,
  /** Bilans de fin de session des langues du formateur connecté (US158). */
  bilansFormateur: ["bilans-formateur"] as const,
  statistiquesAdmin: ["statistiques-admin"] as const,
  /** Contenus pédagogiques du formateur (USPxx) : préfixe commun, relu en entier après chaque modification. */
  contenusTout: ["contenus"] as const,
  contenusLangues: ["contenus", "langues"] as const,
  /** Une langue et tous ses contenus (libellés, règles de validation). */
  contenusLangue: (code: string) => ["contenus", code, "tout"] as const,
  contenusListe: (code: string, type: TypeEntite, filtres: FiltresContenus) => ["contenus", code, type, filtres] as const,
  inscriptions: (jours: PeriodeInscriptions) => ["inscriptions", jours] as const,
  /** Ateliers : préfixe commun (liste et inscrits), relu après chaque création, modification ou annulation. */
  ateliersTous: ["ateliers"] as const,
  ateliers: (filtres: AteliersFiltres) => ["ateliers", filtres] as const,
  inscritsAtelier: (idAtelier: number) => ["ateliers", idAtelier, "inscrits"] as const,
  /** Côté apprenant : sous le préfixe « ateliers », pour que les places soient relues après une réservation. */
  catalogueAteliers: (filtres: CatalogueFiltres) => ["ateliers", "catalogue", filtres] as const,
  calendrierAteliers: (filtres: CalendrierFiltres) => ["ateliers", "calendrier", filtres] as const,
  detailAtelier: (idAtelier: number) => ["ateliers", idAtelier, "detail"] as const,
  /** Ateliers du formateur connecté (sous le préfixe « ateliers »). */
  ateliersFormateur: ["ateliers", "formateur"] as const,
  /** Participants et statuts de présence d'un atelier (US65). */
  presencesAtelier: (idAtelier: number) => ["ateliers", idAtelier, "presences"] as const,
  /** Réservations de l'apprenant connecté (à venir, ou toutes). */
  reservationsToutes: ["reservations"] as const,
  mesReservations: (aVenir: boolean) => ["reservations", aVenir ? "a-venir" : "toutes"] as const,
  /** Administration de la facturation (US179/US180) : abonnements, factures et formules. */
  adminAbonnementsTous: ["admin", "abonnements"] as const,
  adminAbonnements: (filtres: AbonnementsAdminFiltres) => ["admin", "abonnements", filtres] as const,
  adminFacturesTous: ["admin", "factures"] as const,
  adminFactures: (filtres: FacturesAdminFiltres) => ["admin", "factures", filtres] as const,
  adminFacture: (idFacture: number) => ["admin", "factures", "detail", idFacture] as const,
  adminFormulesTous: ["admin", "formules"] as const,
  adminFormules: (filtres: FormulesAdminFiltres) => ["admin", "formules", filtres] as const,
  adminFormule: (idFormule: number) => ["admin", "formules", "detail", idFormule] as const,
  /** Annuaire des apprenants (id → nom/e-mail) pour résoudre les identifiants des listes d'administration. */
  annuaireApprenants: ["admin", "annuaire-apprenants"] as const,
};
