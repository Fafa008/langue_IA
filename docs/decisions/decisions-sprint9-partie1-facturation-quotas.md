# Décisions Sprint 9, partie 1 : facturation simulée, abonnements et quotas

**Projet :** La Digithèque, Centre Langues IA
**Document :** fiche de cadrage US170-PO — décisions D-FAC-1 à D-FAC-8 et points en attente P-FAC-1 à P-FAC-4
**Préparé pour :** relecture et validation par le Product Owner avant le démarrage de T9-02, T9-03 et T9-08
**Date de rédaction :** 26/12/2026
**Nature de la tâche :** documentation uniquement — aucune modification fonctionnelle, aucun schéma, aucune migration, aucune route, aucun composant.

> **Validation.** Les décisions D-FAC-1 à D-FAC-8 reprennent les décisions fonctionnelles validées transmises
> pour l'US170-PO. Le présent document doit être relu et validé par le Product Owner avant le démarrage de
> T9-02, T9-03 et T9-08. Le nom du validateur et la date de validation ne sont pas inventés : ils restent à
> consigner lors de cette relecture. Les points P-FAC-1 à P-FAC-4 restent **EN ATTENTE** et ne constituent pas
> des règles métier applicables.
>
> **Mise à jour du 31/12/2026 (décision Product Owner).** P-FAC-1 est désormais **tranché pour le temps d'usage
> IA** : `quota_heures` porte ce quota (voir P-FAC-1 et C-2). Le volet **tokens reste EN ATTENTE** et n'est pas
> implémenté. Les mentions « EN ATTENTE » ci-dessous décrivent l'état initial du 26/12/2026 et sont conservées
> pour l'historique.

---

## 1. Pourquoi ce document

Le Sprint 9 ouvre la facturation, les abonnements, les paiements et les quotas. Avant toute implémentation, ce
document fixe :

- les décisions fonctionnelles **validées** (D-FAC-1 à D-FAC-8) ;
- les **orientations de conception** envisagées sans les transformer en schéma définitif ;
- les **décisions encore en attente** (P-FAC-1 à P-FAC-4), qui ne doivent pas être implémentées ;
- les impacts prévisibles sur la base de données, le backend, les API, le frontend et les tests ;
- les **contradictions et écarts** relevés avec la documentation et le code existants.

### 1.1 Légende des statuts

| Statut | Signification |
|---|---|
| `VALIDÉE` | Règle fonctionnelle validée, utilisable comme référence par les tâches suivantes. |
| `ORIENTATION` | Piste de conception documentée pour préparer le développement, non implémentée et non transformée en règle métier. |
| `EN ATTENTE` | Point non tranché par le Product Owner : aucune règle définitive ne doit être déduite ni codée. |

### 1.2 Périmètre exact de la tâche

Cette tâche **ne modifie rien** dans le code applicatif, le schéma SQLAlchemy, les migrations, les routes FastAPI,
les composants Next.js, les dépendances ou les seeds. Elle produit uniquement ce document dans `docs/decisions/`.

---

## 2. Tableau de synthèse des décisions validées

| Réf. | Décision | Décision retenue | Responsable(s) | Bloque le code ? | Statut | Point de vigilance |
|---|---|---|---|---|---|---|
| D-FAC-1 | Devise et numérotation des factures | Ariary (MGA) ; numéro `FAC/AAAA/NNNNN`, remise à `00001` chaque année, unicité garantie y compris en créations simultanées | Product Owner, backend | Oui | `VALIDÉE` | Aucune table `Facture` existante |
| D-FAC-2 | Modes de paiement | Cinq modes (Espèces, MVola, Orange Money, Airtel Money, Carte bancaire), exclusivement simulés en v1 ; aucun fournisseur réel ; aucune donnée bancaire sensible | Product Owner, backend, frontend | Oui | `VALIDÉE` | Modèle `ModePaiement` documenté en `ORIENTATION` uniquement |
| D-FAC-3 | Activation des abonnements | Création `EN_ATTENTE` ; cas A avec échéances : `ACTIF` après la première échéance réussie, facture `PARTIELLEMENT_PAYEE` ; cas B sans échéancier : `ACTIF` seulement après paiement intégral, facture `PAYEE` | Product Owner, backend | Oui | `VALIDÉE` | Contradiction C-1 avec l'existant ; `EN_ATTENTE` absent de `StatutAbonnement` |
| D-FAC-4 | Retard de paiement et suspension | Grâce de 3 jours après la date limite ; échéance impayée ensuite → `SUSPENDU` jusqu'à régularisation ; retour `ACTIF` seulement si `date_fin` non dépassée ; le paiement tardif ne prolonge jamais la date d'expiration | Product Owner, backend | Oui | `VALIDÉE` | Aucune entité `Echeance` existante |
| D-FAC-5 | Configuration des quotas des formules | Quota d'ateliers configurable par l'administrateur à la création et à la modification d'une formule, exprimé en nombre d'ateliers ; quota d'heures IA tranché le 31/12/2026 (voir P-FAC-1) | Product Owner, backend, frontend | Oui | `VALIDÉE` (ateliers ; heures IA tranchées le 31/12/2026) | Tokens toujours renvoyés à P-FAC-1 ; libellé frontend « heures de cours » à renommer dans un ticket séparé (C-2) |
| D-FAC-6 | Conditions de réservation des ateliers | `ACTIF` + atelier dans la période de validité + quota suffisant + place disponible ; une réservation confirmée consomme une unité ; `EN_ATTENTE`, `SUSPENDU` ou expiré interdit toute nouvelle réservation | Product Owner, backend | Oui | `VALIDÉE` | S'ajoute aux règles Sprint 8 ; périmètre exact et R13 à préciser (C-4) |
| D-FAC-7 | Annulation et restitution du quota | Annulation ≥ 24 h avant le début : unité restituée ; annulation < 24 h : unité non restituée ; règle appliquée côté backend, indépendamment du frontend | Product Owner, backend | Oui | `VALIDÉE` | Contradiction C-3 avec D-AT-6 (annulation refusée < 24 h) |
| D-FAC-8 | Format des factures | Facture consultable par les utilisateurs autorisés, téléchargeable en PDF, impression A5 et A4, devise Ariary, numéro unique et mention obligatoire de paiement simulé | Product Owner, backend, frontend | Oui | `VALIDÉE` | Aucune bibliothèque PDF actuellement dans le backend |

**Orientation de conception associée à D-FAC-2 (non implémentée) :** la table `ModePaiement` est envisagée **sans**
attribut `code`, avec `id_mode_paiement`, `libelle`, `est_actif` ; les `libelle` seraient directement les cinq
valeurs validées ; un mode de paiement peut être associé à plusieurs paiements, un paiement utilise un seul mode.
Cette orientation ne crée aucune table maintenant et reste soumise à la conception technique.

---

## 3. Fiches de décision validées

### D-FAC-1 : Devise et numérotation des factures

**Question.** Quelle devise et quel format de numérotation appliquer aux factures, avec quelles garanties ?

