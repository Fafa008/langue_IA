# Dossier de validation US161-IA — Mode démo backend (cache/rejeu local IA)

> **Statut dossier** : préparation locale pour relecture humaine (US161-IA).  
> **Aucun push / aucune PR / aucune écriture ClickUp effectuée.**  
> Ce dossier ne vaut pas validation PO officielle ; la clôture US161 reste conditionnée à la validation humaine Fafa/PO (US161-IA) et aux contrôles projet habituels.

## 1. Périmètre à valider

Valider le contenu pédagogique et la cohérence des **30 réponses IA pré-enregistrées** utilisées par le backend quand `DEMO_MODE=true` (US161-BE).

À valider :
- exactitude/correction linguistique des réponses (français/anglais),
- cohérence pédagogique (phase PASSIVE/ACTIVE, erreurs, reformulation, conseils),
- cohérence avec le contrat (champs attendus, sens des statuts/niveaux),
- acceptabilité pour une démo (pas de contenu trompeur, pas de faux descripteur officiel présenté comme réel).

Hors périmètre de cette relecture :
- qualité modèle LLM réelle (le mode démo ne appelle ni `ia-service` ni LLM),
- PRE-11 cache côté `ia-service` (bloquée),
- US162 (rejeu stack réelle/signature PO),
- frontend `NEXT_PUBLIC_MODE=demo`.

## 2. Contexte d'implémentation (local)

- Branche locale : `feature/US161-mode-demo` (basée sur `feature/US-156-seed-contenu-demo`, elle-même sur `develop ba0b0f1`).
- Commits locaux (non poussés) :
  - `760da50` `feat(backend): rejouer les réponses IA en local avec DEMO_MODE (US161-BE)`
  - `ef8dfb7` `docs(demo): documenter et exposer DEMO_MODE dans la configuration (US161-BE)`
  - `a334cd8` `chore(demo): marquer le catalogue US161 comme relu localement` (marquage après accord de relecture locale ; **ne remplace pas** la validation Fafa/PO).
- Fichiers de travail non commités (hors lot, à ne pas inclure) : `M AGENTS.md`, `?? docs/audit/avancement_reel.md`, `?? docs/audit/ecarts_clickup.md`.

## 3. Comportement DEMO_MODE (référence)

- Variable backend : `DEMO_MODE=false` par défaut (`docker-compose.yml` / `.env.example`).
- Garde : `DEMO_MODE=true` refusé quand `ENVIRONMENT` est `production` ou `prod` (validation `Settings`).
- Point d’insertion unique : `backend/app/services/ia.py::_poster`.
  - `DEMO_MODE=true` => `servir_reponse_demo(...)` sans appel HTTP/LLM/réseau (même si `IA_SERVICE_URL` est renseigné).
  - `DEMO_MODE=false` => comportement HTTP existant inchangé.
- Catalogue : `backend/app/data/reponses_demo_ia.json` (versionné, 30 entrées).
- Clé de cache : SHA-256 du JSON canonique `{chemin, version_prompt résolue, contexte, entree}`.
  - Ignore les IDs volatils : `request_id`, `identifiant_session`, `id_message`, `profil.profil_id`, `id_question`.
  - Tient compte du contenu pédagogique (`reponse/message`, `historique`, `lecon_atteinte`, `niveau_confirme`, `niveau_preliminaire`, `code_langue`) et du prompt résolu.
- HIT : rejoue le résultat pré-enregistré après réécriture des IDs volatils + revalidation Pydantic + gardes métier.
- MISS : repli local **honnête** et adapté à la requête (pas de contenu IA inventé présenté comme analyse LLM réelle) ; `version_agent` inconnu en MISS => `ErreurServiceIA(code="reponse_invalide")`.
- Logs : `app.services.cache_demo_ia` INFO `HIT/MISS` + chemin + préfixe de clé (pas de changement du contrat public).

## 4. Vérifications exécutées (réelles)

Environnement local (sans Docker/PostgreSQL) : venv Python 3.12.10, `ruff 0.8.4`, `pytest 8.3.4`, `PYTHONPATH=.`, `ENVIRONMENT=development`, `DEMO_MODE=false` (sauf tests qui pilotent `Settings`).

