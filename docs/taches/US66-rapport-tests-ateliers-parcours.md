# US66 — Rapport de tests QA : ateliers et parcours complet (Sprint 8)

Date : 2026-12-26
Branche : `fix/FE02-BE01-socle-ateliers-reservations-presences`
Commit : `24c1658` (`feat(ateliers): ajouter le suivi des présences et uniformiser les dates`)

## Verdict

Les suites automatisées sont **vertes** :

| Contrôle | Commande | Résultat |
|---|---|---:|
| Backend complet (PostgreSQL de test réelle) | `make test` | **653 réussis**, 0 échec |
| Frontend — typecheck, lint, Jest | `npm run check` | **OK**, 86 suites / **626 tests** verts |
| Build production Next.js | `npm run build` | **OK** (32 pages générées) |
| E2E Playwright (desktop et mobile) | `npm run test:e2e` | **470 réussis**, 16 ignorés, 0 échec (2,9 min) |

En revanche, la validation **fonctionnelle littérale** des critères US66-ST1 à US66-ST6 est
**partielle** : trois critères ne correspondent pas à l'état livré ou acté par le PO, et un point de
sécurité présente un code HTTP différent de celui demandé (sans fuite de données). Ils sont détaillés
dans « Écarts et points à trancher ».

## Détail par critère

### ST1 — Capacité, annulation d'atelier et délai d'annulation — couvert

- **Capacité atteinte** : `backend/tests/test_reservation_ateliers.py` (`TestReservationConfirmee`,
  `TestAtelierComplet`), `backend/tests/test_ateliers_service.py` (`TestReservation::test_complet_puis_ouvert`)
  et `backend/tests/test_ateliers_api.py` (`TestDisponibilite`). Un atelier plein renvoie **409**
  `ATELIER_COMPLET`, aucune réservation n'est créée, aucune ligne `EN_ATTENTE` n'apparaît (D-AT-2 : pas de
  liste d'attente), et une place libérée redevient réservable.
- **Annulation de l'atelier et trace** : `backend/tests/test_ateliers_service.py`
  (`TestAnnulation::test_annulation_de_l_atelier_par_le_centre`) et
  `backend/tests/test_ateliers_api.py` (`test_annulation_par_l_admin`). L'atelier passe `ANNULE`, ses
  réservations confirmées passent `ANNULEE`, et la base conserve `annulee_par`, `date_annulation` et
  `motif_annulation` ; une seconde annulation n'écrase pas la trace d'origine
  (`test_notifications_ateliers.py`).
- **Délai d'annulation** : `backend/tests/test_annulation_reservation.py` (`TestDelaiAnnulation`,
  `TestAnnulationAcceptee`, `TestRefus`) et `backend/tests/test_ateliers_service.py`
  (`TestAnnulation`). Les bornes sont vérifiées : 25 h et 24 h pile acceptées, 24 h moins une seconde,
  début de séance et séance commencée refusés en **409** `DELAI_ANNULATION_DEPASSE` (D-AT-6).

### ST2 — Présence, permissions et cohérence langue/niveau — partiel

- **Permissions couvertes** : `backend/tests/test_presences_api.py` (`TestConsultationPresences`,
  `TestEnregistrementPresence`) vérifie que le formateur responsable est seul à saisir, que
  l'administrateur consulte en lecture seule (403 sur `PUT`), qu'un autre formateur et un apprenant
  reçoivent 403, qu'un appel sans jeton reçoit 401, et qu'une réservation annulée ou d'un autre atelier
  est refusée sans écriture.
- **Cohérence langue/niveau couverte** : `backend/tests/test_ateliers_service.py`
  (`TestCreationAtelier`, `TestReservation`) vérifie que le formateur enseigne la langue de l'atelier,
  que le niveau existe dans le référentiel de cette langue, et que le niveau de l'apprenant atteint le
  niveau requis (`NIVEAU_INSUFFISANT` / `NIVEAU_INCONNU`).
