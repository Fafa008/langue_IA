# Validation QA — Sprint 8 : Ateliers, réservations et présences

Date de validation : 2026-12-26  
Branche : `fix/FE02-BE01-socle-ateliers-reservations-presences`  
Référence : HEAD `24c1658` (`feat(ateliers): ajouter le suivi des présences et uniformiser les dates`)  
Environnement : Docker Compose de développement + PostgreSQL de test dédiée (`centre_langues_test`) ; aucune opération sur la base de production.  
Statuts utilisés : `VALIDÉ`, `ÉCHEC`, `NON TESTÉ`, `BLOQUÉ`, `REPORTÉ AU SPRINT 9`.

## 1. Objectif

Auditer le module **Ateliers / Réservations / Présences** du Sprint 8 (règles R1 à R14, administration, réservation,
annulation, présence, sécurité/RBAC, concurrence et parcours A→E), compléter les tests manquants, corriger uniquement
les écarts autorisés sans modifier les décisions métier (D-AT-1, D-AT-2, D-AT-3, D-AT-4, D-AT-6, D-AT-7), puis
prononcer une validation explicite fondée sur des preuves exécutées et non sur la seule compilation.

## 2. Périmètre

### Inclus

- **US56** : CRUD administrateur des ateliers, capacité 8–10, salle, langue/niveau, annulation logique et trace.
- **US57** : disponibilité, statut calculé (`OUVERT` / `COMPLET` / `ANNULE`), places restantes, unicité, RBAC.
- **US58** : réservation par l'apprenant, capacité, sans abonnement ni quota au Sprint 8 (D-AT-3).
- **US59** : annulation par l'apprenant, délai de 24 h (D-AT-6), alias `POST …/annuler`, libération de place.
- **US60** : annulation par le centre avec motif, notifications et rappel 24 h (sans régression).
- **US61 / US62** : planning et fiche de réservation côté frontend (vues, filtres, refus 409, places).
- **US65** : table `presence`, consultation et saisie par le formateur responsable, lecture seule administrateur.
- Modèle SQLAlchemy, migration Alembic et contraintes/index PostgreSQL des tables `atelier`, `reservation`, `presence`.

### Exclu / hors périmètre

- R9, R10, R12, R13 : abonnements, quota, période et langue de formule → **REPORTÉ AU SPRINT 9** (D-AT-3).
- Ressources pédagogiques d'atelier (`ressource_atelier`, `exercice_atelier`, `tentative_atelier`) : décision PO
  du 2026-12-10, hors périmètre validé.
- Modification des décisions métier, refonte du module ou ajout de fonctionnalités.
- Base de production : jamais utilisée.

## 3. Architecture et classes