| Commande | Résultat |
|---|---|
| `ruff check .` (backend, `RUFF_NO_CACHE=true`) | ✅ All checks passed |
| `ruff format --check` (fichiers US161 touchés) | ✅ 4 files already formatted |
| `pytest --noconftest -p no:cacheprovider tests/test_cache_demo_ia.py tests/test_ia_service.py tests/test_contrat_ia.py tests/test_contrat_ia_positionnement.py tests/test_phase_parcours.py` | ✅ **156 passed in 4.05s** |
| `pytest --noconftest -p no:cacheprovider tests/test_cache_demo_ia.py tests/test_ia_service.py tests/test_contrat_ia.py` (après mise à jour statut relecture) | ✅ **128 passed in 4.45s** |

Couverture fonctionnelle des tests US161 (réelle) :
- clé cache stable/volatile/pédagogique ;
- structure catalogue (30 entrées, clés uniques, 9 routes, prompts v1/v2 couverts) ;
- validation Pydantic + garde métier de chaque entrée ;
- HIT/MISS sur les 10 fonctions publiques sans réseau (`httpx.Client/AsyncClient/post` interdits, `MockTransport` piégé) ;
- alignement avec `contrats/ia/*` (5 exemples partagés) ;
- `scripts.verifier_contrat_ia` (`verifier_diagnostic`, `verifier_positionnement`, `verifier_recommandation_reference`, `verifier_lecon` 1/49/50/56) sans réseau en mode démo ;
- non-régression `DEMO_MODE=false` ; garde production.

Non exécuté (limite) : `make test` / `make check` complet Docker+PostgreSQL, build frontend CI, Playwright e2e, smoke Docker.

## 5. Points à valider en priorité (relecture humaine)

| # | Entrée | Point à confirmer |
|---:|---|---|
| 0 | correction leçon 12 PASSIVE A (`i` minuscule) | Erreurs limitées à `i` -> `I` (pas de sur-correction de `seven`) ; pas de reformulation (passif). |
| 3 | correction leçon 12 PASSIVE C (sans erreur) | Points forts génériques mais acceptables ; score/commentaire cohérents. |
| 5 | correction leçon 50 ACTIVE A (prétérit) | Reformulation présente et correcte ; erreurs ciblées (`go->went`, `play->played`, `eat->ate`). |
| 6 | correction leçon 50 ACTIVE B (sans erreur) | Aucune erreur et pas de reformulation inutile. |
| 8-10 | diagnostic v1/v2 | Contenu aligné contrat partagé / plausible pour démo (niveaux, points faibles, confiance). |
| 14-17 | chatbot | Réponses tuteur naturelles ; pas de correction inline dans `reponse` (correction via route dédiée). |
| 18-19 | correction chat | Erreur `go->went` bien typée ; cas sans erreur renvoie liste vide. |
| 20,27,28 | traductions | Traductions françaises fidèles ; vouvoiement cohérent. |
| 22 | exercice ciblé | `descripteur_id=demo-local-sans-descripteur-officiel` et `type_exercice=null` sont honnêtes (pas de faux descripteur officiel) — à accepter/refuser pour la démo. |
| 23 | bilan | Résumé + erreurs cohérents avec l'historique fourni. |
| 11-13,29 | recommandations | Domaines/types/priorités cohérents ; justification lisible. |

## 6. Inventaire complet du catalogue (30 entrées)

- `schema_version` : 1
- `statut_relecture_global` : `RELUE_LOCALEMENT_US161_IA`
- Nombre d'entrées : 30

### Entrée 0 — correction lecon12 passive A (i minuscule)

- Chemin : `/correction/reponse-libre`
- Version agent / prompt : `1.0.0` / `correction/reponse-libre@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`False`, leçon=`12`

**Entrée (apprenant)**

- Consigne : Écrivez trois phrases sur votre matinée : l'heure du réveil, le petit-déjeuner et le départ.
- Énoncé : What do you usually do in the morning?
- Mots minimum : 10
- Réponse : `i wake up at seven and eat breakfast. i leave home at eight.`

**Résultat à valider**

- Phase : `PASSIVE` | Leçon : `12` | Score : `68`
- Commentaire : Votre message est compris et répond à la consigne, mais attention aux majuscules du pronom « I ».
- Points forts :
  - Les trois moments de la matinée sont bien présents.
  - Les phrases sont simples et claires.

- Erreurs (2) :

  - `i wake up` -> `I wake up` — En anglais, le pronom « I » s'écrit toujours avec une majuscule.
  - `i leave home` -> `I leave home` — Le pronom « I » prend une majuscule même au milieu d'une phrase.

- Reformulation : null (attendu en PASSIVE / ou absence d’erreur)
- Conseil : Relisez vos phrases et mettez une majuscule à « I » à chaque fois.

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 1 — correction lecon12 passive A2 (sans point final)

- Chemin : `/correction/reponse-libre`
- Version agent / prompt : `1.0.0` / `correction/reponse-libre@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`False`, leçon=`12`