- **Verrouillage temporel de la présence : non conforme au critère.** Le comportement livré autorise la
  saisie **sans restriction d'horaire** : c'est explicite dans le contrat
  (`docs/api/contrat-frontend.md`, `PUT /ateliers/{id_atelier}/reservations/{id_reservation}/presence`,
  « sans restriction d'horaire ») et verrouillé par le test existant
  `backend/tests/test_presences_api.py::TestEnregistrementPresence::test_saisie_possible_sans_restriction_de_date`
  (atelier passé, réponse 200). Il n'existe donc ni refus avant la séance ni gel après un délai.
  Voir écart E1.

### ST3 — Concurrence sur la dernière place — couvert

- `backend/tests/test_ateliers_service.py::TestConcurrence::test_deux_reservations_pour_la_derniere_place` :
  deux sessions réservent simultanément la dernière place d'un atelier de 8 places ; résultat
  `["ATELIER_COMPLET", "ok"]`, exactement 8 confirmées.
- `backend/tests/test_reservation_ateliers.py::TestConcurrence::test_reservations_simultanees_ne_depassent_jamais_la_capacite` :
  12 candidats simultanés sur un atelier de 10 places ; exactement 10 confirmations, 2 refus
  `ATELIER_COMPLET`, statut de l'atelier `COMPLET`.
- La capacité est aussi bornée en base par `ck_atelier_capacite_8_10`
  (`backend/tests/test_presence_ateliers.py::TestIntegriteAteliers`). Le verrou `FOR UPDATE` sur
  l'atelier et l'apprenant, décrit dans `docs/taches/US58-reservation-ateliers.md`, garantit
  `capacite_max` strictement respectée.

### ST4 — Ressources, exercices non publiés et confidentialité des scores — partiel

- **413 / 415 et absence de fichier en base** : seul le module **photo de profil** est concerné
  (`backend/tests/test_profil.py::TestPhoto::test_refuse_un_format_non_image_415_et_un_fichier_trop_lourd_413`).
  Le code refuse la taille et la signature avant toute écriture disque
  (`backend/app/services/photos.py`), et la base ne stocke qu'une URL (`photo_url`, `String(500)`),
  jamais d'octets. Le test vérifie les statuts 415 et 413, mais **n'assert pas explicitement** qu'aucun
  fichier ni champ n'a été écrit. Les **ressources pédagogiques d'atelier** (`ressource_atelier`,
  `exercice_atelier`, `tentative_atelier`) sont **hors périmètre** par décision PO du 2026-12-10
  (`docs/taches/US65-presence-ateliers.md`) : il n'existe pas de route à tester. Voir écarts E2 et E5.
- **Exercices non publiés masqués / hors parcours** : couvert par
  `backend/tests/test_banque_unique_exercices.py` (`TestSelectionDepuisLaBanque`) pour le diagnostic et
  le parcours : seuls les exercices `publié` du bon usage sont sélectionnés, les brouillons et les
  exercices réservés à l'autre usage sont exclus. Les réponses et corrigés ne sortent pas des lectures
  (`backend/tests/test_lecture_parcours.py`, `test_diagnostic_questions.py`).
- **Confidentialité des scores** : le cloisonnement effectif est testé, mais le code HTTP n'est pas
  toujours 403. Les accès hors rôle renvoient bien **403** (`test_lecture_parcours.py::test_formateur_refuse`,
  `test_bilan_session.py::test_un_apprenant_ne_lit_pas_les_bilans_formateur`,
  `test_parcours_correction.py::test_acces_refuse_hors_de_son_parcours` pour un formateur). En revanche,
  l'accès d'un apprenant à la tentative, au parcours ou à la réservation d'un **autre apprenant** renvoie
  **404** pour ne pas révéler l'existence de la ressource (doctrine OWASP rappelée dans
  `docs/taches/US57-disponibilite-ateliers.md`) : `test_diagnostic_reponses.py::test_refuse_une_tentative_d_un_autre_apprenant`,
  `test_diagnostic_scoring.py::test_refuse_une_tentative_appartenant_a_un_autre_apprenant`,
  `test_lecture_parcours.py::test_parcours_d_un_autre_apprenant_introuvable`,
  `test_bilan_session.py::test_parcours_d_un_autre_apprenant_introuvable`. Voir écart E3.

### ST5 — E2E complet et vérifications frontend — partiel

- `npm run check` : **OK** (typecheck, lint, 86 suites / 626 tests Jest).
- `npm run build` : **OK**.
- `npm run test:e2e` : **OK** — 470 tests réussis, 16 ignorés (tests conditionnels existants), 0 échec
  en 2,9 min sur desktop et mobile (sortie 0).
