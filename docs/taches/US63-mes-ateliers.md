# US63 — Mes ateliers (apprenant)

## Périmètre livré

En tant qu'apprenant, je consulte mes ateliers à venir et mon historique, leurs statuts et le délai d'annulation. Je peux annuler une réservation encore éligible.

Le frontend utilise le contrat existant `GET /api/v1/reservations/mes?a_venir={true|false}&limite=50`, et non une route `/apprenant/ateliers`. L'annulation utilise `DELETE /api/v1/reservations/{id_reservation}`. Le backend reste la source de vérité pour l'autorisation et la limite de 24 h ; un refus `409` est affiché explicitement.

La vue indique la date et l'heure limites d'annulation pour une réservation confirmée à venir. À moins de 24 h, l'action n'est plus proposée et la raison est affichée. Les vues À venir et Historique restent accessibles par des onglets visibles, avec le statut de chaque réservation.

## Décisions de périmètre

- **Pas de liste d'attente ni de rang** : D-AT-2 (US57/US62) reste applicable. Le backend ne crée pas de réservation `EN_ATTENTE` ; seuls `CONFIRMEE` et `ANNULEE` sont utilisés.
- **Ressources et exercices d'atelier reportés** : les modèles et endpoints `ressource_atelier`, `exercice_atelier` et `tentative_atelier` n'existent pas. US65 les avait explicitement différés. La section 2 bis nécessitera une évolution backend et un contrat validé avant de rendre ces onglets accessibles ; aucun contenu n'est simulé côté frontend dans cette US.
- Les exercices existants du parcours ne sont pas réutilisés comme exercices d'atelier : ils appartiennent à un autre contrat métier.

## Tests

- Unitaires : classement des réservations, calcul de la limite de 24 h, affichage des vues et des statuts.
- E2E : onglets À venir/Historique, échéance d'annulation, annulation réussie via `DELETE` et refus `409` avec relecture de l'état actualisé.

## Références

- Page : [MesAteliersView](../../frontend/src/components/apprenant/ateliers/MesAteliersView.tsx)
- Tableau : [ReservationsTable](../../frontend/src/components/apprenant/ateliers/ReservationsTable.tsx)
- Contrat backend : [ateliers.py](../../backend/app/api/routes/ateliers.py)
- Décision sans liste d'attente : [US57](./US57-disponibilite-ateliers.md), [US62](./US62-reservation-places-restantes.md)
- Ressources et exercices différés : [US65](./US65-presence-ateliers.md)