| Élément | Fichier | Rôle |
|---|---|---|
| Modèles `Atelier`, `Reservation`, `Presence` | `backend/app/models/ateliers.py` | Schéma SQLAlchemy, contraintes `CHECK`, index, relations |
| Énumérations | `backend/app/models/enums.py` | Statuts stockés en `SMALLINT` et exposés en texte |
| Règles pures | `backend/app/services/regles_ateliers.py` | Chevauchements, niveaux, disponibilité, quota (dormant) |
| Service métier | `backend/app/services/ateliers.py` | Création/modification/annulation, réservation, présence, verrous `FOR UPDATE` |
| Schémas Pydantic | `backend/app/schemas/ateliers.py` | Contrats d'entrée/sortie, validation, `extra="forbid"` |
| Routes | `backend/app/api/routes/ateliers.py` | Endpoints, contrôle des rôles, mapping `ErreurAtelier` → HTTP |
| Migrations | `backend/alembic/versions/20261126_ateliers_reservations.py`, `20261209_*`, `20261210_presence_ateliers.py`, `20261210_notif_ateliers.py` | Schéma, index unique partiel, colonnes d'annulation, présence, notifications |
| Frontend | `frontend/src/services/ateliers*.ts`, `frontend/src/components/**/ateliers/*`, `frontend/src/lib/atelier.ts` | Consommation du backend uniquement (pas d'appel IA direct) |
| Tests backend ateliers/présences | `backend/tests/test_ateliers_*.py`, `test_reservation_ateliers.py`, `test_annulation_reservation.py`, `test_presences_api.py`, `test_presence_ateliers.py`, `test_notifications_ateliers.py`, `test_regles_ateliers.py` | Couverture existante |
| Tests QA ajoutés | `backend/tests/test_qa_ateliers_fonctionnel.py`, `test_qa_ateliers_securite.py`, `test_qa_ateliers_concurrence.py`, `test_qa_ateliers_parcours.py` | Compléments fonctionnels, sécurité, concurrence et parcours A→E |

Relations vérifiées en base réelle :

- `atelier` : PK `id_atelier` ; FK `id_langue`, `id_niveau`, `id_formateur` en `RESTRICT` ; contraintes
  `ck_atelier_capacite_8_10`, `ck_atelier_duree_positive`, `ck_atelier_salle_non_vide` ; index
  `ix_atelier_formateur_date`, `ix_atelier_langue_niveau`, `ix_atelier_date_heure`.
- `reservation` : PK `id_reservation` ; FK `id_apprenant` (`CASCADE`), `id_atelier` (`RESTRICT`), `id_abonnement`
  nullable (`RESTRICT`), `annulee_par` (`SET NULL`) ; contraintes `ck_reservation_annulation_coherente`,
  `ck_reservation_dates_ordonnees` ; index unique partiel `uq_reservation_active` sur `(id_apprenant, id_atelier)`
  avec `WHERE statut <> 2`.
- `presence` : PK `id_presence` ; `id_reservation` unique, FK `reservation` (`CASCADE`) ;
  `statut_presence` par défaut `NON_RENSEIGNE` et contrainte `ck_presence_statut_connu` (1 à 4) ;
  `saisi_par` FK `utilisateur` (`SET NULL`) indexé ; `date_saisie_presence` non nulle.

Aucune cardinalité ni attribut supplémentaire n'a été inventé pour `Presence` : une ligne facultative au plus par
réservation, l'absence de ligne valant `NON_RENSEIGNE`.

## 4. Matrice des règles R1 → R14

| Règle | Libellé vérifié | Statut | Preuve(s) / tests |
|---|---|---|---|
| **R1** | Pas de chevauchement des ateliers d'un même formateur (création et modification, atelier annulé ignoré) | `VALIDÉ` | `test_ateliers_service.py::TestCreationAtelier::test_chevauchement_formateur`, `test_bout_a_bout_et_atelier_annule_ne_chevauchent_pas`, `TestModification::test_chevauchement_formateur_a_la_modification`, `TestConcurrence::test_deux_creations_concurrentes_ne_chevauchent_pas_pour_un_formateur` ; `test_qa_ateliers_fonctionnel.py::TestValidationModification::test_modification_entrainant_un_chevauchement_formateur` ; `test_ateliers_api.py::TestContrat::test_conflit_formateur_retourne_un_message_explicite` |
| **R2** | L'atelier est dans la langue enseignée par le formateur | `VALIDÉ` | `test_ateliers_service.py::TestCreationAtelier::test_formateur_qui_n_enseigne_pas_la_langue` ; `test_qa_ateliers_fonctionnel.py::TestValidationCreation::test_formateur_qui_n_enseigne_pas_la_langue` ; `test_ateliers_api.py::TestValidationCreation` (via service) |
| **R3** | Atelier à venir : pas de création/modification passée, pas de réservation d'un atelier commencé ou annulé | `VALIDÉ` | `test_ateliers_service.py::TestCreationAtelier::test_date_passee`, `TestReservation::test_atelier_annule`, `test_a_l_instant_exact_du_debut` ; `test_qa_ateliers_fonctionnel.py::TestValidationCreation::test_date_passee_refusee`, `test_date_sans_fuseau_refusee`, `TestValidationModification::test_modification_d_un_atelier_annule_refusee` ; `test_qa_ateliers_parcours.py::TestParcoursDAnnulationParLeCentre` |
| **R4** | Une seule réservation active par apprenant et par atelier (index unique partiel) | `VALIDÉ` | `test_ateliers_service.py::TestContraintesBase::test_index_unique_partiel` ; `test_presence_ateliers.py::TestIntegriteAteliers::test_une_seule_reservation_active_par_apprenant_et_atelier` ; `test_ateliers_api.py::TestDisponibilite::test_double_reservation_active_refusee` ; `test_qa_ateliers_concurrence.py::TestConcurrenceReservations::test_meme_apprenant_deux_demandes_simultanees_sur_le_meme_atelier` ; `test_qa_ateliers_fonctionnel.py::TestReservationsComplement::test_nouvelle_reservation_apres_annulation_du_meme_apprenant` |
| **R5** | Pas de chevauchement des réservations d'un même apprenant | `VALIDÉ` | `test_ateliers_service.py::TestReservation::test_chevauchement_apprenant`, `TestConcurrence::test_deux_reservations_simultanees_d_un_apprenant_ne_chevauchent_pas` ; `test_qa_ateliers_fonctionnel.py::TestReservationsComplement::test_chevauchement_des_reservations_de_l_apprenant_refuse`, `test_annulation_libere_un_creneau_pour_un_autre_atelier` |
| **R6** | Niveau requis atteint ; niveau courant issu du dernier diagnostic terminé ; niveau inconnu/insuffisant refusé | `VALIDÉ` | `test_ateliers_service.py::TestReservation::test_niveau_insuffisant`, `test_niveau_egal_au_niveau_requis`, `test_niveau_inconnu_sans_diagnostic_dans_la_langue`, `TestCreationAtelier::test_niveau_hors_referentiel_de_la_langue` ; `test_qa_ateliers_fonctionnel.py::TestValidationCreation`, `TestReservationsComplement::test_le_dernier_diagnostic_termine_determine_le_niveau_courant` ; `test_regles_ateliers.py` (comparaison de niveaux) |
| **R7** | Annulation de l'atelier par le centre : `ANNULE` définitif, réservations confirmées `ANNULEE`, trace `annulee_par` / `date_annulation` / motif conservée, idempotence | `VALIDÉ` | `test_ateliers_service.py::TestAnnulation::test_annulation_de_l_atelier_par_le_centre` ; `test_ateliers_api.py::TestContrat::test_annulation_par_l_admin` ; `test_qa_ateliers_parcours.py::TestParcoursDAnnulationParLeCentre::test_annulation_centre_avec_motif_annule_reservations_et_rend_atelier_non_reservable` ; `test_notifications_ateliers.py` |
| **R8** | Salle obligatoire et non vide, texte libre limité à 100 caractères | `VALIDÉ` | `test_ateliers_service.py::TestCreationAtelier::test_salle_vide`, `TestContraintesBase::test_salle_vide_refusee_en_base` ; `test_qa_ateliers_fonctionnel.py::TestValidationCreation::test_salle_obligatoire` (chaînes vides/espaces), `TestValidationModification::test_salle_videe_refusee` ; contrainte PostgreSQL `ck_atelier_salle_non_vide` vérifiée |
| **R9** | Abonnement actif requis pour réserver | `REPORTÉ AU SPRINT 9` | Décision D-AT-3 (US57/US58) : la réservation ne dépend pas d'un abonnement, `reservation.id_abonnement` reste `NULL`. Non-blocage prouvé par `test_ateliers_service.py::TestReservation::test_sans_abonnement`, `test_abonnement_expire_ne_bloque_pas`, `test_plusieurs_abonnements_actifs` ; règle pure dormante dans `regles_ateliers.py` |
| **R10** | Quota d'ateliers disponible | `REPORTÉ AU SPRINT 9` | Décision D-AT-3 : aucun quota appliqué. Preuve de non-régression : `test_ateliers_service.py::TestReservation::test_quota_epuise_ne_bloque_pas`, `TestAnnulation::test_annulation_sans_abonnement_ne_signale_pas_de_restitution` ; `test_regles_ateliers.py::TestQuota` (règles pures conservées pour le Sprint 9) |
| **R11** | Délai d'annulation de 24 h par l'apprenant (actif, D-AT-6) ; restitution du quota à 24 h (reportée, D-AT-3) | `VALIDÉ` (volet 24 h) — restitution quota `REPORTÉ AU SPRINT 9` | **Volet actif** : `test_annulation_reservation.py::TestDelaiAnnulation` (25 h et 24 h pile acceptées ; 24 h moins une seconde, début et séance commencée refusés en 409 `DELAI_ANNULATION_DEPASSE` avec message exact), `test_qa_ateliers_parcours.py::TestParcoursBAnnulationAnticipee`, `TestParcoursCAnnulationTardive` ; trace `annulee_par` / `date_annulation` et place libérée. **Volet quota** : `quota_restitue` renvoie `null` sans abonnement, aucune réactivation de quota/abonnement |
| **R12** | L'atelier a lieu pendant la période de l'abonnement imputé | `REPORTÉ AU SPRINT 9` | Décision D-AT-3 ; preuve de non-blocage : `test_ateliers_service.py::TestReservation::test_hors_periode_de_l_abonnement` (réservation acceptée sans imputation). Règle pure `atelier_dans_periode` testée mais non activée |
| **R13** | Langue de l'atelier incluse dans la formule | `REPORTÉ AU SPRINT 9` | Décision D-AT-3 ; preuve de non-blocage : `test_ateliers_service.py::TestReservation::test_langue_non_incluse_dans_la_formule` (réservation acceptée sans imputation). Règle pure `langue_incluse` conservée pour le Sprint 9 |
| **R14** | Capacité d'un atelier comprise entre 8 et 10 places, jamais sous le nombre de confirmées | `VALIDÉ` | `test_ateliers_service.py::TestContraintesBase::test_capacite_hors_8_10_refusee_en_base`, `test_capacite_8_et_10_acceptees` ; `TestCreationAtelier::test_capacite_invalide` ; `TestModification::test_capacite_sous_les_confirmees`, `test_capacite_augmentee_rouvre_un_atelier_complet` ; `test_qa_ateliers_fonctionnel.py::TestValidationCreation::test_capacite_hors_8_10_refusee`, `TestValidationModification::test_capacite_inferieure_aux_confirmes_refusee` ; `test_presence_ateliers.py::TestIntegriteAteliers::test_capacite_hors_8_10_refusee` ; contrainte PostgreSQL `ck_atelier_capacite_8_10` |

Aucune règle du Sprint 8 n'est laissée en `NON TESTÉ`, `BLOQUÉ` ou `ÉCHEC`.

## 5. Tests fonctionnels

### Couverture existante consolidée

- `backend/tests/test_ateliers_service.py` : contraintes, création, modification (avec/sans inscrits, capacité,
  chevauchement, atelier annulé), réservation (niveau, créneau, complet, réouverture), annulation centre/apprenant,
  concurrence.
- `backend/tests/test_ateliers_api.py` : droits par rôle, contrat HTTP, validation, pagination, filtres, fiche détail,
  parcours apprenant, disponibilité.
- `backend/tests/test_reservation_ateliers.py` : capacité de bout en bout, atelier complet `409 ATELIER_COMPLET`,
  aucune ligne `EN_ATTENTE`, place libérée réservable, concurrence 12 candidats / 10 places.
- `backend/tests/test_annulation_reservation.py` : `DELETE` et alias `POST`, bornes 24 h, refus, 404/403/401,
  persistance de l'auteur et de la date, place rendue, atelier complet rouvert.
- `backend/tests/test_presences_api.py` et `backend/tests/test_presence_ateliers.py` : consultation, saisie
  idempotente d'une unique présence, refus des rôles non autorisés, refus `NON_RENSEIGNE`, réservation non confirmée
  ou d'un autre atelier, contraintes et réversibilité de migration.
- `backend/tests/test_notifications_ateliers.py` : annulation avec motif, destinataires confirmés, idempotence,
  rappel 24 h sans doublon, taches de fond.
- `backend/tests/test_regles_ateliers.py` : règles pures, disponibilité, niveaux, quota (règles conservées).

### Compléments QA ajoutés (41 tests, tous verts)

| Fichier | Tests | Apport |
|---|---:|---|
| `backend/tests/test_qa_ateliers_fonctionnel.py` | 19 | Validation création/modification (capacité 7/11, salle vide/espaces, durées 0/-15/601, date passée/sans fuseau, formateur mauvaise langue, chevauchement formateur, modification d'un atelier annulé, champs libres avec inscrits, capacité sous les confirmés), nouvelle réservation après annulation, chevauchement apprenant, libération de créneau, niveau courant depuis le dernier diagnostic |
| `backend/tests/test_qa_ateliers_securite.py` | 11 | Toutes les routes ateliers protégées contre absence/invalidité/expiration de jeton et jeton de réinitialisation ; suspension immédiate d'un compte ; formateur sans `workshops:manage` ; administrateur sans `workshops:manage` ; formateur autre que responsable ; rôle non autorisé refusé avant révélation de l'existence ; admin lecture seule ; annulation d'une réservation d'autrui en 404 sans fuite ; couplage atelier/réservation sur présence ; identifiants inexistants en 404 ; cloisonnement apprenant/formateur |
| `backend/tests/test_qa_ateliers_concurrence.py` | 6 | Même apprenant : deux réservations simultanées sur le même atelier → un seul succès ; capacité sur 8 places : 5 candidats simultanés pour 1 place → 1 succès / 4 `ATELIER_COMPLET` ; deux annulations simultanées de la même réservation → une seule effective, trace conservée ; réservation et annulation centre simultanées → état cohérent ; deux modifications simultanées du même atelier → les deux changements conservés ; deux saisies de présence simultanées → une seule ligne |
| `backend/tests/test_qa_ateliers_parcours.py` | 5 | **Parcours A** : création admin → visibilitéliste/détail → réservation → places et « mes réservations » ; **Parcours B** : annulation anticipée > 24 h → trace, place libérée, autre apprenant peut réserver ; **Parcours C** : annulation < 24 h → 409, message exact, état inchangé ; **Parcours D** : annulation centre avec motif → atelier/ réservations annulés, non réservable, historique cohérent, présences vides ; **Parcours E** : cohérence multi-rôles admin/formateur/apprenant, isolation d'un autre formateur, saisie de présence par le formateur responsable, refus de saisie par apprenant/admin |

## 6. Sécurité

- **Authentification** : toutes les routes ateliers réservées aux utilisateurs connectés ; jetons absents, invalides,
  expirés ou de réinitialisation refusés en **401** sur l'ensemble des routes (`test_qa_ateliers_securite.py::TestJetons`).
- **Révocation immédiate** : suspension d'un compte (`SUSPENDU`) → accès refusé en **401** dès la requête suivante
  (`test_suspension_du_compte_revoque_immediatement_le_jeton`), conformément au contrat JWT `sub`/`usage` relu en base.
- **RBAC** :
  - gestion atelier : permission `workshops:manage` **et** rôle `ADMINISTRATEUR` ; un formateur même doté de la
    permission reste refusé en 403 ; un administrateur privé de permission est refusé en 403 ;
  - réservation / annulation / mes réservations : apprenant seul ;
  - planning formateur et présence : formateur seul, responsable de l'atelier pour l'écriture ;
  - inscrits et présences : formateur responsable ou administrateur en lecture seule ; autres rôles 403.
- **Cloisonnement des données** : une réservation d'un autre apprenant renvoie 404 `RESERVATION_INTROUVABLE`
  (non-divulgation), aucune réservation n'est modifiée ; les inscrits n'exposent ni e-mail ni mot de passe ; le
  couplage `id_atelier` / `id_reservation` est contrôlé sur la présence (404 sinon).
- **Correction appliquée** : les routes `GET /ateliers/{id}/inscrits` et `GET /ateliers/{id}/presences` contrôlent
  désormais le rôle **avant** la lecture de l'atelier, de sorte qu'un rôle non autorisé reçoive 403 `Droits
  insuffisants.` même sur un identifiant inexistant, sans révéler l'existence de la ressource
  (`test_role_non_autorise_refuse_avant_de_reveler_l_existence_de_l_atelier`).
- **Validation d'entrée** : schémas `extra="forbid"`, aucun champ statut/date/auteur/abonnement fourni par le client,
  fuseaux exigés (`AwareDatetime`).

## 7. Concurrence (PostgreSQL réelle)

Mécanismes vérifiés dans `backend/app/services/ateliers.py` :

- Verrou `SELECT … FOR UPDATE` sur l'atelier pendant la réservation, l'annulation et l'annulation centre ;
- Verrou `FOR UPDATE` sur l'apprenant pendant la réservation et sur la réservation pendant l'annulation/présence ;
- Index unique partiel `uq_reservation_active` comme dernier filet contre deux réservations actives simultanées.

Preuves exécutées en sessions/threads distinctes :

| Scénario | Résultat attendu | Test |
|---|---|---|
| 12 candidats simultanés pour 10 places | Exactement 10 succès, 2 `ATELIER_COMPLET`, atelier `COMPLET`, jamais de dépassement | `test_reservation_ateliers.py::TestConcurrence` |
| 5 candidats simultanés pour la dernière place de 8 | 1 succès, 4 `ATELIER_COMPLET`, 8 confirmées | `test_qa_ateliers_concurrence.py::TestConcurrenceReservations::test_plusieurs_reservations_simultanees_ne_depassent_pas_la_capacite` |
| Même apprenant, deux réservations simultanées du même atelier | 1 succès, 1 `DOUBLE_RESERVATION`, une seule ligne | `test_meme_apprenant_deux_demandes_simultanees_sur_le_meme_atelier` |
| Même apprenant, deux réservations simultanées d'ateliers chevauchants | 1 succès, 1 `CHEVAUCHEMENT_APPRENANT` | `test_ateliers_service.py::TestConcurrence::test_deux_reservations_simultanees_d_un_apprenant_ne_chevauchent_pas` |
| Deux créations simultanées chevauchant pour un formateur | 1 succès, 1 `CHEVAUCHEMENT_FORMATEUR` | `test_ateliers_service.py::TestConcurrence::test_deux_creations_concurrentes_ne_chevauchent_pas_pour_un_formateur` |
| Deux annulations simultanées de la même réservation | Une seule effective, `ANNULEE`, trace auteur/date conservée | `test_deux_annulations_simultanees_de_la_meme_reservation` |
| Réservation et annulation centre simultanées | État final cohérent, aucune réservation confirmée sur atelier annulé | `test_reservation_et_annulation_par_le_centre_simultanees` |
| Deux modifications simultanées du même atelier | Les deux changements sont conservés (pas d'écrasement) | `test_deux_modifications_simultanees_du_meme_atelier_conserve_les_deux_changements` |
| Deux saisies simultanées de présence | Une seule ligne `presence`, date et auteur renseignés | `test_deux_saisies_simultanees_conservent_une_seule_presence` |

## 8. E2E et frontend

- `npm run check` : **OK** — typecheck, ESLint et Jest (**86 suites, 626 tests réussis**).
- `npm run build` : **OK** — build de production Next.js généré (32 pages).
- `npm run test:e2e` : **470 réussis, 16 ignorés, 0 échec**, desktop et mobile, durée ≈ 2,9 min.
- Specs ateliers : `frontend/e2e/reservation-atelier.spec.ts` (fiche complète, réservation et décrément des places,
  dernière place depuis le calendrier, 409 complet, 409 déjà inscrit, atelier déjà complet, accessibilité Axe) et
  `frontend/e2e/calendrier-ateliers.spec.ts` (vues semaine/mois, filtres, navigation, erreur, accessibilité et
  absence de débordement horizontal).
- Limite documentée : ces E2E interceptent l'API (mode simulé) ; le parcours intégral multi-rôles avec backend réel
  est couvert côté API/PostgreSQL par `test_qa_ateliers_parcours.py`, pas par un scénario Playwright unique connecté
  au backend.

## 9. Anomalies constatées

| ID | Sévérité | Description | Traitement |
|---|---|---|---|
| A1 | Mineure (sécurité) | `GET /ateliers/{id}/inscrits` et `GET /ateliers/{id}/presences` lisaient l'atelier avant de vérifier le rôle : un rôle non autorisé obtenait 404 sur un atelier inexistant au lieu de 403, ce qui distinguait existence et inexistence | **Corrigée** dans `backend/app/api/routes/ateliers.py` (contrôle du rôle avant `lire_atelier`) et couverte par un test dédié |
| A2 | Information (hors périmètre Sprint 8) | `alembic check` signale une dérive préexistante hors ateliers : table `migration_question_exercice` non modélisée et nullable de `reponse.id_exercice` | **Non corrigée** : hors périmètre ateliers, aucune migration ateliers concernée ; à traiter dans le lot exercices |
| A3 | Contractuelle (décision/écart US65) | La saisie de présence n'a pas de restriction d'horaire (autorisée même après la séance) | **Non modifiée** : comportement acté et testé (`test_saisie_possible_sans_restriction_de_date`) ; écart US66 documenté à trancher avec le PO |
| A4 | Périmètre | Ressources pédagogiques d'atelier (`ressource_atelier`, `exercice_atelier`, `tentative_atelier`) absentes | **Hors périmètre** par décision PO du 2026-12-10 |

Aucune anomalie bloquante ni échec fonctionnel sur les règles R1 à R14 actives n'a été constaté.

## 10. Corrections apportées

1. `backend/app/api/routes/ateliers.py` : ajout du contrôle de rôle en tête de `inscrits` et `presences_atelier`
   (403 avant révélation de l'existence de l'atelier). Aucun changement de logique métier ni de décision PO.
2. Ajout des quatre suites de tests QA :
   - `backend/tests/test_qa_ateliers_fonctionnel.py` ;
   - `backend/tests/test_qa_ateliers_securite.py` ;
   - `backend/tests/test_qa_ateliers_concurrence.py` ;
   - `backend/tests/test_qa_ateliers_parcours.py`.
3. Rédaction du présent rapport `docs/qa/validation-sprint-8-ateliers-reservations.md`.

Aucun autre fichier applicatif n'a été modifié ; les modifications locales préexistantes (`Makefile`, documents
`docs/` et `ia-service/tests/test_config_llm.py`) ont été préservées. Aucun commit ni push n'a été effectué.

## 11. Vérifications techniques exécutées

| Vérification | Commande / méthode | Résultat |
|---|---|---|
| Backend complet (PostgreSQL réelle, migrations Alembic, couverture des règles) | `make test` | **694 réussis**, 0 échec, 2 avertissements (dont 1 `PytestCollectionWarning` préexistant hors nouveaux tests) |
| QA ciblée nouveaux tests | `pytest` sur les 4 fichiers `test_qa_ateliers_*.py` | **41 réussis** |
| Ruff (lint + format) backend | `ruff check . && ruff format --check .` | **OK**, 151 fichiers formatés conformes |
| Frontend typecheck + lint + Jest | `npm run check` | **OK**, 86 suites / 626 tests |
| Build production Next.js | `npm run build` | **OK** |
| E2E Playwright desktop + mobile | `npm run test:e2e` | **470 réussis**, 16 ignorés, 0 échec |
| Tête de migration Alembic | `alembic heads` / `alembic current` | Tête unique **`20261210_notif_ateliers (head)`**, base de dev alignée |
| Réversibilité migration présence | `test_presence_ateliers.py::TestMigration::test_migration_reversible` dans `make test` | **OK** : downgrade puis upgrade head, constraints/FK conservées |
| Contraintes et index PostgreSQL | Requêtes `pg_constraint` / `pg_indexes` sur `atelier`, `reservation`, `presence` | **Conformes** : contraintes CHECK/FK attendues, `presence_id_reservation_key`, `uq_reservation_active` partiel `WHERE statut <> 2`, index présents |
| Docker Compose | `docker compose … ps` | Conteneurs `backend`, `frontend`, `db`, `redis`, `ia-service` **running** |
| Cohérence modèle / migrations | `alembic check` | Dérive préexistante hors ateliers (A2) ; aucune dérive sur `atelier`, `reservation`, `presence` |

## 12. Anomalies restantes

- **A2 (hors périmètre)** : dérive `alembic check` sur `migration_question_exercice` et `reponse.id_exercice`
  (module exercices). Ne concerne pas les tables du Sprint 8 et n'empêche pas la validation ateliers.
- **A3 (écart de critère US66, comportement acté)** : absence de restriction horaire de saisie de présence,
  conforme au contrat actuel et à `test_saisie_possible_sans_restriction_de_date` ; décision PO requise pour un
  éventuel verrouillage ultérieur.
- **A4 (hors périmètre)** : ressources pédagogiques d'atelier reportées hors Sprint 8.
- **Limite E2E** : pas de scénario Playwright unique multi-rôles connecté au backend réel ; couverture équivalente
  assurée au niveau API/PostgreSQL par `test_qa_ateliers_parcours.py`.
- **Règles R9, R10, R12, R13 et volet restitution de quota de R11** : volontairement non activées au Sprint 8
  (D-AT-3), à reprendre au **Sprint 9**.

Aucune anomalie restante ne touche les règles actives R1–R8, R11 (délai 24 h) et R14, ni la sécurité, ni la
concurrence, ni les parcours A→E.

## 13. Conclusion

Toutes les règles R1 à R14 du Sprint 8 ont été confrontées à l'implémentation et à des tests exécutés sur une vraie
PostgreSQL : les règles actives sont **VALIDÉES** avec preuves, les règles d'abonnement/quota (R9, R10, R12, R13 et
restitution de quota de R11) sont **REPORTÉES AU SPRINT 9** par décision PO et ne bloquent pas le Sprint 8. Les 694
tests backend, les 626 tests frontend, le typecheck, le lint, le build Next.js, les 470 tests E2E et les vérifications
de migration/contraintes/index sont verts. La seule anomalie de sécurité détectée (A1) a été corrigée et couverte.

**SPRINT 8 : VALIDÉ**
