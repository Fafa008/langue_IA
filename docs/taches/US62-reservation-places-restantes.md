# US62 — Réserver un atelier en connaissant les places restantes (apprenant)

## Périmètre

En tant qu'apprenant, j'ouvre la fiche d'un atelier, je vois les places restantes et je réserve. En cas de refus, je comprends pourquoi et la fiche montre l'état réel.

Frontend seulement. La fiche existante ([AtelierDetailPanel.tsx](../../frontend/src/components/apprenant/ateliers/AtelierDetailPanel.tsx)) s'affiche en boîte modale depuis le catalogue. Les vues du catalogue sont définies par US61. Elle présente les informations avant une confirmation explicite de la réservation.

L'annulation reste dans le tableau « Mes réservations » ; la fiche de détail ne propose aucune action d'annulation et renvoie vers ce tableau.
Sur les cartes, les boutons « Détails » et « Réserver » restent distincts. Si l'apprenant a déjà réservé, le second devient « Déjà réservé » et ne peut plus être cliqué.

## Décision du PO (confirmée le 2026-12-23)

**D-AT-2 est maintenue : pas de liste d'attente.** Un atelier complet reste refusé en 409 `ATELIER_COMPLET` (US57, US58). La fiche d'un atelier complet affiche « Cet atelier est complet. », sans bouton de réservation ni rang. Une vraie liste d'attente et son rang nécessitent une évolution ultérieure du backend ; le frontend ne simule pas ce comportement.

La maquette mentionne un quota d'ateliers. Celui-ci a été retiré du flux métier par D-AT-3 (US57) : aucun quota n'est affiché ni débité.

## Fiche de détail (ST1)

La boîte modale reprend la maquette : titre, langue et niveau requis, statut, description, date, horaire et durée, lieu, formateur, inscrits, jauge et places restantes (« 5 sur 8 »). Un atelier annulé affiche son motif et pas de places.

## Réservation (ST2)

Le bouton « Confirmer la réservation » appelle `POST /api/v1/ateliers/{id_atelier}/reservations`. Après une réservation :

- un message confirme le titre et la date, et la fiche affiche « Votre réservation : Confirmée » ;
- la fiche, la liste et le calendrier sont relus : les places diminuent, et l'atelier passe « Complet » à la dernière place.
- un lien renvoie vers « Mes réservations » pour toute annulation ultérieure (au plus tard 24 h avant le début).

## Refus (ST3)

| Cas | Affichage |
|---|---|
| 409 `ATELIER_COMPLET` | « Cet atelier est complet. », 0 place, bouton retiré |
| 409 `DOUBLE_RESERVATION` | « Vous avez déjà réservé cet atelier. » et la réservation existante |
| Autre refus (créneau déjà pris, atelier annulé, niveau…) | Message du backend, fiche à jour |
| Panne du serveur ou du réseau | Message d'erreur ; la fiche reste affichée et le bouton permet de réessayer |

Après tout refus (4xx), les ateliers et les réservations sont relus. Le message n'est pas répété quand la fiche relue donne la même raison.

## Tests (ST4)

- [reservation-atelier.spec.ts](../../frontend/e2e/reservation-atelier.spec.ts) (E2E, bureau et mobile) : boîte modale, fiche complète, annulation renvoyée vers « Mes réservations », réservation confirmée et places décrémentées, dernière place depuis le calendrier, 409 complet, 409 déjà inscrit, atelier déjà complet, accessibilité de la fiche (Axe, WCAG AA).
- [support/ateliers.ts](../../frontend/e2e/support/ateliers.ts) : API simulée, partagée avec les E2E du calendrier.
- `CatalogueView.test.tsx` : informations et confirmation, fiche relue après un 409, conservée après une panne, atelier annulé.
