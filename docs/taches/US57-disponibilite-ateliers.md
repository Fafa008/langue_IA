# US57 — Vérification de la disponibilité des ateliers

## Périmètre

Le système vérifie la disponibilité d'un atelier avant toute réservation (places, capacité, unicité, droits d'accès) afin d'éviter les conflits. Couche : back (service de disponibilité).

## Décisions actées avec le PO (US57-ST1, 2026-12-10)

- **D-AT-2 — Capacité atteinte** : pas de liste d'attente. Réserver un atelier complet est refusé avec une erreur **409** `ATELIER_COMPLET`. Le statut de réservation `EN_ATTENTE` reste réservé à une future liste d'attente, reportée.
- **D-AT-3 — Pas de quota avant le Sprint 9** (historique US57) : la réservation ne dépendait ni d'un abonnement ni d'un quota. Aucun abonnement n'était imputé (`reservation.id_abonnement` devenait nullable) et les codes `ABONNEMENT_INACTIF`, `QUOTA_EPUISE`, `LANGUE_NON_INCLUSE` et `HORS_PERIODE_ABONNEMENT` n'étaient plus renvoyés. Ce retrait, d'abord préparé pour l'US58, était livré par l'US57. **LEVÉE PAR US175** : la réservation est de nouveau imputée à l'abonnement actif et les quatre codes sont rendus (voir « Changements US175 »).
- **Cloisonnement par rôle** : réponse **403** pour tout accès hors périmètre de rôle (réservation et « mes réservations » réservées à l'apprenant ; gestion des ateliers réservée à l'administrateur ; inscrits d'un atelier visibles par son formateur et par l'administrateur seulement).
- **Exception justifiée** : la réservation d'un autre apprenant renvoie **404** `RESERVATION_INTROUVABLE`, et non 403, pour ne pas révéler son existence (pratique OWASP).

## Règles de disponibilité appliquées

Ordre des contrôles avant une réservation ([services/ateliers.py](../../backend/app/services/ateliers.py), `_verifier_reservation`) :

1. L'atelier n'est pas annulé (`ATELIER_NON_OUVERT`) et n'a pas commencé (`ATELIER_PASSE`).
2. Le niveau de l'apprenant atteint le niveau requis (`NIVEAU_INCONNU`, `NIVEAU_INSUFFISANT`).
3. Unicité : pas déjà de réservation active sur cet atelier (409 `DOUBLE_RESERVATION`), avec en dernier filet l'index unique partiel `uq_reservation_active`. L'apprenant n'a pas non plus d'atelier qui chevauche celui-ci (409 `CHEVAUCHEMENT_APPRENANT`).
4. Abonnement actif (`ABONNEMENT_INACTIF`) ; plusieurs abonnements actifs est l'anomalie R37, journalisée et refusée sans choix arbitraire.
5. L'atelier a lieu dans la période de l'abonnement (`HORS_PERIODE_ABONNEMENT`).
6. La langue de l'atelier est incluse dans la formule (`LANGUE_NON_INCLUSE`).
7. Quota d'ateliers restant (`QUOTA_EPUISE`).
8. Places : le nombre de réservations confirmées est inférieur à la capacité (409 `ATELIER_COMPLET`).

Concurrence : la ligne de l'atelier est verrouillée pendant la réservation et l'annulation (pas de sur-réservation), et celle de l'apprenant pendant ses réservations (pas de doublon ni de chevauchement entre deux requêtes simultanées).

## Changements US57

- **Statut calculé (ST2)** : la nouvelle règle pure `statut_disponibilite` ([regles_ateliers.py](../../backend/app/services/regles_ateliers.py)) calcule `OUVERT`, `COMPLET` ou `ANNULE` à partir de la capacité et des réservations confirmées. Les réponses `AtelierOut` (liste, détail, administration, espace formateur) l'utilisent avec `places_restantes`. Le statut enregistré reste mis à jour à chaque réservation, annulation ou modification de capacité (il sert au filtre `statut`), mais l'API ne dépend plus de lui. Aucun schéma d'entrée n'accepte le statut.
- **Pas de quota (D-AT-3), historique US57** : réservation sans abonnement. Migration `20261209_res_abonnement_null` (`reservation.id_abonnement` nullable, placée après `20261210_presence`) ; `quota_restitue` valait `null` pour une réservation sans abonnement. Côté frontend : messages d'annulation et mock de démonstration sans quota. US175 réactive le quota ; voir « Changements US175 ».
- **Unicité (ST3) et cloisonnement (ST4)** : les règles existaient déjà ; elles sont maintenant couvertes de bout en bout par des tests API.
- Contrat frontend mis à jour (règles de la section « Ateliers et réservations »).

## Changements US175 — réactivation des quotas à la réservation

US175 réactive les règles R9, R10, R11, R12 et R13 reportées au Sprint 9 (D-AT-3 est levée) ; aucune migration
n'est nécessaire (`reservation.id_abonnement` est déjà nullable et lié à `abonnement`).