**Décision.**
- Devise : **Ariary (MGA)**.
- Numérotation : **`FAC/AAAA/NNNNN`**, où `AAAA` est l'année de création de la facture et `NNNNN` un numéro
  séquentiel sur cinq chiffres.
- La numérotation **recommence à `00001` chaque nouvelle année**.
- Exemples : `FAC/2026/00001`, `FAC/2026/00002`, `FAC/2027/00001`.
- La numérotation doit garantir l'unicité et éviter les doublons, **y compris en cas de créations simultanées**.

**Conséquences et impacts prévisibles.**
- **Base de données :** `Facture` n'existe pas aujourd'hui. Il faudra porter le numéro de facture avec une
  contrainte d'unicité en base ; le mécanisme exact (compteur annuel verrouillé, séquence, contrainte unique +
  nouvelle tentative) est un choix de conception à faire lors du développement, pas une règle tranchée ici.
- **Backend :** générateur de numéro atomique par année, sans doublon sous concurrence ; aucune génération
  n'existe actuellement.
- **API :** exposer `numero` et la devise dans les représentations de facture ; routes à définir avec D-FAC-8.
- **Frontend :** afficher le numéro unique et libeller les montants en Ariary.
- **Tests :** format `FAC/AAAA/NNNNN`, premier numéro de l'année `00001`, remise à `00001` au changement d'année,
  créations concurrentes sans doublon.

- **Responsable(s)** : Product Owner, backend
- **Statut** : `VALIDÉE`
- **Validateur / date** : à consigner par le Product Owner lors de la relecture du présent document

---

### D-FAC-2 : Modes de paiement simulés

**Question.** Quels modes de paiement propose la première version et comment sont-ils traités ?

**Décision.**
- Cinq modes de paiement : **Espèces, MVola, Orange Money, Airtel Money, Carte bancaire**.
- En première version, les cinq modes sont disponibles mais fonctionnent **exclusivement en simulation**.
- Aucun prestataire de paiement externe n'est intégré ; aucune transaction financière réelle n'est effectuée.
- L'utilisateur peut sélectionner l'un des cinq modes ; le système permet de simuler une **réussite ou un échec**.
- Aucune donnée bancaire sensible n'est demandée, notamment numéro de carte, date d'expiration ou CVV.
- Chaque paiement conserve son **mode**, son **montant**, son **statut** et son **caractère simulé**.
- Les paiements simulés sont identifiables dans l'historique.
- La conception doit permettre une intégration ultérieure de véritables prestataires sans compromettre
  l'historique des paiements simulés.

**Orientation de conception (statut `ORIENTATION`, non implémentée).**
Table `ModePaiement` envisagée sans attribut `code` :
- `id_mode_paiement`, `libelle`, `est_actif` ;
- valeurs de `libelle` : `Espèces`, `MVola`, `Orange Money`, `Airtel Money`, `Carte bancaire` ;
- relation : un mode de paiement → plusieurs paiements ; un paiement → un seul mode de paiement.

**Conséquences et impacts prévisibles.**
- **Base de données :** `ModePaiement` et `Paiement` n'existent pas. Le paiement devra porter le mode, le montant,
  le statut et le drapeau `simulé` (ou équivalent), sans aucun champ de données bancaires sensibles. Les statuts
  de paiement devront respecter la convention du projet : codes SMALLINT ajoutés sans modifier les codes existants.
- **Backend :** service de paiement simulé produisant explicitement un résultat réussite ou échec, sans appel
  externe ; conservation du caractère simulé dans l'historique pour préserver la compatibilité avec de futurs
  prestataires réels.
- **API :** routes de sélection/validation d'un paiement simulé et de consultation de l'historique à définir ;
  le contrat ne doit accepter aucune donnée de carte.
- **Frontend :** choix parmi cinq modes ; simulation de réussite ou d'échec ; aucun formulaire de carte bancaire ;
  identification des paiements simulés dans l'historique.
- **Tests :** les cinq modes sélectionnables ; succès et échec simulés ; absence de champs sensibles acceptés ou
  stockés ; drapeau simulé conservé ; historique lisible après intégration future d'un prestataire.

- **Responsable(s)** : Product Owner, backend, frontend
- **Statut** : `VALIDÉE`
- **Validateur / date** : à consigner par le Product Owner lors de la relecture du présent document

---

### D-FAC-3 : Activation des abonnements

**Question.** Quand un abonnement passe-t-il du statut `EN_ATTENTE` à `ACTIF`, selon qu'un échéancier existe ou non ?

**Décision — deux cas distincts.**
- **Cas A — formule avec paiement en plusieurs échéances :**
  - à la création, l'abonnement a le statut `EN_ATTENTE` ;
  - après le règlement réussi de la **première échéance**, l'abonnement devient `ACTIF` ;
  - la facture reste `PARTIELLEMENT_PAYEE` tant que le montant total n'est pas réglé ;
  - les paiements suivants règlent progressivement le solde restant.
- **Cas B — formule sans paiement en plusieurs échéances :**
  - à la création, l'abonnement a le statut `EN_ATTENTE` ;
  - l'abonnement devient `ACTIF` uniquement après le **règlement intégral** de la facture ;
  - la facture passe au statut `PAYEE` après validation du paiement complet.

**Conséquences et impacts prévisibles.**
- **Base de données :** `StatutAbonnement` ne contient actuellement que `ACTIF`, `EXPIRE`, `SUSPENDU` ; `EN_ATTENTE`
  devra être ajouté en respectant la règle « ne jamais changer un code existant, seulement en ajouter un ».
  `Facture` et le lien facture/abonnement n'existent pas ; la représentation des échéances est nécessaire au cas A
  (aucune entité `Echeance` n'existe aujourd'hui). Les statuts `PARTIELLEMENT_PAYEE` et `PAYEE` sont actés ;
  l'énumération complète des statuts de facture reste à définir au développement. Les quotas restent copiés à la
  souscription (règle existante documentée, non modifiée).
- **Backend :** logique d'activation conditionnée par le résultat du paiement ; calcul du montant payé, du solde
  restant et du statut de facture. L'inscription actuelle (`POST /auth/register`) crée directement un abonnement
  `ACTIF` : évolution nécessaire (voir C-1), tout comme le seed de démonstration (C-1/C-7).
- **API :** l'abonnement issu de l'inscription devra exposer `EN_ATTENTE` ; routes de paiement, de solde et de
  facture à définir dans `docs/api/contrat-frontend.md` et `frontend/src/services/endpoints.ts`.
- **Frontend :** l'inscription ne doit plus laisser croire qu'un abonnement est actif avant paiement ; afficher
  `EN_ATTENTE`, le statut de facture et le solde ; compléter le type `StatutAbonnement` et le libellé
  `STATUT_ABONNEMENT_LABELS` (`frontend/src/types/abonnement.ts`, `frontend/src/lib/roles.ts`) ; le tableau de
  bord administrateur affiche déjà le statut de l'abonnement.