**Entrée (apprenant)**

- Consigne : Écrivez trois phrases sur votre matinée : l'heure du réveil, le petit-déjeuner et le départ.
- Énoncé : What do you usually do in the morning?
- Mots minimum : 10
- Réponse : `i wake up at seven and eat breakfast. i leave home at eight`

**Résultat à valider**

- Phase : `PASSIVE` | Leçon : `12` | Score : `68`
- Commentaire : Votre message est compris et répond à la consigne, mais attention aux majuscules du pronom « I ».
- Points forts :
  - Les trois moments de la matinée sont bien présents.
  - Les phrases sont simples et claires.

- Erreurs (2) :

  - `i wake up` -> `I wake up` — En anglais, le pronom « I » s'écrit toujours avec une majuscule.
  - `i leave home` -> `I leave home` — Le pronom « I » prend une majuscule même au milieu d'une phrase.

- Reformulation : null (attendu en PASSIVE / ou absence d’erreur)
- Conseil : Relisez vos phrases et mettez une majuscule à « I » à chaque fois.

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 2 — correction lecon12 passive B (erreurs verbes)

- Chemin : `/correction/reponse-libre`
- Version agent / prompt : `1.0.0` / `correction/reponse-libre@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`False`, leçon=`12`

**Entrée (apprenant)**

- Consigne : Écrivez trois phrases sur votre matinée : l'heure du réveil, le petit-déjeuner et le départ.
- Énoncé : What do you usually do in the morning?
- Mots minimum : 10
- Réponse : `i wake up at seven and eated breakfast. then i leaves home at eight.`

**Résultat à valider**

- Phase : `PASSIVE` | Leçon : `12` | Score : `55`
- Commentaire : Le sens général est compris, mais plusieurs formes verbales et la majuscule de « I » sont à corriger.
- Points forts :
  - Les moments de la matinée sont présents.
  - L'effort de production est réel.

- Erreurs (3) :

  - `i wake up` -> `I wake up` — Le pronom « I » s'écrit toujours avec une majuscule.
  - `eated` -> `ate` — Le verbe « eat » est irrégulier : au passé, on utilise « ate » (et ici le présent « eat » convient mieux).
  - `i leaves` -> `I leave` — Avec « I », on utilise la base verbale « leave » et le pronom prend une majuscule.

- Reformulation : null (attendu en PASSIVE / ou absence d’erreur)
- Conseil : Relisez les verbes irréguliers courants et vérifiez la forme après « I ».

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 3 — correction lecon12 passive C (sans erreur)

- Chemin : `/correction/reponse-libre`
- Version agent / prompt : `1.0.0` / `correction/reponse-libre@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`False`, leçon=`12`

**Entrée (apprenant)**

- Consigne : Écrivez trois phrases sur votre matinée : l'heure du réveil, le petit-déjeuner et le départ.
- Énoncé : What do you usually do in the morning?
- Mots minimum : 10
- Réponse : `I wake up at seven o'clock and I eat breakfast. Then I leave home at eight.`

**Résultat à valider**

- Phase : `PASSIVE` | Leçon : `12` | Score : `92`
- Commentaire : Très bon texte : les trois moments de la matinée sont bien décrits avec des phrases claires.
- Points forts :
  - Les trois moments demandés sont présents.
  - La grammaire est correcte et claire.

- Erreurs : aucune

- Reformulation : null (attendu en PASSIVE / ou absence d’erreur)
- Conseil : Vous pouvez enrichir votre texte avec un détail de plus, par exemple ce que vous mangez.

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 4 — contrat partagé correction-reponse-libre/requete-passive.json

- Chemin : `/correction/reponse-libre`
- Version agent / prompt : `1.0.0` / `correction/reponse-libre@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B1`, niveau_confirmé=`False`, leçon=`23`