- **Couverture E2E existante** : `frontend/e2e/reservation-atelier.spec.ts` et
  `frontend/e2e/calendrier-ateliers.spec.ts` couvrent le catalogue, le calendrier, la fiche et la
  réservation côté apprenant ; `test-diagnostic.spec.ts`, `mon-parcours.spec.ts`,
  `liste-exercices-parcours.spec.ts`, `feedback-exercice-parcours.spec.ts`, `parcours-erreurs-ia.spec.ts`
  couvrent le test et le parcours ; `contenus.spec.ts` couvre la création de contenus par le formateur.
  Toutes ces E2E **interceptent l'API** : elles valident le rendu et les interactions, pas le câblage
  avec le backend réel.
- **Écart au scénario demandé** : il n'existe pas de scénario E2E unique
  « création atelier + ressource/quiz → réservation + réponse → présence + suivi ». La création et
  l'annulation d'atelier par l'administrateur ainsi que la saisie de présence par le formateur sont
  couvertes côté frontend uniquement par Jest
  (`frontend/src/components/admin/ateliers/__tests__/AteliersView.test.tsx`,
  `frontend/src/components/formateur/ateliers/__tests__/MesAteliersFormateurView.test.tsx`), et aucun
  écran/E2E de ressources d'atelier n'existe (hors périmètre US65). Voir écart E4.

### ST6 — Rapport de tests et documentation — livré

Ce document constitue le rapport de tests et la documentation de validation US66. Les décisions et
écarts ci-dessous sont à valider avant clôture ou adaptation du périmètre.

## Écarts et points à trancher

| ID | Critère | Comportement livré / preuve | Action attendue |
|---|---|---|---|
| E1 | ST2 : présence impossible avant séance, figée après délai | Saisie autorisée à tout moment, testée par `test_saisie_possible_sans_restriction_de_date` ; contrat « sans restriction d'horaire » | Trancher avec le PO : implémenter le verrou temporel (définir fenêtre et délai) ou corriger le critère. Non implémenté sans décision. |
| E2 | ST4 : ressources d'atelier 413/415, zéro fichier en base | Ressources d'atelier hors périmètre (US65, décision PO du 2026-12-10) ; seules les photos de profil ont 413/415 et stockent une URL | Confirmer le report ou planifier une US dédiée ; ajouter un test d'absence de fichier/écriture si on veut durcir le test photo existant. |
| E3 | ST4 : confidentialité des scores en 403 | 403 pour les mauvais rôles ; 404 pour la tentative/parcours/réservation d'un autre apprenant (non-divulgation, doctrine US57) | Confirmer que la confidentialité prime sur le code 403 littéral, ou changer les routes (non recommandé). |
| E4 | ST5 : E2E complet multi-rôles | E2E existants verts mais simulés (API interceptée) ; pas de scénario unique atelier → ressource/quiz → réservation → réponse → présence → suivi ; admin atelier et présence formateur couverts en Jest | Décider si un scénario E2E bout-en-bout réel (stack + backend) est attendu pour le Sprint 8, ou si la couverture actuelle par specs séparées suffit. Les ressources d'atelier restent dépendantes d'E2. |
| E5 | ST4 : assertion « zéro fichier » | Le test 413/415 vérifie les statuts ; l'absence d'écriture disque/BD repose sur l'ordre des contrôles et le schéma (`String(500)`), sans assertion dédiée | Ajouter une assertion sur le dossier média et `photo_url` après refus, si jugé nécessaire. |

## Reproductibilité

```bash
# Backend complet (PostgreSQL de test, 653 tests)
make test

# Frontend : typecheck, lint, Jest (86 suites / 626 tests)
cd frontend && npm run check

# Build production
cd frontend && npm run build

# E2E desktop + mobile
cd frontend && npm run test:e2e

# Tests ciblés ateliers / présences / parcours / photos
docker compose -f docker-compose.yml -f docker-compose.dev.yml run --rm --user "$(id -u):$(id -g)" backend \
  pytest tests/test_reservation_ateliers.py tests/test_annulation_reservation.py tests/test_ateliers_api.py \
  tests/test_ateliers_service.py tests/test_presences_api.py tests/test_presence_ateliers.py \
  tests/test_notifications_ateliers.py tests/test_banque_unique_exercices.py tests/test_profil.py \
  tests/test_lecture_parcours.py tests/test_diagnostic_reponses.py tests/test_diagnostic_scoring.py \
  tests/test_bilan_session.py tests/test_parcours_correction.py
```