- **Tests :** cas A (création `EN_ATTENTE` → première échéance réussie → `ACTIF` + facture
  `PARTIELLEMENT_PAYEE` → paiements suivants jusqu'à `PAYEE` et solde nul) ; cas B (reste `EN_ATTENTE` et facture
  non `PAYEE` tant que le règlement n'est pas intégral, puis `ACTIF` + `PAYEE`) ; paiement en échec sans
  transition d'abonnement.

- **Responsable(s)** : Product Owner, backend
- **Statut** : `VALIDÉE`
- **Validateur / date** : à consigner par le Product Owner lors de la relecture du présent document

---

### D-FAC-4 : Retard de paiement et suspension

**Question.** Que se passe-t-il lorsqu'une échéance n'est pas payée à sa date limite ?

**Décision.**
- Délai de grâce de **3 jours** après la date limite de paiement d'une échéance.
- Si une échéance reste impayée après ce délai de grâce, l'abonnement passe au statut **`SUSPENDU`**.
- L'abonnement reste suspendu jusqu'à la **régularisation du paiement**.
- Après règlement, l'abonnement **peut** redevenir `ACTIF` si sa **date d'expiration n'est pas dépassée**.
- Le paiement tardif **ne prolonge jamais** la date d'expiration initiale de l'abonnement.
- Si la date d'expiration est dépassée, le paiement ne doit **pas réactiver automatiquement** l'ancien abonnement.

**Conséquences et impacts prévisibles.**
- **Base de données :** `SUSPENDU` et `EXPIRE` existent déjà dans `StatutAbonnement`, et `Abonnement.date_fin`
  existe. En revanche, aucune entité `Echeance` ne permet aujourd'hui de porter la date limite, le montant et le
  statut d'une échéance ; cette représentation est nécessaire (à modéliser lors du développement).
- **Backend :** calcul de la date limite + 3 jours ; bascule en `SUSPENDU` des échéances impayées au-delà de la
  grâce ; vérification de `date_fin` lors de la régularisation ; invariante : aucun paiement ne modifie `date_fin`.
  Le mode de déclenchement de la bascule (tâche planifiée ou calcul à la lecture) est un choix technique à faire.
- **API :** exposer le statut de l'abonnement et, si nécessaire, les échéances/dates limites ; routes à définir.
- **Frontend :** afficher l'état suspendu et la régularisation attendue, sans présumer d'une réactivation
  automatique ni d'une prolongation de la période.
- **Tests :** échéance impayée avant la fin des 3 jours (pas encore suspendue) ; après la borne des 3 jours →
  `SUSPENDU` ; régularisation avec `date_fin` non dépassée → `ACTIF` et `date_fin` inchangée ; régularisation
  avec `date_fin` dépassée → pas de réactivation automatique, date d'expiration inchangée.

- **Responsable(s)** : Product Owner, backend
- **Statut** : `VALIDÉE`
- **Validateur / date** : à consigner par le Product Owner lors de la relecture du présent document

---

### D-FAC-5 : Configuration des quotas des formules

**Question.** Comment l'administrateur configure-t-il les quotas d'une formule ?

**Décision.**
- Les quotas sont **configurables par l'administrateur** à la création et à la modification d'une formule.
- Le quota d'ateliers est exprimé en **nombre d'ateliers** : une formule peut par exemple autoriser cinq
  réservations d'ateliers pendant sa période de validité.
- L'administrateur doit pouvoir définir ce quota dans le **formulaire de gestion des formules**.
- Les limites liées à l'utilisation de l'intelligence artificielle restent à définir : voir P-FAC-1.
- **Mise à jour du 31/12/2026 (décision Product Owner).** Le volet temps d'usage IA est tranché : le champ
  existant `quota_heures` (formule et abonnement) devient le **quota d'heures d'usage IA** ; les appels IA
  décomptés sont refusés sans abonnement actif ou quota épuisé, et la consommation est recalculée depuis les
  journaux d'appels. Les **tokens restent en attente** (P-FAC-1) et ne sont pas implémentés.

**Conséquences et impacts prévisibles.**
- **Base de données :** `Formule.quota_ateliers` et `Abonnement.quota_ateliers` existent déjà ; le quota est copié
  dans l'abonnement à la souscription (règle existante à conserver : modifier une formule ne change pas les
  abonnements existants). Aucune colonne de quota IA n'est ajoutée tant que P-FAC-1 n'est pas tranché. Le champ
  existant `quota_heures` ne doit pas être détourné en quota de tokens ou de temps IA (voir C-2).
  **Mise à jour du 31/12/2026 :** ce paragraphe décrit l'état au 26/12/2026 ; la décision PO du 31/12/2026 tranche
  le temps d'usage IA **sur le champ existant `quota_heures`**, sans nouvelle colonne de quota. Les tokens restent
  en attente.
- **Backend :** la valeur `quota_ateliers` est déjà lue depuis la formule et recopiée dans l'abonnement ; les
  règles de validation de saisie (bornes, obligatoire, etc.) restent à préciser lors du développement.
- **API :** `GET /formules` est publique et en lecture seule. Des routes d'administration pour créer et modifier
  une formule sont nécessaires ; leur nom, méthode et permission RBAC restent à définir dans le contrat.
- **Frontend :** aucun écran d'administration des formules n'existe ; il faudra un formulaire de création et de
  modification incluant le quota d'ateliers. Le récapitulatif d'inscription affiche déjà `quotaAteliers`.
- **Tests :** création et modification d'une formule avec quota d'ateliers ; conservation des quotas déjà copiés
  dans les abonnements existants ; affichage du quota ; contrôle des rôles/permissions sur les routes
  d'administration. Aucun test de quota IA avant décision.
  **Mise à jour du 31/12/2026 :** les tests du quota d'heures IA et de ses refus sont livrés avec US176 ; les tests
  de tokens restent exclus tant que ce volet n'est pas tranché.