**Entrée (apprenant)**

- Consigne : Write a short message to a friend.
- Énoncé : Tell your friend what you did yesterday.
- Mots minimum : 10
- Réponse : `yesterday I go to the market with my sister and we buy apples`

**Résultat à valider**

- Phase : `PASSIVE` | Leçon : `23` | Score : `55`
- Commentaire : Votre message se comprend bien ; le passé reste à travailler.
- Points forts :
  - Vous reliez vos idées avec « and ».

- Erreurs (3) :

  - `I go` -> `I went` — « Yesterday » situe l'action dans le passé : on emploie le prétérit.
  - `we buy` -> `we bought` — La suite du récit reste au prétérit.
  - `yesterday` -> `Yesterday` — Une phrase commence par une majuscule.

- Reformulation : null (attendu en PASSIVE / ou absence d’erreur)
- Conseil : Relisez la leçon du jour à voix haute en repérant les verbes au passé.

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 5 — correction lecon50 active A (preterit)

- Chemin : `/correction/reponse-libre`
- Version agent / prompt : `1.0.0` / `correction/reponse-libre@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`False`, leçon=`50`

**Entrée (apprenant)**

- Consigne : Écrivez au moins quatre phrases sur votre dernier week-end (où, avec qui, quoi).
- Énoncé : What did you do last weekend?
- Mots minimum : 20
- Réponse : `Last weekend I go to the park with my friends. We play football and we eat sandwiches. It was very fun and I was happy.`

**Résultat à valider**

- Phase : `ACTIVE` | Leçon : `50` | Score : `62`
- Commentaire : Votre récit est clair et vivant, mais les verbes doivent être au passé pour raconter le week-end dernier.
- Points forts :
  - Le récit répond bien à la consigne.
  - Les idées sont bien enchaînées.

- Erreurs (3) :

  - `I go to the park` -> `I went to the park` — Pour parler du week-end dernier, on utilise le prétérit « went ».
  - `We play football` -> `We played football` — L'action est passée : « play » devient « played ».
  - `we eat sandwiches` -> `we ate sandwiches` — Le verbe « eat » est irrégulier au passé : « ate ».

- Reformulation : `Last weekend I went to the park with my friends. We played football and we ate sandwiches. It was a lot of fun and I was happy.`
- Conseil : Repérez « last weekend » et vérifiez que chaque verbe d'action est au prétérit.

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 6 — correction lecon50 active B (sans erreur)

- Chemin : `/correction/reponse-libre`
- Version agent / prompt : `1.0.0` / `correction/reponse-libre@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`False`, leçon=`50`

**Entrée (apprenant)**

- Consigne : Écrivez au moins quatre phrases sur votre dernier week-end (où, avec qui, quoi).
- Énoncé : What did you do last weekend?
- Mots minimum : 20
- Réponse : `Last weekend I visited my cousin in the city. We cooked dinner together and watched a movie. On Sunday I cleaned my room and prepared my lessons for school.`

**Résultat à valider**

- Phase : `ACTIVE` | Leçon : `50` | Score : `95`
- Commentaire : Excellent récit : le passé est bien utilisé et votre week-end est décrit clairement.
- Points forts :
  - Les verbes au passé sont corrects.
  - Le texte est structuré et complet.

- Erreurs : aucune

- Reformulation : null (attendu en PASSIVE / ou absence d’erreur)
- Conseil : Pour aller plus loin, ajoutez un sentiment ou une opinion sur ce week-end.

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 7 — contrat partagé correction-reponse-libre/requete-active.json

- Chemin : `/correction/reponse-libre`
- Version agent / prompt : `1.0.0` / `correction/reponse-libre@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B1`, niveau_confirmé=`False`, leçon=`56`

**Entrée (apprenant)**

- Consigne : Write a short message to a friend.
- Énoncé : Tell your friend what you did yesterday.
- Mots minimum : 10
- Réponse : `yesterday I go to the market with my sister and we buy apples`

**Résultat à valider**

- Phase : `ACTIVE` | Leçon : `56` | Score : `55`
- Commentaire : Votre message se comprend bien ; corrigez les temps et la ponctuation.
- Points forts :
  - Vous reliez vos idées avec « and ».