- **Imputation** : `reserver` écrit `reservation.id_abonnement` avec l'identifiant de l'abonnement actif validé.
  Les anciennes réservations à `id_abonnement` NULL ne sont jamais rattachées ni rattrapées : elles ne consomment
  pas de quota et leur annulation renvoie `quota_restitue: null`.
- **Ordre des contrôles** (source unique : `_verifier_reservation`, docstring) : atelier annulé/passé, niveau,
  double réservation/chevauchement, abonnement actif, période, langue de la formule, quota, capacité. Le premier
  échec l'emporte ; `reserver` et `raison_non_reservable` passent par cette même fonction.
- **Quota** : calculé par `quota_atelier_restant(abonnement, réservations imputées)` à partir de
  `abonnement.quota_ateliers`. Une réservation confirmée ou annulée par l'apprenant à moins de 24 h consomme ;
  une annulation à 24 h ou plus (24 h pile comprises) ou une annulation de l'atelier par le centre restitue.
  Aucun compteur décrémenté en base n'est ajouté : le reliquat est calculé.
- **R37** : plusieurs abonnements actifs sont une anomalie de données ; la réservation est refusée
  (`ABONNEMENT_INACTIF`) et le logger `app.services.regles_ateliers` journalise les identifiants d'abonnement
  seulement, sans choix arbitraire ni `[0]`/`first()`/tri.
- **Concurrence** : les verrous atelier puis apprenant, leurs requêtes et leur ordre d'acquisition sont inchangés ;
  la lecture de l'abonnement et le calcul du quota se font après ces verrous, sans `commit`/`flush` ajouté
  avant l'écriture.
- **API** : les codes `ABONNEMENT_INACTIF`, `QUOTA_EPUISE`, `LANGUE_NON_INCLUSE` et `HORS_PERIODE_ABONNEMENT`
  sont rendus en 422 par le mécanisme existant (`_ERREURS_ATELIER_HTTP` puis le gestionnaire d'exception,
  réponse `{"detail": ..., "code": ...}`). `quota_restitue` vaut `true`/`false` selon le délai quand la
  réservation a un abonnement, et `null` seulement pour une réservation sans abonnement (héritée).
- **Tests** : les tests « sans abonnement ni quota » sont remplacés par des refus et des couvertures de quota ;
  nouveaux tests de priorité, de `raison_non_reservable` identique à `reserver`, de quota 1 puis 0, d'annulation
  à 24 h 01/24 h 00/23 h 59, d'annulation par le centre et de concurrence (deux réservations simultanées avec
  un seul quota restant).

## Matrice d'accès (ST4)

| Route | Apprenant | Formateur | Administrateur |
|---|---|---|---|
| `GET /ateliers`, `GET /ateliers/{id}` | ✅ | ✅ | ✅ |
| `POST /ateliers`, `PATCH /ateliers/{id}`, `POST /ateliers/{id}/annuler` | 403 | 403 (même avec `workshops:manage`) | ✅ |
| `POST /ateliers/{id}/reservations`, `GET /reservations/mes` | ✅ | 403 | 403 |
| `POST /reservations/{id}/annuler` | ✅ la sienne ; 404 pour celle d'un autre | 403 | 403 |
| `GET /formateur/ateliers` | 403 | ✅ les siens | 403 |
| `GET /ateliers/{id}/inscrits` | 403 | ✅ ses ateliers ; 403 sinon | ✅ |

Sans jeton : 401.

## Tests (ST5)

- Règle pure : `TestStatutDisponibilite` ([test_regles_ateliers.py](../../backend/tests/test_regles_ateliers.py)).
- API, `TestDisponibilite` ([test_ateliers_api.py](../../backend/tests/test_ateliers_api.py)) :
  - le statut est COMPLET même s'il est resté OUVERT en base, et la réservation est alors refusée en 409 ;
  - les places restantes suivent les réservations et les annulations ;
  - une double réservation active donne 409 sans créer de ligne ;
  - le cloisonnement par rôle donne bien 403.
- Service : imputation de l'abonnement, refus des quatre codes, quota 1 puis 0 avec restitution, annulations à
  24 h 01/24 h 00/23 h 59, annulation par le centre, priorité des contrôles et concurrence
  ([test_ateliers_service.py](../../backend/tests/test_ateliers_service.py)) ; règles pures de quota et de
  restitution ([test_regles_ateliers.py](../../backend/tests/test_regles_ateliers.py)).
- Frontend : `MesAteliersView` et le mock de réservation, sans quota.
- Migration : le test de réversibilité de l'US65 ([test_presence_ateliers.py](../../backend/tests/test_presence_ateliers.py)) rattache un abonnement à sa réservation avant le downgrade. Il traverse désormais `20261209_res_abonnement_null`, qui refuse à juste titre de rétablir `NOT NULL` tant qu'une réservation n'a pas d'abonnement.