- **Responsable(s)** : Product Owner, backend, frontend
- **Statut** : `VALIDÉE` (volet quota d'ateliers) ; `VALIDÉE` pour le quota de temps d'usage IA le 31/12/2026 ;
  volet tokens `EN ATTENTE`
- **Validateur / date** : Product Owner, 31/12/2026 (volet temps d'usage IA) ; relecture initiale toujours à
  consigner pour les autres décisions

---

### D-FAC-6 : Conditions de réservation des ateliers

**Question.** À quelles conditions un apprenant peut-il réserver un atelier ?

**Décision.** Une réservation est autorisée uniquement si :
1. l'apprenant possède un abonnement au statut `ACTIF` ;
2. la date de l'atelier appartient à la période de validité de l'abonnement ;
3. le quota d'ateliers disponible est suffisant ;
4. l'atelier possède encore des places disponibles.

- Une réservation confirmée consomme une unité du quota d'ateliers.
- Un abonnement `SUSPENDU`, `EN_ATTENTE` ou expiré ne permet pas de réaliser une nouvelle réservation.

**Conséquences et impacts prévisibles.**
- **Base de données :** `Reservation.id_abonnement` existe déjà, nullable, et reste actuellement `NULL`
  (D-AT-3 du Sprint 8). La réservation devra être imputée à l'abonnement actif ; aucune nouvelle entité n'est
  imposée par cette décision. Les règles pures existantes (`abonnement_est_actif`, `atelier_dans_periode`,
  `quota_atelier_restant`, `reservation_consomme`) sont disponibles mais dormantes.
- **Backend :** appliquer les quatre conditions côté serveur et refuser avec les codes déjà prévus
  (`ABONNEMENT_INACTIF`, `HORS_PERIODE_ABONNEMENT`, `QUOTA_EPUISE`, `ATELIER_COMPLET`) ; verrouiller le quota et
  la capacité pour éviter tout dépassement concurrent ; conserver les règles du Sprint 8 (niveau, chevauchement,
  atelier non annulé/passé, capacité). Ces conditions s'ajoutent aux règles existantes (voir C-4).
- **API :** `POST /ateliers/{id_atelier}/reservations` devra renvoyer ces refus ; `GET /ateliers/{id_atelier}` /
  `raison_non_reservable` devront refléter les nouveaux motifs ; le contrat `docs/api/contrat-frontend.md` mentionne
  déjà ces codes comme réservés à leur réactivation.
- **Frontend :** afficher le quota restant, le statut de l'abonnement et la raison de non-réservation ; ne pas
  considérer le masquage côté interface comme une autorisation — le backend reste décideur.
- **Tests :** réservation acceptée si les quatre conditions sont réunies et consommation d'une unité ; refus pour
  abonnement `EN_ATTENTE`, `SUSPENDU`, expiré ou hors période ; refus quota épuisé ; refus atelier complet ;
  concurrence sur quota et places sans dépassement ; non-régression des règles Sprint 8.

- **Responsable(s)** : Product Owner, backend
- **Statut** : `VALIDÉE`
- **Validateur / date** : à consigner par le Product Owner lors de la relecture du présent document

---

### D-FAC-7 : Annulation et restitution du quota d'ateliers

**Question.** Une annulation de réservation restitue-t-elle l'unité de quota consommée ?

**Décision.**
- Annulation effectuée **au moins 24 heures avant le début** de l'atelier : l'unité consommée est **restituée**
  (l'annulation ne consomme pas le quota).
- Annulation effectuée **moins de 24 heures avant le début** de l'atelier : l'unité **n'est pas restituée**.
- La règle est appliquée de manière cohérente **côté backend**, indépendamment du comportement du frontend.

Exemple validé avec un quota initial de cinq ateliers :

| Événement | Quota restant |
|---|---:|
| Quota initial | 5 |
| Réservation confirmée | 4 |
| Annulation 30 heures avant | 5 |
| Nouvelle réservation | 4 |
| Annulation 10 heures avant | 4 |

**Conséquences et impacts prévisibles.**
- **Base de données :** les données actuelles (`Reservation.date_annulation`, `Atelier.date_heure`) permettent
  d'établir si la restitution s'applique ; aucun compteur de quota dédié n'existe aujourd'hui. Que le quota soit
  recalculé ou stocké, la cohérence avec les réservations doit être garantie.
- **Backend :** les règles pures `quota_restitue` et `reservation_consomme` existent et correspondent à la règle
  générale. En revanche, le service `annuler_reservation` refuse aujourd'hui toute annulation à moins de 24 h
  (D-AT-6) : **contradiction C-3 à arbitrer avant de coder D-FAC-7**. L'annulation d'un atelier par le centre
  restitue aujourd'hui toujours le quota : cas particulier renvoyé à P-FAC-2 (C-5).
- **API :** `DELETE /reservations/{id_reservation}` et l'alias `POST /reservations/{id_reservation}/annuler`
  renvoient déjà `quota_restitue` ; une fois l'imputation à un abonnement activée, cette valeur ne sera plus
  `null` pour une réservation rattachée.
- **Frontend :** adapter le parcours et les messages d'annulation après l'arbitrage C-3 ; l'interface actuelle
  empêche l'annulation à moins de 24 h et affiche le refus 409 du backend.
- **Tests :** annulation à 25 h et à 24 h pile → restitution ; annulation à 24 h moins une seconde → pas de
  restitution ; cohérence du quota après nouvelle réservation ; selon l'arbitrage C-3, un test d'annulation
  autorisée < 24 h avec consommation maintenue, ou le maintien du refus si D-AT-6 est conservé. Les tests existants
  de refus < 24 h (`backend/tests/test_annulation_reservation.py`) devront être alignés sur la décision finale.

- **Responsable(s)** : Product Owner, backend
- **Statut** : `VALIDÉE` — **sous réserve de l'arbitrage de la contradiction C-3 avec D-AT-6**
- **Validateur / date** : à consigner par le Product Owner lors de la relecture du présent document

---

### D-FAC-8 : Format des factures

**Question.** Sous quelle forme les factures sont-elles consultables et téléchargeables ?

**Décision.** Les factures doivent :
- être consultables par les utilisateurs autorisés ;
- être téléchargeables au format **PDF** ;
- prévoir deux formats d'impression : **A5** et **A4** ;
- afficher la devise **Ariary** ;
- afficher le numéro unique de facture ;
- afficher la mention obligatoire de **paiement simulé**.

**Conséquences et impacts prévisibles.**
- **Base de données :** `Facture` et `LigneFacture` n'existent pas. La facture devra porter le numéro unique, la
  devise, les montants/lignes, le statut, et permettre l'affichage de la mention de paiement simulé. Le stockage
  ou non du PDF généré n'est pas tranché par la décision.
- **Backend :** génération PDF dans les deux formats A5 et A4 avec numéro, devise Ariary et mention de paiement
  simulé. **Aucune bibliothèque PDF n'est actuellement déclarée dans `backend/requirements.txt`** : son ajout
  relèvera de la tâche de développement, pas de la présente tâche.
- **API :** routes de consultation et de téléchargement PDF (avec choix A5/A4) à définir dans le contrat, avec
  contrôle d'accès ; elles n'existent pas aujourd'hui.
- **Frontend :** consultation et téléchargement des factures, choix du format d'impression A5/A4, affichage de
  la mention de paiement simulé et de l'Ariary.
- **Tests :** facture PDF générée en A5 et en A4 ; présence du numéro unique, de la devise et de la mention
  « paiement simulé » ; accès autorisé/refusé selon les utilisateurs autorisés ; montants et lignes cohérents.

- **Responsable(s)** : Product Owner, backend, frontend
- **Statut** : `VALIDÉE`
- **Validateur / date** : à consigner par le Product Owner lors de la relecture du présent document

---

## 4. Décisions en attente

> **Règle de lecture.** Les points ci-dessous sont **EN ATTENTE**. Aucune règle métier définitive, aucun champ de
> base, aucune route et aucun test de comportement ne doit être déduit ou implémenté avant décision du Product
> Owner. Ils sont documentés pour préparer les tâches suivantes, pas pour les anticiper.

### P-FAC-1 : Quotas liés à l'intelligence artificielle

**Statut :** `EN ATTENTE` au 26/12/2026. **Mise à jour du 31/12/2026 :** **TRANCHÉ POUR LE TEMPS D'USAGE IA**
(décision Product Owner du 31/12/2026) ; **le volet tokens reste EN ATTENTE** et aucune règle de tokens n'est
implémentée.

**Décision PO du 31/12/2026 pour le temps d'usage IA :**
- `quota_heures` de `Formule`/`Abonnement` est le quota de **temps d'usage IA** (heures), sans nouvelle colonne ni
  table de quota ; les tokens ne sont pas décidés.
- Sont **décomptés et soumis à l'abonnement** : `envoyer_message_chatbot`, `corriger_message_chatbot`,
  `traduire_message_chatbot`, `generer_exercice_chatbot`.
- Sont **gratuits, accessibles sans abonnement et non décomptés** : `evaluer_diagnostic`, `evaluer_positionnement`,
  `analyser_bilan_session`, `recommander_actions`, `clore_session_chatbot`, `corriger_reponse_libre`.
- Le temps actif additionne, pour les appels réussis et décomptés de l'apprenant dans la période de l'abonnement
  (bornes incluses), les écarts entre appels consécutifs triés : écart ≤ 300 s ajoute l'écart, sinon 60 s ; le
  premier appel ajoute 60 s. Les secondes sont additionnées puis tronquées une seule fois en minutes.
- L'accès est autorisé si `minutes_consommees < quota_heures * 60` (décision toujours en minutes, jamais en heures
  arrondies). Refus : `ABONNEMENT_INACTIF` ou `QUOTA_HEURES_EPUISE` (422, format `{detail, code}` des ateliers),
  sans appel IA, sans `LogIA` et sans consommer d'échange de session de chat.
- `heures_consommees = min(minutes_consommees, quota_heures * 60) / 60` en `Decimal` à deux décimales, recalculé
  depuis les journaux `log_ia` ; la contrainte d'abonnement existante reste inchangée. Un échec technique crée un
  `LogIA` en échec, non décompté.
- Tous les appels IA (gratuits compris) sont journalisés dans `log_ia` (identifiant, apprenant, module IA, date,
  succès), sans requête, réponse ni jeton.

**État initial du 26/12/2026 (conservé pour l'historique).** Deux notions étaient envisagées, sans décision :
- une **limite de tokens** pour contrôler la consommation technique des services IA ;
- un **suivi du temps d'utilisation de l'IA** pour permettre au formateur d'observer le temps consacré par
  l'apprenant aux activités utilisant l'intelligence artificielle.

Points **non tranchés** à ce jour :
- [ ] Les formules comporteront-elles une limite de tokens ?
- [ ] Le temps d'utilisation sera-t-il simplement statistique ?
- [ ] Comment le temps d'utilisation sera-t-il calculé ?
- [ ] Comment les tokens seront-ils comptabilisés ?
- [ ] Les tokens seront-ils renouvelés, remis à zéro ou reportés ?
- [ ] Quel comportement adopter lorsque la limite de tokens est atteinte ?

**Impacts conditionnels (non applicables tant que non décidé).**
- Base de données : aucune colonne, table ou énumération de quota IA n'est à créer maintenant.
- Backend/IA : aucun décompte, blocage ou journalisation de tokens/temps n'est à ajouter.
- API/frontend : aucun affichage de quota IA ni blocage d'activité.
- Tests : aucun scénario de limite ou de blocage IA.

**Point de vigilance :** le champ existant `quota_heures` de `Formule`/`Abonnement` ne doit pas être assimilé à
l'un de ces deux concepts sans décision (voir C-2). **Mise à jour du 31/12/2026 :** il est désormais assimilé au
**temps d'usage IA** par décision PO ; il ne représente toujours pas les tokens, qui restent en attente.

---

### P-FAC-2 : Restitution des quotas et cas particuliers

**Statut :** `EN ATTENTE` pour les exceptions ; la règle générale de D-FAC-7 est, elle, validée.

La règle générale de restitution du quota d'ateliers est validée (≥ 24 h : restitution ; < 24 h : pas de
restitution). Les éventuelles exceptions doivent être précisées, notamment pour :
- les réservations annulées par l'**administrateur** (annulation d'un atelier par le centre) ;
- les réservations annulées par le **formateur**.

**Ce qui n'est pas décidé :** faut-il restituer ou non le quota dans ces cas, et selon quelles modalités ?

**Constat d'existant à ne pas transformer en règle :** le code actuel (`annuler_atelier` dans
`backend/app/services/ateliers.py` et `reservation_consomme` dans `backend/app/services/regles_ateliers.py`)
restitue aujourd'hui **toujours** le quota d'une réservation annulée sur un atelier annulé par le centre, quel
que soit le délai. Ce comportement est dormant pour le quota (D-AT-3) mais constitue une orientation déjà écrite :
il ne vaut pas décision du Product Owner pour P-FAC-2 (voir C-5).