- Erreurs (4) :

  - `I go` -> `I went` — « Yesterday » situe l'action dans le passé : on emploie le prétérit.
  - `we buy` -> `we bought` — La suite du récit reste au prétérit.
  - `yesterday` -> `Yesterday` — Une phrase commence par une majuscule.
  - `apples` -> `apples.` — Terminez la phrase par un point.

- Reformulation : `Yesterday I went to the market with my sister and we bought apples.`
- Conseil : Comparez votre texte à la version corrigée, puis réécrivez-le sans la regarder.

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 8 — contrat partagé diagnostic-evaluer/requete.json

- Chemin : `/diagnostic/evaluer`
- Version agent / prompt : `1.0.0` / `diagnostic/evaluation@1.1.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B1`, niveau_confirmé=`False`, leçon=`None`

**Entrée**

- Réponses : 2
  - `ex-12` texte : I usually go to work by bus, but yesterday I walked.
  - `ex-18` audio (`None`) confiance_stt=None

**Résultat à valider**

- Niveau estimé : `B1` | Score : `None` | Confiance : `None`
- Synthèse : None
- Points forts : aucun

- Points faibles :
  - [expression_ecrite] Le présent remplace le prétérit après le repère yesterday.

- Recommandation : None

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 9 — contrat partagé diagnostic-evaluer-v2/requete.json

- Chemin : `/diagnostic/evaluer`
- Version agent / prompt : `1.2.0` / `diagnostic/evaluation@1.2.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B1`, niveau_confirmé=`False`, leçon=`None`

**Entrée**

- Réponses : 2
  - `ex-12` texte : I usually go to work by bus, but yesterday I walked.
  - `ex-18` audio (`None`) confiance_stt=0.82

**Résultat à valider**

- Statut : `succes` | Niveau estimé : `B1` | Score : `None` | Confiance : `None`
- Synthèse : None
- Points forts : aucun

- Points faibles :
  - [expression_orale] La transcription se limite à une présentation en formules apprises.

- Recommandation : None

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 10 — diagnostic v2 demo B2 (ids numeriques)

- Chemin : `/diagnostic/evaluer`
- Version agent / prompt : `1.2.0` / `diagnostic/evaluation@1.2.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`False`, leçon=`None`

**Entrée**

- Réponses : 2
  - `101` texte : I wake up at seven and I usually take the bus to work.
  - `102` audio (`None`) confiance_stt=0.91

**Résultat à valider**

- Statut : `succes` | Niveau estimé : `B2` | Score : `None` | Confiance : `None`
- Synthèse : None
- Points forts : aucun

- Points faibles :
  - [grammaire] Quelques hésitations sur les formes verbales dans un récit personnel.

- Recommandation : None

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 11 — contrat partagé recommandation-parcours/requete.json

- Chemin : `/recommandation/actions`
- Version agent / prompt : `1.0.0` / `recommandation/actions@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B1`, niveau_confirmé=`False`, leçon=`18`

**Entrée**

- Niveau visé : `B2`
- Points faibles :
  - [grammaire] Le prétérit manque dans « yesterday I go ». (id_question=q-12)
  - [vocabulaire] Le mot « marchandise » est employé à la place de « goods ». (id_question=q-18)


**Résultat à valider**

- Niveau cible : `B2` | confiance : `0.72`
- Résumé : Deux actions courtes : consolider le prétérit, puis préciser le vocabulaire des achats.
- Recommandations (2) :
  - P1 [grammaire] GRAMMAIRE (difficulte None) — None
    - justification : Le point faible porte sur le prétérit après un repère temporel explicite.
  - P2 [vocabulaire] VOCABULAIRE (difficulte None) — None
    - justification : Le terme employé est proche mais imprécis ; un réemploi contextualisé est utile.


**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 12 — recommandation lecon12 grammaire

- Chemin : `/recommandation/actions`
- Version agent / prompt : `1.0.0` / `recommandation/actions@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`False`, leçon=`12`

**Entrée**

- Niveau visé : `B2`
- Points faibles :
  - [grammaire] Erreurs sur le présent simple et la majuscule de I. (id_question=101)


**Résultat à valider**

- Niveau cible : `B2` | confiance : `0.86`
- Résumé : Actions ciblées sur les points faibles observés pour progresser vers le niveau visé.
- Recommandations (1) :
  - P1 [grammaire] GRAMMAIRE (difficulte None) — None
    - justification : Le domaine grammaire montre des erreurs de structure à corriger en priorité.


