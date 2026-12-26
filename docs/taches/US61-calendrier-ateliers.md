# US61 — Planning des ateliers (apprenant)

## Périmètre

En tant qu'apprenant, je consulte les ateliers à venir sous forme de cartes, en liste, par semaine ou par mois, filtrés par langue, niveau et date, pour planifier mes séances.

Frontend seulement : aucune route ni migration ajoutée. La page « Réserver un atelier » (`/espace/apprenant/ateliers/reserver`) est complétée, pas dupliquée : les trois vues partagent les filtres, la fiche de détail et la réservation.

## Vues (ST1)

| Vue | Contenu |
|---|---|
| Liste | Cartes des ateliers à venir, paginées : titre, langue, niveau, date, horaire, durée, salle, formateur et jauge de disponibilité |
| Semaine | Cartes de tous les ateliers du lundi au dimanche |
| Mois | Cartes de tous les ateliers du premier au dernier jour du mois, sans inclure les jours des mois voisins |

- Les trois vues réutilisent les mêmes cartes, la même recherche et la même fiche de détail/réservation.
- Chaque carte garde les boutons « Détails » et « Réserver » ; après une réservation confirmée, « Réserver » devient « Déjà réservé » et est désactivé.
- Les jours et les heures sont ceux d'Antananarivo, quel que soit le fuseau du navigateur ([calendrier.ts](../../frontend/src/lib/calendrier.ts)).
- Seules les séances à venir sont affichées. On ne peut pas reculer avant la semaine ou le mois en cours.
- « Mes ateliers » propose un lien « Voir le calendrier ».

## Filtres (ST2)

Ils sont gardés dans l'URL : `?langue=en&niveau=B1&vue=semaine&date=2026-12-21`. Un changement relance aussitôt `GET /api/v1/ateliers`.

| Filtre | Paramètre de l'API |
|---|---|
| Langue | Sélecteur de langue ; `code_langue` |
| Niveau requis | Sélecteur des niveaux de la langue choisie ; `code_niveau` |
| Date | Sélecteur de date ; `a_partir_du` : premier jour de la liste, ou début de la semaine ou du mois qui contient la date. Jamais avant l'instant présent. |

L'API n'a pas de date de fin : le service lit les pages de 50 ateliers, triées par date, jusqu'à la fin de la période.

## États d'interface (ST3, ST4)

| État | Rendu |
|---|---|
| Chargement | Indicateur ; filtres et navigation restent utilisables |
| Vide | « Aucun atelier à venir sur cette période. » |
| Erreur | Message du serveur et bouton « Réessayer » |
| Ouvert | Trait plein, fond teinté |
| Complet | Trait tireté, badge « Complet » ; réservation non proposée |
| Annulé | Grisé, titre barré, badge « Annulé » ; motif dans le détail (US60) |

Les statuts utilisent le badge existant et les nuances de la couleur principale, comme dans le reste de la plateforme. Le texte et le badge les distinguent aussi sans la couleur.

**Changement de comportement** : la liste ne montrait que les ateliers ouverts. Elle affiche maintenant aussi les complets et les annulés, avec leur statut.

## Tests (ST5)

- [calendrier.test.ts](../../frontend/src/lib/__tests__/calendrier.test.ts) : fuseau du centre, semaines à cheval sur deux années, mois de 4 à 6 semaines, navigation.
- [AteliersPeriode.test.tsx](../../frontend/src/components/apprenant/ateliers/__tests__/AteliersPeriode.test.tsx) : cartes semaine/mois, bornes de dates, statuts, navigation, chargement, vide, erreur.
- `CatalogueView.test.tsx` et `services.test.ts` : filtres dans l'URL, appels à l'API, lecture de plusieurs pages.
- [calendrier-ateliers.spec.ts](../../frontend/e2e/calendrier-ateliers.spec.ts) (E2E, bureau et mobile) : vues, filtres, complet et annulé, erreur, accessibilité (Axe, WCAG AA), absence de débordement horizontal.
