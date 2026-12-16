# US60 — Notifier les apprenants (annulation et rappel d'atelier)

## Périmètre

En tant que système, je préviens les apprenants quand un atelier est annulé par le centre, avec la raison, et je leur rappelle leurs ateliers 24 h avant.

## Décisions actées avec le PO (US60-ST1, 2026-12-15)

- **Canaux : e-mail et interface.** Les SMS restent hors MVP.
- **Motif d'annulation obligatoire** (5 à 500 caractères). Il est saisi par l'administrateur, enregistré sur l'atelier, affiché à l'apprenant et repris dans l'e-mail.
- **Rappel 24 h avant : tâche de fond du backend**, désactivée par défaut. Ni nouveau conteneur ni nouvelle dépendance.

## Annulation d'un atelier par le centre (ST2)

`POST /api/v1/ateliers/{id_atelier}/annuler`, corps `{ "motif": "…" }`, administrateur seulement.

| Situation | Résultat |
|---|---|
| Atelier à venir | **200**. L'atelier passe `ANNULE` avec `motif_annulation`, les réservations confirmées passent `ANNULEE` (date et auteur, D-AT-4). Chaque inscrit reçoit un e-mail, envoyé après la réponse. |
| Atelier déjà annulé | **200**, sans effet : le premier motif est conservé et aucun e-mail ne repart. |
| Motif absent, trop court ou trop long | **422**, rien n'est modifié |
| Atelier commencé | **409** `ATELIER_PASSE` |

**Lecture par l'apprenant.** L'US cite `GET /apprenant/ateliers` ; la route équivalente existe déjà, `GET /api/v1/reservations/mes?a_venir=false`, et n'est pas dupliquée. Elle renvoie `statut`, `date_annulation`, `atelier.statut` et, depuis cette US, `atelier.motif_annulation`.

**Interface.**

- Administrateur : la confirmation d'annulation demande le motif ([AnnulerAtelierDialog.tsx](../../frontend/src/components/admin/ateliers/AnnulerAtelierDialog.tsx), basé sur `ConfirmDialog`).
- Apprenant : l'historique de « Mes ateliers » affiche « Atelier annulé par le centre : *motif* », et le détail de l'atelier rappelle le motif.

Une annulation faite par l'apprenant lui-même (US59) n'envoie pas d'e-mail.

## Rappel 24 h avant (ST3)

| Variable | Défaut | Rôle |
|---|---|---|
| `RAPPEL_ATELIERS_ACTIF` | `false` | Active la tâche au démarrage du backend |
| `RAPPEL_ATELIERS_INTERVALLE_MINUTES` | `15` | Délai entre deux passages |

Les e-mails utilisent la configuration `SMTP_*` existante. Sans SMTP, le message est seulement écrit dans les journaux du backend.

À chaque passage, [notifications_ateliers.py](../../backend/app/services/notifications_ateliers.py) rappelle les réservations `CONFIRMEE` des ateliers non annulés qui commencent dans 24 h ou moins, pour les comptes actifs.

- **Sans doublon** : une seule instruction `UPDATE … WHERE rappel_envoye_le IS NULL` réserve l'envoi avant l'expédition. Deux passages ou deux processus simultanés ne rappellent donc pas deux fois la même réservation.
- **Après un arrêt du backend**, les rappels en retard partent au passage suivant, tant que l'atelier n'a pas commencé.
- **Réservation faite à moins de 24 h** : le rappel part au passage suivant.
- **Limite** : un e-mail refusé par le serveur SMTP est journalisé, mais n'est pas renvoyé.

## Base de données

Migration `20261210_notif_ateliers` : `atelier.motif_annulation` (texte) et `reservation.rappel_envoye_le` (date), toutes deux facultatives. Les ateliers annulés auparavant n'ont pas de motif.

## Tests (ST4)

- [test_notifications_ateliers.py](../../backend/tests/test_notifications_ateliers.py) :
  - annulation : seuls les inscrits confirmés sont prévenus, motif dans l'e-mail et dans `GET /reservations/mes`, pas de second envoi, motif obligatoire ;
  - rappel : bornes des 24 h, un seul envoi, passages simultanés sans doublon, réservations annulées, ateliers annulés et comptes suspendus exclus ;
  - tâche de fond : lancée seulement si elle est activée, arrêtée avec l'application, une erreur ne l'interrompt pas ;
  - e-mail : date en heure d'Antananarivo.
- Frontend : motif obligatoire dans la confirmation, corps envoyé par le service, motif affiché dans l'historique.