**Impacts conditionnels.** Si des exceptions sont décidées, elles impacteront la règle de décompte du quota, les
services d'annulation, les messages frontend et les tests de restitution ; aucune exception ne doit être codée
avant arbitrage.

---

### P-FAC-3 : Effet de la suspension et de l'expiration sur les réservations existantes

**Statut :** `EN ATTENTE`.

Acquis (D-FAC-6) : la **réservation de nouveaux ateliers** est interdite lorsque l'abonnement n'est pas actif ou
lorsque la date de l'atelier est hors de la période de validité.

Non tranché : le **traitement des réservations déjà confirmées** lorsque l'abonnement est ensuite suspendu ou
expire.

**Consigne :** ne pas supposer leur annulation automatique. Aucune règle d'annulation, de conservation ou de
restitution automatique ne doit être déduite avant décision.

**Impacts conditionnels.** Les réservations existantes restent en l'état dans le modèle actuel ; les tests ne
doivent pas affirmer leur annulation automatique. La décision ultérieure pourra toucher le statut des
réservations, les présences, les quotas et les notifications.

---

### P-FAC-4 : Situation des anciens abonnements

**Statut :** `EN ATTENTE`.

La consigne indique qu'aucune migration fonctionnelle d'abonnements actifs n'est à prévoir à ce stade et que les
éventuelles données de démonstration ou les abonnements créés par les seeds devront être examinés avant les
futures migrations.

**Ne pas créer de règle de migration sans décision préalable.**

**Constat d'existant à vérifier avant migration (voir C-1 et C-7) :** le code actuel crée effectivement des
lignes `abonnement` en statut `ACTIF` à l'inscription (`POST /auth/register`) et dans le seed de démonstration.
La réalité des données présentes dans les bases (dev, test, démonstration) devra être examinée avant toute
migration ; aucune reprise, requalification ou suppression n'est décidée ni documentée comme règle.

---

## 5. Impacts prévisibles sur les développements suivants

Cette section synthétise les impacts par couche. Elle ne crée ni table, ni route, ni composant : elle prépare
T9-02, T9-03 et T9-08 et les tâches liées.