**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 13 — recommandation lecon50 grammaire

- Chemin : `/recommandation/actions`
- Version agent / prompt : `1.0.0` / `recommandation/actions@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`False`, leçon=`50`

**Entrée**

- Niveau visé : `B2`
- Points faibles :
  - [grammaire] Le prétérit n'est pas encore stabilisé dans le récit. (id_question=201)


**Résultat à valider**

- Niveau cible : `B2` | confiance : `0.86`
- Résumé : Actions ciblées sur les points faibles observés pour progresser vers le niveau visé.
- Recommandations (1) :
  - P1 [grammaire] GRAMMAIRE (difficulte None) — None
    - justification : Le domaine grammaire montre des erreurs de structure à corriger en priorité.


**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 14 — chat lecon12 routine matin (faute i)

- Chemin : `/chatbot/message`
- Version agent / prompt : `2.0.0` / `chatbot/conversation@1.3.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`True`, leçon=`None`

**Entrée (apprenant)**

- Message : `i wake up at seven and i drink coffee every morning.`
- Historique : 0 message(s)

**Résultat à valider**

- Réponse tuteur : That sounds like a nice morning routine! What time do you usually leave home after breakfast?
- Erreurs (1) :

  - `i wake up` -> `I wake up` — En anglais, le pronom « I » prend toujours une majuscule.


**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 15 — chat lecon50 marche hier (preterit)

- Chemin : `/chatbot/message`
- Version agent / prompt : `2.0.0` / `chatbot/conversation@1.3.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`True`, leçon=`None`

**Entrée (apprenant)**

- Message : `Yesterday I go to the market and buy some fruits.`
- Historique : 0 message(s)

**Résultat à valider**

- Réponse tuteur : Nice! What did you buy at the market, and who did you go with?
- Erreurs (2) :

  - `I go to the market` -> `I went to the market` — Avec « yesterday », le verbe doit être au prétérit : « went ».
  - `buy some fruits` -> `bought some fruit` — Au passé, « buy » devient « bought » ; « fruit » est souvent employé comme nom indénombrable.


**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 16 — chat gabarit defaut sans correction

- Chemin : `/chatbot/message`
- Version agent / prompt : `2.0.0` / `chatbot/conversation@1.3.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`True`, leçon=`None`

**Entrée (apprenant)**

- Message : `Hello, I would like to practice English today.`
- Historique : 0 message(s)

**Résultat à valider**

- Réponse tuteur : Great! Let's practice together. What would you like to talk about today?
- Erreurs : aucune


**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 17 — chat v1.2.0 gabarit defaut sans correction

- Chemin : `/chatbot/message`
- Version agent / prompt : `1.2.0` / `chatbot/conversation@1.2.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`True`, leçon=`None`

**Entrée (apprenant)**

- Message : `Hello, I would like to practice English today.`
- Historique : 0 message(s)

**Résultat à valider**

- Réponse tuteur : Great! Let's practice together. What would you like to talk about today?
- Erreurs : aucune


**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 18 — correction chat separee (faute preterit)

- Chemin : `/chatbot/correction`
- Version agent / prompt : `1.0.0` / `chatbot/correction@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`True`, leçon=`None`

**Entrée (apprenant)**

- Message : `Yesterday I go to the market with my sister.`

**Résultat à valider**

- Phrase originale : `Yesterday I go to the market with my sister.`
- Erreurs (1) :

  - [grammaire] `I go` -> `I went` — Avec « yesterday », le verbe doit être au prétérit.


**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 19 — correction chat separee (sans erreur)

- Chemin : `/chatbot/correction`
- Version agent / prompt : `1.0.0` / `chatbot/correction@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`True`, leçon=`None`

**Entrée (apprenant)**

- Message : `I went to the market yesterday with my sister.`

**Résultat à valider**

- Phrase originale : `I went to the market yesterday with my sister.`
- Erreurs : aucune


**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 20 — traduction routine matin

- Chemin : `/chatbot/traduction`
- Version agent / prompt : `1.0.0` / `chatbot/traduction@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`True`, leçon=`None`

**Entrée**

- Message source : `That sounds like a nice morning routine! What time do you usually leave home after breakfast?`

