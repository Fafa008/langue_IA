# US62 — Réserver un atelier en connaissant les places restantes (apprenant)

## Périmètre

En tant qu'apprenant, j'ouvre la fiche d'un atelier, je vois les places restantes et je réserve. En cas de refus, je comprends pourquoi et la fiche montre l'état réel.

Frontend seulement. La fiche existante ([AtelierDetailPanel.tsx](../../frontend/src/components/apprenant/ateliers/AtelierDetailPanel.tsx)) est complétée ; elle s'ouvre depuis la liste, le calendrier (US61) et « Mes ateliers ».

## Décision du PO (2026-12-15)

**D-AT-2 est maintenue : pas de liste d'attente.** L'US mentionne « entrer en liste d'attente avec affichage du rang », mais un atelier complet reste refusé en 409 `ATELIER_COMPLET` (US57, US58). La fiche d'un atelier complet affiche « Cet atelier est complet. », sans bouton ni rang. Le rang sera traité avec une future liste d'attente, qui demande d'abord du backend.

## Fiche de détail (ST1)

Titre, statut (badge), description, date, horaire, durée, lieu, langue, niveau requis, formateur et places restantes (« 5 sur 8 »). Un atelier annulé affiche son motif et pas de places.

## Réservation (ST2)

Le bouton « Réserver ma place » appelle `POST /api/v1/ateliers/{id_atelier}/reservations`. Après une réservation :

- un message confirme le titre et la date, et la fiche affiche « Votre réservation : Confirmée » ;
- la fiche, la liste et le calendrier sont relus : les places diminuent, et l'atelier passe « Complet » à la dernière place.

## Refus (ST3)

| Cas | Affichage |
|---|---|
| 409 `ATELIER_COMPLET` | « Cet atelier est complet. », 0 place, bouton retiré |
| 409 `DOUBLE_RESERVATION` | « Vous avez déjà réservé cet atelier. » et la réservation existante |
| Autre refus (créneau déjà pris, atelier annulé, niveau…) | Message du backend, fiche à jour |
| Panne du serveur ou du réseau | Message d'erreur ; la fiche reste affichée et le bouton permet de réessayer |

Après tout refus (4xx), les ateliers et les réservations sont relus. Le message n'est pas répété quand la fiche relue donne la même raison.

## Tests (ST4)

- [reservation-atelier.spec.ts](../../frontend/e2e/reservation-atelier.spec.ts) (E2E, bureau et mobile) : fiche complète, réservation et places décrémentées, dernière place depuis le calendrier, 409 complet, 409 déjà inscrit, atelier déjà complet, accessibilité de la fiche (Axe, WCAG AA).
- [support/ateliers.ts](../../frontend/e2e/support/ateliers.ts) : API simulée, partagée avec les E2E du calendrier.
- `CatalogueView.test.tsx` : fiche relue après un 409, conservée après une panne, atelier annulé.