### 5.1 Base de données (état existant et impacts)

| Entité | État actuel dans le dépôt | Impact prévisible |
|---|---|---|
| `Formule` | Existe : `id_formule`, `libelle`, `prix_mensuel`, `duree_mois`, `quota_heures`, `quota_ateliers`, langues | Quota d'ateliers déjà présent ; configuration admin par création/modification à exposer ; `quota_heures` laissé hors décision IA (C-2) |
| `Abonnement` | Existe : `id_apprenant`, `id_formule`, `date_debut`, `date_fin`, `statut` (défaut `ACTIF`), quotas copiés | Ajouter `EN_ATTENTE` en fin d'énumération ; ne plus créer directement `ACTIF` ; lien avec facture/échéance à définir ; ne jamais modifier `date_fin` lors d'un paiement tardif |
| `Facture` | **Absente** | À créer dans une tâche de développement : numéro unique `FAC/AAAA/NNNNN`, devise Ariary, montants/lignes, statuts dont `PARTIELLEMENT_PAYEE` et `PAYEE`, mention de paiement simulé |
| `LigneFacture` | **Absente** | À créer pour détailler les montants de la facture et générer le PDF |
| `Paiement` | **Absent** | À créer : mode, montant, statut, caractère simulé, lien facture/échéance ; aucune donnée bancaire sensible |
| `ModePaiement` | **Absente** | Orientation : sans `code`, `id_mode_paiement`, `libelle`, `est_actif` ; cinq libellés validés ; un mode → plusieurs paiements |
| `Echeance` | **Absente** | Nécessaire pour le paiement en plusieurs échéances (D-FAC-3) et la date limite + grâce de 3 jours (D-FAC-4) ; modèle exact à définir |
| `Reservation` | Existe : `id_abonnement` nullable (actuellement toujours `NULL` en pratique), statut, dates, annulation, auteur | Imputation à l'abonnement actif ; contrôle période/quota ; les réservations sans abonnement existantes restent un sujet P-FAC-4 |

### 5.2 Backend

- **Calcul des montants et soldes :** aucun service de facturation n'existe ; à prévoir pour le total facture,
  les paiements partiels, le solde restant et la passage à `PARTIELLEMENT_PAYEE` / `PAYEE`.
- **Gestion des échéances :** aucune entité ni logique ; nécessaire pour le cas A (D-FAC-3) et la suspension après
  3 jours de grâce (D-FAC-4).
- **Activation et suspension :** remplacer l'activation implicite à l'inscription par `EN_ATTENTE` puis activation
  selon paiement ; suspension après échéance impayée ; retour `ACTIF` seulement si `date_fin` non dépassée ;
  `date_fin` jamais prolongée.
- **Simulation des paiements :** service simulé succès/échec, sans prestataire externe, conservant le drapeau
  simulé et l'historique.
- **Numérotation des factures :** génération `FAC/AAAA/NNNNN` avec remise annuelle et unicité sous concurrence.
- **Réservation :** brancher les règles pures existantes (`abonnement_est_actif`, `atelier_dans_periode`,
  `quota_atelier_restant`, `reservation_consomme`) sur les services ; conserver les règles actives du Sprint 8 ;
  verrouiller quota et capacité.
- **Décompte et restitution du quota :** la règle générale ≥ 24 h / < 24 h est déjà reflétée par les fonctions
  pures, mais l'annulation < 24 h est aujourd'hui refusée par le service (C-3) ; les cas d'annulation par
  l'administration/le formateur restent P-FAC-2.
- **Génération PDF :** aucune dépendance PDF dans le backend ; A5/A4 avec numéro, Ariary et mention de paiement
  simulé à prévoir dans la tâche concernée.
- **Contrôle d'accès :** définir les utilisateurs autorisés à consulter/télécharger une facture et la permission
  d'administration des formules (aucune permission dédiée n'existe aujourd'hui).

### 5.3 API