**Résultat à valider**

- Traduction : Ça ressemble à une belle routine matinale ! À quelle heure partez-vous généralement de chez vous après le petit-déjeuner ?

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 21 — cloture session demo

- Chemin : `/chatbot/session/close`
- Version agent / prompt : `1.0.0` / `chatbot/memoire@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`True`, leçon=`None`

**Entrée**

- Profil : id=`profil-demo-us161`, langue=`en`, niveau_effectif=`B2`

**Résultat à valider**

- Session : `session-demo-us161`
- Niveau effectif : `B2`
- Résumé : None
- Erreurs (2) :

  - [grammaire] `prétérit simple (went au lieu de go)` -> `None` — 
  - [orthographe] `majuscule du pronom I` -> `None` — 


**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 22 — exercice cible preterit B2

- Chemin : `/chatbot/exercice`
- Version agent / prompt : `1.0.0` / `chatbot/exercice@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`True`, leçon=`None`

**Entrée**

- Erreur ciblée : `prétérit simple (went / go)`
- Type erreur : `grammaire` | Niveau : `B2`

**Résultat à valider**

- Type exercice : `None` | Niveau : `B2`
- Descripteur : `demo-en-b2-grammaire` (attendu : non officiel en mode démo)
- Consigne : Write the correct verb form and say why it fits this sentence.
- Énoncé : Complete the sentence with the correct past simple form: "Yesterday, I ____ to the market with my sister."
- Réponse attendue : None
- Explication : None

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 23 — bilan session demo

- Chemin : `/bilan/session`
- Version agent / prompt : `1.0.0` / `bilan/session@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`False`, leçon=`12`

**Entrée**

- Historique : 4 message(s)
  - `apprenant` : Yesterday I go to the market and buy apples.
  - `assistant` : Nice try! When did you go there?
  - `apprenant` : i go there yesterday morning with my sister.
  - `assistant` : Great! What did you buy?

**Résultat à valider**

- Résumé : None
- Points forts : aucun

- Erreurs (2) :

  - `None` -> `None` — 
  - `None` -> `None` — 

- Objectifs : aucun


**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 24 — correction verifier_contrat_ia lecon1

- Chemin : `/correction/reponse-libre`
- Version agent / prompt : `1.0.0` / `correction/reponse-libre@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B1`, niveau_confirmé=`False`, leçon=`1`

**Entrée (apprenant)**

- Consigne : Write a short message to a friend.
- Énoncé : Tell your friend what you did yesterday.
- Mots minimum : 10
- Réponse : `yesterday I go to the market with my sister and we buy apples`

**Résultat à valider**

- Phase : `PASSIVE` | Leçon : `1` | Score : `60`
- Commentaire : Votre message est compréhensible, mais les verbes doivent être au prétérit pour raconter la journée d'hier.
- Points forts :
  - Le sens du message est clair.
  - La phrase répond à la consigne.

- Erreurs (2) :

  - `I go to the market` -> `I went to the market` — Avec « yesterday », le verbe doit être au prétérit : « went ».
  - `we buy apples` -> `we bought apples` — Au passé, « buy » devient « bought ».

- Reformulation : null (attendu en PASSIVE / ou absence d’erreur)
- Conseil : Repérez le repère de temps « yesterday » et conjuguez les verbes au passé.

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 25 — correction verifier_contrat_ia lecon49

- Chemin : `/correction/reponse-libre`
- Version agent / prompt : `1.0.0` / `correction/reponse-libre@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B1`, niveau_confirmé=`False`, leçon=`49`

**Entrée (apprenant)**

- Consigne : Write a short message to a friend.
- Énoncé : Tell your friend what you did yesterday.
- Mots minimum : 10
- Réponse : `yesterday I go to the market with my sister and we buy apples`

**Résultat à valider**

- Phase : `PASSIVE` | Leçon : `49` | Score : `60`
- Commentaire : Votre message est compréhensible, mais les verbes doivent être au prétérit pour raconter la journée d'hier.
- Points forts :
  - Le sens du message est clair.
  - La phrase répond à la consigne.

- Erreurs (2) :

  - `I go to the market` -> `I went to the market` — Avec « yesterday », le verbe doit être au prétérit : « went ».
  - `we buy apples` -> `we bought apples` — Au passé, « buy » devient « bought ».

- Reformulation : null (attendu en PASSIVE / ou absence d’erreur)
- Conseil : Repérez le repère de temps « yesterday » et conjuguez les verbes au passé.

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 26 — correction verifier_contrat_ia lecon50

- Chemin : `/correction/reponse-libre`
- Version agent / prompt : `1.0.0` / `correction/reponse-libre@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B1`, niveau_confirmé=`False`, leçon=`50`

**Entrée (apprenant)**

- Consigne : Write a short message to a friend.
- Énoncé : Tell your friend what you did yesterday.
- Mots minimum : 10
- Réponse : `yesterday I go to the market with my sister and we buy apples`

**Résultat à valider**

- Phase : `ACTIVE` | Leçon : `50` | Score : `60`
- Commentaire : Votre message est compréhensible, mais les verbes doivent être au prétérit pour raconter la journée d'hier.
- Points forts :
  - Le sens du message est clair.
  - La phrase répond à la consigne.

- Erreurs (2) :

  - `I go to the market` -> `I went to the market` — Avec « yesterday », le verbe doit être au prétérit : « went ».
  - `we buy apples` -> `we bought apples` — Au passé, « buy » devient « bought ».

- Reformulation : `Yesterday I went to the market with my sister and we bought apples.`
- Conseil : Repérez le repère de temps « yesterday » et conjuguez les verbes au passé.

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 27 — traduction réponse tuteur marché

- Chemin : `/chatbot/traduction`
- Version agent / prompt : `1.0.0` / `chatbot/traduction@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`True`, leçon=`None`

**Entrée**

- Message source : `Nice! What did you buy at the market, and who did you go with?`

**Résultat à valider**

- Traduction : Super ! Qu'avez-vous acheté au marché, et avec qui y êtes-vous allé ?

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 28 — traduction réponse tuteur accueil

- Chemin : `/chatbot/traduction`
- Version agent / prompt : `1.0.0` / `chatbot/traduction@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`True`, leçon=`None`

**Entrée**

- Message source : `Great! Let's practice together. What would you like to talk about today?`

**Résultat à valider**

- Traduction : Super ! Entraînons-nous ensemble. De quoi aimeriez-vous parler aujourd'hui ?

**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

### Entrée 29 — recommandation lecon12 cible C1

- Chemin : `/recommandation/actions`
- Version agent / prompt : `1.0.0` / `recommandation/actions@1.0.0`
- Statut relecture (catalogue) : `RELUE_LOCALEMENT_US161_IA`
- Contexte : langue=`en`, référentiel=`CECRL`, niveau_préliminaire=`B2`, niveau_confirmé=`False`, leçon=`12`

**Entrée**

- Niveau visé : `C1`
- Points faibles :
  - [grammaire] Le passé est exprimé de façon instable dans la production écrite. (id_question=101)


**Résultat à valider**

- Niveau cible : `C1` | confiance : `0.86`
- Résumé : Actions ciblées sur les points faibles observés pour progresser vers le niveau visé.
- Recommandations (1) :
  - P1 [grammaire] GRAMMAIRE (difficulte None) — None
    - justification : Le domaine grammaire montre des erreurs de structure à corriger en priorité.


**Décision relecteur (à compléter)**

- [ ] Validé
- [ ] À corriger
- Commentaire : 

## 7. Décision de validation (à compléter par Fafa/PO)

- [ ] Catalogue validé tel quel pour la démo US161.
- [ ] Catalogue validé avec corrections mineures (lister les entrées).
- [ ] Catalogue refusé (bloquant) — motif :

Validation prononcée par : ____________________  Date : ____ / ____ / ________

## 8. Limites / suite

- Le marquage `RELUE_LOCALEMENT_US161_IA` dans le JSON est une traçabilité locale, **pas** la validation PO officielle.
- `scripts/verifier_contrat_ia.verifier_refus_sans_lecon` appelle `httpx.post` direct (hors cache `_poster`) : nécessite le vrai `ia-service`.
- Recommandations `COMPLET` relues depuis PostgreSQL sans `_poster` ; quota chat (`CHATBOT_QUOTA_ECHANGES`) appliqué en DB avant `_poster`.
- Contrôles Docker/PostgreSQL/CI complets non exécutés dans cette préparation.
- Aucune action Git distante / ClickUp n'a été réalisée.