Routes existantes concernées (aucune n'est modifiée dans cette tâche) :

| Route existante | Impact prévisible |
|---|---|
| `GET /api/v1/formules` (publique) | Catalogue des formules ; le quota d'ateliers est déjà exposé ; adapter le contrat si l'administration ou les champs évoluent |
| `POST /api/v1/auth/register` | Crée actuellement l'abonnement en `ACTIF` ; devra créer un abonnement `EN_ATTENTE` (D-FAC-3, C-1) |
| `GET /api/v1/admin/statistiques` et `/inscriptions` | Exposent l'abonnement et son statut ; prendre en charge `EN_ATTENTE` dans le DTO, le contrat et les libellés |
| `POST /api/v1/ateliers/{id_atelier}/reservations` | Activer les conditions D-FAC-6 et l'imputation `id_abonnement` ; réutiliser les codes d'erreur déjà prévus |
| `GET /api/v1/ateliers/{id_atelier}` | Le motif de non-réservable devra refléter abonnement inactif, hors période et quota épuisé |
| `DELETE /api/v1/reservations/{id_reservation}` et alias `POST …/annuler` | `quota_restitue` deviendra significatif pour une réservation rattachée à un abonnement ; règle < 24 h à aligner sur l'arbitrage C-3 |
| `GET /api/v1/reservations/mes` | Lecture des réservations ; exposer le cas échéant le quota/statut d'abonnement selon contrat futur |

Routes à définir (non créées dans cette tâche, à documenter dans `docs/api/contrat-frontend.md` et
`frontend/src/services/endpoints.ts` avant implémentation) :
- administration des formules : création et modification (dont `quota_ateliers`) ;
- liste ou référence des cinq modes de paiement (selon le choix d'accès frontend) ;
- paiement simulé d'une facture/échéance avec résultat réussite ou échec ;
- consultation de l'abonnement, des quotas disponibles et des échéances ;
- historique des paiements simulés ;
- liste, consultation et téléchargement PDF A5/A4 des factures.

### 5.4 Frontend

- **Formulaire de gestion des formules :** écran d'administration absent aujourd'hui ; prévoir création et
  modification avec le quota d'ateliers.
- **Inscription et abonnements :** afficher l'état `EN_ATTENTE` avant paiement ; ajouter `EN_ATTENTE` au type
  `StatutAbonnement` (`frontend/src/types/abonnement.ts`), aux libellés (`frontend/src/lib/roles.ts`) et aux mappers
  `formule.mapper.ts` / `abonnement.mapper.ts` si le contrat évolue.
- **Sélection du mode de paiement :** proposer les cinq modes ; aucun champ de carte bancaire.
- **Simulation du résultat :** permettre une issue réussite ou échec et afficher clairement le caractère simulé.
- **Factures :** consultation, téléchargement PDF A5/A4, numéro unique, devise Ariary, mention de paiement simulé.
- **Quotas et statut :** afficher le quota d'ateliers disponible et le statut de l'abonnement ; le
  récapitulatif `FormulePicker` affiche déjà `quotaAteliers`.
- **Annulation :** le parcours actuel bloque l'annulation à moins de 24 h et affiche le refus 409 ; à adapter
  uniquement après l'arbitrage C-3.

### 5.5 Tests

Scénarios nécessaires pour vérifier chaque règle (à écrire dans les tâches de développement) :

| Décision | Scénarios attendus |
|---|---|
| D-FAC-1 | Format `FAC/AAAA/NNNNN` ; `00001` en début d'année ; remise à `00001` au 1er janvier ; créations simultanées sans doublon |
| D-FAC-2 | Cinq modes sélectionnables ; succès et échec simulés ; aucune donnée bancaire sensible acceptée/stockée ; mode, montant, statut, drapeau simulé conservés ; historique identifiable |
| D-FAC-3 | Cas A : création `EN_ATTENTE` → première échéance → `ACTIF` + facture `PARTIELLEMENT_PAYEE` → solde jusqu'à `PAYEE` ; cas B : `ACTIF` et `PAYEE` seulement après règlement intégral ; échec sans transition |
| D-FAC-4 | Grâce de 3 jours (avant/après borne) ; `SUSPENDU` après échéance impayée ; régularisation avant `date_fin` → `ACTIF` ; `date_fin` jamais prolongée ; régularisation après `date_fin` sans réactivation automatique |
| D-FAC-5 | Admin crée/modifie une formule avec quota d'ateliers ; abonnements existants non modifiés ; contrôle d'accès ; aucun test de quota IA avant P-FAC-1 |
| D-FAC-6 | Réservation acceptée seulement si `ACTIF`, atelier dans la période, quota suffisant, place disponible ; consommation d'une unité ; refus `EN_ATTENTE`/`SUSPENDU`/expiré/hors période/quota épuisé ; concurrence sans dépassement ; non-régression Sprint 8 |
| D-FAC-7 | Annulation ≥ 24 h (24 h pile incluse) → restitution ; < 24 h → pas de restitution ; exemple de quota 5 ; arbitrage C-3 reflété dans les tests d'annulation < 24 h |
| D-FAC-8 | PDF A5 et A4 ; numéro unique, Ariary et mention paiement simulé visibles ; accès autorisé/refusé ; cohérence des montants |

Tests existants à réexaminer lors de leur tâche (non modifiés ici) :
- `backend/tests/test_formules_statistiques.py` (statut `ACTIF` attendu à l'inscription, catalogue et champs des
  formules) ;
- `backend/tests/test_annulation_reservation.py` (refus 409 d'une annulation < 24 h, D-AT-6 — contradictoire avec
  l'hypothèse d'annulation < 24 h de D-FAC-7) ;
- `backend/tests/test_ateliers_service.py` et `backend/tests/test_regles_ateliers.py` (preuves de non-blocage
  abonnement/quota D-AT-3, règles dormantes R9/R10/R11/R12/R13 à réactiver ou réviser) ;
- `backend/tests/test_qa_ateliers_*.py` et `docs/qa/validation-sprint-8-ateliers-reservations.md` (R9, R10, R12,
  R13 et volet quota de R11 marqués « REPORTÉ AU SPRINT 9 ») ;
- tests frontend des ateliers (`MesAteliersView`, `mesReservations`, messages `quotaRestitue`).

### 5.6 Préparation des tâches T9-02, T9-03 et T9-08

La consigne cite T9-02, T9-03 et T9-08 sans en fournir les libellés détaillés. Prérequis communs avant leur
démarrage :

1. **Validation du présent document par le Product Owner**, y compris la confirmation des statuts `VALIDÉE`.
2. **Arbitrage des contradictions** C-1 à C-7 (section 6), en priorité C-1 (`EN_ATTENTE`), C-3 (annulation
   < 24 h) et C-4 (conditions de réservation et R13).
3. **Gel des décisions en attente :** toute tâche touchant les quotas IA (P-FAC-1), les annulations
   administrateur/formateur (P-FAC-2), le devenir des réservations existantes en cas de suspension/expiration
   (P-FAC-3) ou la reprise d'anciens abonnements/seeds (P-FAC-4) doit être bloquée ou limitée au périmètre validé
   jusqu'à décision.
4. **Mise à jour du contrat et de la conception** dans la PR d'implémentation concernée :
   `docs/api/contrat-frontend.md`, `frontend/src/services/endpoints.ts`, `docs/fonctionnalites/02-backend.md`,
   `docs/fonctionnalites/03-base-de-donnees.md`, `docs/fonctionnalites/04-frontend.md` et `docs/architecture/02-backend.md`.
5. **Modèle de données à instruire avant migration :** ajout de `EN_ATTENTE`, nécessité d'`Echeance`, création de
   `Facture`, `LigneFacture`, `Paiement`, `ModePaiement` (orientation), imputation de `Reservation.id_abonnement`,
   sans aucune règle de migration sur les anciens abonnements avant P-FAC-4.
6. **Choix techniques à documenter au moment du développement** (non tranchés ici) : mécanisme atomique de
   numérotation, forme des échéances, déclenchement de la suspension, bibliothèque PDF, matrice d'accès aux
   factures, routes et permissions d'administration des formules.

---

## 6. Contradictions et écarts détectés avec l'existant

Aucune de ces contradictions n'a été corrigée dans cette tâche : elles sont signalées pour arbitrage. Les règles
métier existantes n'ont pas été modifiées.

| Réf. | Contradiction / écart | Sources existantes | Décision / impact |
|---|---|---|---|
| **C-1** | L'inscription et le seed créent l'abonnement directement en `ACTIF`, alors que D-FAC-3 impose `EN_ATTENTE` à la création. De plus `StatutAbonnement` ne contient pas encore `EN_ATTENTE`. | `backend/app/api/routes/auth.py` (`POST /auth/register`), `backend/app/seed.py`, `backend/app/models/enums.py`, `backend/app/models/facturation.py` (défaut `ACTIF`), `docs/fonctionnalites/03-base-de-donnees.md` | À corriger dans la tâche d'implémentation : ajouter `EN_ATTENTE` en fin de codes (ne jamais réordonner `ACTIF=1`, `EXPIRE=2`, `SUSPENDU=3`), puis adapter création/seed. Décision actuelle non modifiée. |
| **C-2** | `Formule.quota_heures` et `Abonnement.quota_heures` existent (affichés comme heures de cours), alors que l'US170-PO ne valide que le quota d'ateliers et laisse les quotas IA en attente. | `backend/app/models/facturation.py`, `backend/app/schemas/facturation.py`, `frontend/src/types/abonnement.ts`, `frontend/src/components/auth/FormulePicker.tsx`, `docs/api/contrat-frontend.md` | **Mise à jour du 31/12/2026 (décision PO) :** `quota_heures` est confirmé comme quota de **temps d'usage IA** (P-FAC-1 tranché pour le temps ; tokens toujours en attente). Il n'est pas supprimé ni redéfini côté schéma. Le libellé frontend « heures de cours » ne correspond plus à l'usage réel : il doit être renommé dans un **ticket frontend séparé** (non modifié par US176). |
| **C-3** | D-AT-6 / US59 refuse une annulation dès qu'elle est à moins de 24 h (`409 DELAI_ANNULATION_DEPASSE`), tandis que D-FAC-7 décrit une annulation possible à moins de 24 h qui ne restitue simplement pas l'unité. | `docs/taches/US59-annulation-reservation.md`, `backend/app/services/ateliers.py` (`DELAI_ANNULATION`, `annuler_reservation`), `frontend/src/components/apprenant/ateliers/`, `backend/tests/test_annulation_reservation.py` | **Contradiction directe à arbitrer par le Product Owner** avant T9 : soit D-AT-6 reste (annulation < 24 h impossible), soit l'annulation < 24 h devient possible sans restitution (D-FAC-7). Aucun changement effectué. |
| **C-4** | D-FAC-6 énonce quatre conditions de réservation sans mentionner le niveau (R6), les chevauchements (R4/R5), l'atelier annulé/passé (R3) ni la langue de la formule (R13). Or les règles R1–R8/R14 du Sprint 8 sont actives et R13 était reportée au Sprint 9. | `docs/qa/validation-sprint-8-ateliers-reservations.md`, `backend/app/services/regles_ateliers.py` (`langue_incluse`), `backend/app/services/ateliers.py`, `docs/taches/US58-reservation-ateliers.md` | Confirmer que D-FAC-6 est une liste de conditions d'abonnement/quota **s'ajoutant** aux règles Sprint 8, et préciser le sort de R13 (langue incluse dans la formule) pour le Sprint 9. Ne pas désactiver R6 ni les autres règles actives. |
| **C-5** | Le code d'annulation d'un atelier par le centre restitue toujours le quota, quel que soit le délai ; P-FAC-2 indique que les exceptions (annulation par l'administrateur ou le formateur) restent à préciser. | `backend/app/services/ateliers.py` (`annuler_atelier`), `backend/app/services/regles_ateliers.py` (`reservation_consomme`) | Comportement dormant (quota non actif, D-AT-3) mais déjà orienté : ne pas le présenter comme une règle validée et ne pas le modifier avant arbitrage de P-FAC-2. |
| **C-6** | La consigne indique qu'aucun abonnement actif ne nécessite de migration fonctionnelle, alors que le code crée des abonnements `ACTIF` à chaque inscription et dans le seed de démonstration. | `backend/app/api/routes/auth.py`, `backend/app/seed.py`, `docs/fonctionnalites/02-backend.md` | Vérifier le contenu réel des bases avant toute future migration ; aucune règle de reprise/migration (P-FAC-4). |
| **C-7** | L'abonnement de démonstration a `date_fin = aujourd'hui + 365 jours` alors que la formule Luxe dure 3 mois ; il est en `ACTIF`. | `backend/app/seed.py`, `docs/fonctionnalites/03-base-de-donnees.md` (§ 5.3) | Écart déjà documenté comme « trompeur en démonstration » ; à examiner avant migration/seed. Aucune modification effectuée. |
| **C-8** | D-AT-3 du Sprint 8 disposait « pas d'abonnement ni de quota avant le Sprint 9 » ; D-FAC-6 active de nouvelles conditions pour le Sprint 9. | `docs/taches/US57-disponibilite-ateliers.md`, `docs/qa/validation-sprint-8-ateliers-reservations.md`, `docs/api/contrat-frontend.md` (lignes 1304–1306) | Évolution planifiée et non contradiction de fond : les tests et le contrat qui attestent le non-blocage devront être mis à jour dans les tâches du Sprint 9. |

---

## 7. Décision d'ensemble et suivi

### 7.1 Conditions de démarrage des développements

| Condition | État |
|---|---|
| D-FAC-1 à D-FAC-8 documentées et statut `VALIDÉE` | ☑ |
| Décisions en attente P-FAC-1 à P-FAC-4 clairement isolées | ☑ |
| Impacts par couche documentés | ☑ |
| Contradictions C-1 à C-8 signalées | ☑ |
| Présent document relu et validé par le Product Owner | ☐ — à faire avant T9-02, T9-03, T9-08 |
| Contradiction C-3 arbitrée (annulation < 24 h) | ☐ — bloque le volet annulation/quota |
| Contradiction C-4 arbitrée (conditions et R13) | ☐ — bloque le volet réservation |
| Décisions P-FAC-1 à P-FAC-4 tranchées | ☐ — non bloquantes pour le périmètre validé, bloquantes pour toute règle correspondante |
| Aucune modification fonctionnelle ou migration réalisée dans cette tâche | ☑ |

### 7.2 Références consultées

- `docs/decisions/decisions-sprint6-partie1-tts.md` (format et niveau de détail)
- `docs/decisions/gestion_pedagogique_decisions.md`
- `docs/qa/validation-sprint-8-ateliers-reservations.md`
- `docs/taches/US57-disponibilite-ateliers.md`, `docs/taches/US58-reservation-ateliers.md`,
  `docs/taches/US59-annulation-reservation.md`
- `docs/api/contrat-frontend.md`, `docs/architecture/02-backend.md`
- `docs/fonctionnalites/02-backend.md`, `docs/fonctionnalites/03-base-de-donnees.md`,
  `docs/fonctionnalites/04-frontend.md`
- `backend/app/models/facturation.py`, `backend/app/models/ateliers.py`, `backend/app/models/enums.py`,
  `backend/app/models/roles.py`
- `backend/app/api/routes/auth.py`, `backend/app/api/routes/formules.py`,
  `backend/app/api/routes/ateliers.py`, `backend/app/api/routes/statistiques.py`, `backend/app/api/router.py`
- `backend/app/services/ateliers.py`, `backend/app/services/regles_ateliers.py`,
  `backend/app/schemas/facturation.py`, `backend/app/seed.py`
- `backend/alembic/versions/20261126_ateliers_reservations.py`,
  `backend/alembic/versions/20261209_reservation_abonnement_nullable.py`
- `backend/tests/test_formules_statistiques.py`, `backend/tests/test_annulation_reservation.py`
- `frontend/src/types/abonnement.ts`, `frontend/src/lib/roles.ts`, `frontend/src/services/endpoints.ts`,
  `frontend/src/services/formule.mapper.ts`, `frontend/src/services/abonnement.mapper.ts`,
  `frontend/src/components/auth/FormulePicker.tsx`, `frontend/src/components/apprenant/ateliers/MesAteliersView.tsx`

### 7.3 Historique des modifications

| Date | Auteur | Modification |
|---|---|---|
| 26/12/2026 | Rédaction US170-PO | Création de la fiche : décisions D-FAC-1 à D-FAC-8, décisions en attente P-FAC-1 à P-FAC-4, impacts et contradictions ; aucune modification applicative |
| 31/12/2026 | Décision Product Owner / US176 | P-FAC-1 tranché pour le temps d'usage IA (`quota_heures`, appels décomptés/gratuits, calcul et refus) ; tokens toujours en attente ; D-FAC-5 et C-2 mis à jour ; renommage du libellé frontend « heures de cours » renvoyé à un ticket séparé. Historique du 26/12/2026 conservé. |
