# Configuration de la démonstration générale

## Deux environnements distincts

| Contexte | Fichier | `NEXT_PUBLIC_MODE` | Effet |
| --- | --- | --- | --- |
| `npm run dev` local | `frontend/.env.development` (versionné) | `demo` (défaut) | Test, parcours et écrans simulés ; chat et reco réels |
| Docker / CI | `docker-compose.yml` | `reel` (forcé par défaut) | Les services appellent le backend réel |
| Playwright | `playwright.config.ts` | `reel` (forcé) | L'API est interceptée par les scénarios |

Il n'y a que ces deux presets. En `demo`, `src/lib/env.ts` expose `API_MOCK=true` (test et écrans simulés) et
`PARCOURS_MOCK=true` (parcours affiché simulé), mais `parcoursPersonnaliseService` délègue le chat et les
recommandations au service HTTP : le navigateur ne parle toujours qu'au backend, jamais au service IA.
`app/providers.tsx` obtient automatiquement un JWT pour le compte apprenant du seed. Le test simulé affiche son
résultat en fin de parcours (les exercices « Passer » sont des abandons comptés 0 point, sans bonne réponse
inventée) ; le store de session garde sa
langue, qui pilote alors le contenu du parcours simulé (`frontend/src/mocks/parcours-langues.ts`) : test anglais →
mock anglais (`fr`, `en`, `it`, `de`, `zh` / HSK). Sans test terminé, la langue vient du `code_langue` du parcours
backend ; sans backend ni test, le mock reste en français.

## Valeurs recommandées pour la démo du mémoire

Dans le `.env` racine (non versionné, ne jamais committer) :

```dotenv
SEED_DEMO=true
LLM_FOURNISSEUR=factice
LLM_FACTICE_SCENARIO=demonstration
RAG_CORPUS_ACTIF=false
```

`ENVIRONNEMENT=prod` (variable de l'IA) interdit le fournisseur `factice`. Le scénario
`demonstration` valide le contrat et le comportement, pas la qualité linguistique : l'annoncer
pendant la démonstration.

## Mode démo backend `DEMO_MODE` (US161-BE) — rejeu sans réseau ni `ia-service`

Trois interrupteurs portent le mot « démo » mais ne font pas le même travail :

| Variable | Service | Effet quand elle vaut `true` / `demo` / `demonstration` |
| --- | --- | --- |
| `DEMO_MODE=true` (`DEMO_MODE=false` par défaut) | **Backend** (`backend/app/core/config.py`) | Le client IA du backend (`app.services.ia._poster`) sert les réponses depuis un catalogue local **sans aucun appel** à `ia-service`, à un LLM ou au réseau. |
| `LLM_FACTICE_SCENARIO=demonstration` (`LLM_FOURNISSEUR=factice`) | **Service IA** (`ia-service`) | `ia-service` répond avec son LLM factice déterministe : le backend l'appelle toujours en HTTP et `ia-service` doit être démarré. |
| `NEXT_PUBLIC_MODE=demo` | **Frontend** (`frontend`) | Test/parcours/écrans simulés dans le navigateur, mais chat et recommandations passent encore par le backend. |

### Activation et garde de production

Dans le `.env` racine (lu par `docker compose` via `DEMO_MODE: ${DEMO_MODE:-false}` dans `docker-compose.yml`),
ou dans l'environnement du processus backend hors Docker :

```dotenv
DEMO_MODE=true
# Utile en hors Docker pour éviter toute tentative de connexion sur une route non couverte hors _poster :
IA_SERVICE_URL=
```

Redémarrer le conteneur backend après avoir modifié `.env` (`docker compose up -d backend` en mode détaché, ou
relancer `make dev`). `Settings` **refuse de démarrer** si `DEMO_MODE=true` avec `ENVIRONMENT=production` ou `prod`.
Avec `DEMO_MODE=false` (défaut), le code du client HTTP et la gestion d'erreurs (`non_configure`, `timeout`, …)
sont strictement inchangés.

### Recherche par empreinte (`hash` de l'entrée + version du prompt)

Le module `backend/app/services/cache_demo_ia.py` calcule une clé SHA-256 du JSON canonique contenant :

- le chemin de la route (`/correction/reponse-libre`, `/diagnostic/evaluer`, `/chatbot/message`, etc.) ;
- la **`version_prompt`** résolue pour la route et la `version_agent` effective (`None` vaut `1.0.0` pour
  `/diagnostic/evaluer` et `2.0.0` pour `/chatbot/message`, comme dans `ia-service` ; une requête de positionnement
  v2 sans `version_agent` est traitée comme `1.2.0`). Si la version demandée est inconnue du registre de prompts,
  la clé retombe sur `version_agent` pour ne pas mélanger deux versions distinctes ;
- `contexte` et `entree` sérialisés depuis le schéma Pydantic du backend (défauts appliqués, `None` exclus).

Sont retirés de l'empreinte les seuls identifiants techniques qui changent d'une exécution à l'autre : `request_id`,
`version_agent` (déjà représenté par `version_prompt` ou la version résolue), `identifiant_session`, `id_message`,
`profil_id` et les `id_question` (clés SQL locales). À l'inverse, **tout changement pédagogique** (texte tapé, message
du chat, consigne, langue, niveau préliminaire, `niveau_confirme`, leçon atteinte, historique de conversation, score
préliminaire…) produit une **clé différente**.

Avant d'être renvoyée à l'orchestrateur backend, toute réponse rejouée (HIT ou MISS) est revalidée par le schéma
Pydantic `Reponse*IA` (`extra="forbid"`) **et** par le même vérificateur métier que l'appel réel
(`verifier_feedback`, `verifier_reponse_diagnostic(_v2)`, `verifier_corrections`, `verifier_recommandation`, …).
Si aucune réponse conforme ne peut être produite localement, `ErreurServiceIA("reponse_invalide")` est levée comme
pour une réponse invalide du service IA.

### HIT (réponse pré-enregistrée) et MISS (repli local honnête)

Le catalogue versionné est `backend/app/data/reponses_demo_ia.json` (inclus dans l'image backend par `COPY . .`).
Il contient 30 entrées couvrant les 9 routes IA du backend et les deux versions de prompt du diagnostic
(`diagnostic/evaluation@1.1.0` en agent `1.0.0`, `diagnostic/evaluation@1.2.0` en agent `1.2.0`) ainsi que les deux
versions du tuteur (`chatbot/conversation@1.3.0` en agent `2.0.0`, `chatbot/conversation@1.2.0` en agent `1.2.0`) :

- les **requêtes canoniques partagées** de `contrats/ia/` et de `backend/scripts/verifier_contrat_ia.py`
  (correction leçons 1, 49, 50, 56 ; diagnostic v1 ; positionnement v2 ; recommandation contrat) ;
- les exercices de rédaction semés aux **leçons 12 et 50** (`app/seed_parcours.py`, comptes US155 ci-dessous) ;
- des échanges types du chat (faute de pronom `i`, prétérit au marché, réponses du tuteur associées et leurs
  traductions), la correction séparée, la traduction, la clôture de session, un exercice ciblé, le bilan de session
  et des recommandations de parcours.

Ces réponses ont été produites hors ligne par le **vrai Harness** d'`ia-service` (agents et registre de prompts
réels, `FakeLLMClient` piloté par des gabarits pédagogiques, sans réseau) puis validées par les schémas et contrôles
métier du backend. **Elles n'ont pas encore été relues par l'expert IA** : chaque entrée du fichier porte
`"statut_relecture": "EN_ATTENTE_RELECTURE_US161_IA"` (et `statut_relecture_global` au même niveau racine). La revue
pédagogique est la tâche **US161-IA** ; `DEMO_MODE` ne l'attend pas pour fonctionner, mais la clôture de `US161`
reste subordonnée à cette relecture.

Sur un **HIT**, l'enveloppe pré-enregistrée est renvoyée avec `request_id` (et les identifiants de session, message,
profil ou questions cités) réécrits à partir de la requête courante, les versions alignées et la cohérence métier
maintenue (phase passive sans version corrigée, phase active avec version corrigée si erreurs citées, domaines
demandés pour les recommandations…).

Sur un **MISS** (hash absent, par exemple une phrase saisie librement par l'apprenant pendant la démo), un gabarit
local de **même route et même version de prompt** est adapté de façon déterministe à la requête, sans inventer de
citation ni de résultat qui ne serait pas observé :

- **correction rédaction** : phase et leçon recalculées, seuls les extraits réellement présents dans le texte saisi
  sont cités (plus le repérage du pronom anglais `i` en minuscule), `points_forts` et commentaire génériques et
  honnêtes (aucun point fort du gabarit recopié) ; version corrigée reconstruite par remplacement local en phase
  active, absente en phase passive ;
- **chat / correction séparée** : réponse générique du tuteur et corrections limitées aux extraits présents dans le
  message (ou à `i` → `I` en anglais) ;
- **traduction** : le message honnête « Traduction non pré-enregistrée pour cette phrase… » remplace toute
  traduction d'une autre phrase — on ne traduit jamais une nouvelle phrase en prétendant que c'est du pré-enregistré ;
- **bilan de session** et **clôture de session** : listes d'erreurs vidées (le contrat l'autorise) plutôt que
  d'attribuer à l'apprenant les erreurs d'un autre historique ;
- **exercice ciblé** : énoncé générique construit autour de l'erreur demandée, avec `descripteur_id` explicite
  `demo-local-sans-descripteur-officiel` (pas de faux descripteur CECRL/HSK officiel) ;
- **diagnostic / positionnement** : niveau, référentiel et écart recalculés depuis le contexte, `id_question`
  réassignés aux preuves réellement citables (`_preuve_directe`), observations remplacées par des constats
  génériques par domaine ;
- **recommandation** : actions reconstruites pour les domaines réellement demandés (priorités contiguës, types
  d'exercice imposés par le domaine), `resume` listant les domaines effectivement retenus.

Pour identifier HIT vs MISS en démo, les journaux du backend (`app.services.cache_demo_ia`, niveau `INFO`) écrivent
une ligne par appel : `Réponse IA servie par le cache démo (HIT, chemin=…)` ou `… de repli servie par le cache démo
(MISS, chemin=…)` (sans le contenu de la réponse).

### Limites à connaître pendant la démonstration

- `DEMO_MODE` intercepte uniquement `app.services.ia._poster`. Le script `scripts/verifier_contrat_ia.py` appelle
  en plus `httpx.post` directement pour vérifier le refus HTTP 422 « sans leçon atteinte » (`verifier_refus_sans_lecon`) :
  cette étape précise exige le vrai `ia-service` (les autres fonctions du script passent par `_poster` et réussissent
  en HIT pour les leçons 1, 49, 50, 56, le diagnostic v1, le positionnement v2 et la recommandation de référence).
- Les recommandations déjà persistées en base avec le statut `COMPLET` sur `parcours.recommandation_ia` sont relues
  depuis PostgreSQL par `services/recommandation.py` sans rappeler `_poster` : c'est le comportement normal du cache
  métier existant.
- Le chat applique toujours le quota d'échanges (`CHATBOT_QUOTA_ECHANGES`) en base avant d'appeler `_poster` :
  en mode démo répétée, penser à clôturer/renouveler la session ou réinitialiser la base de démo si le quota est atteint.
  La requête chat d'un compte US155 (`niveau_preliminaire="B2"`, `niveau_confirme=true`, sans `lecon_atteinte`,
  `version_agent` omis) résout `chatbot/conversation@1.3.0` et trouve en HIT les messages pré-enregistrés du
  catalogue.
- `US161-FE` (bandeau frontend facultatif indiquant le mode démo) n'est pas livré par `US161-BE` ; le backend ne
  modifie aucun champ du contrat public pour signaler le rejeu.

## Comptes de démonstration

| Rôle / profil | E-mail | Mot de passe | Parcours semé (`SEED_DEMO=true`) |
| --- | --- | --- | --- |
| Apprenant (phase **passive**, US155) | `apprenant@digitheque.mg` | `Demo2026` | Anglais B2 (niveau final B2 confirmé), **leçon 12** atteinte |
| Apprenant (phase **active**, US155) | `apprenant.actif@digitheque.mg` | `Demo2026` | Anglais B2 (niveau final B2 confirmé), **leçon 50** atteinte |
| Formateur | `formateur@digitheque.mg` | `Demo2026` | — |
| Administrateur | `admin@digitheque.mg` | `Demo2026` | — |

Pour ces deux comptes, le contexte IA réellement construit par le backend est :

- en **correction de rédaction** : `niveau_preliminaire="B2"`, `niveau_confirme=false`,
  `lecon_atteinte=12` (ou `50`), `mots_minimum=10` pour la rédaction « Votre matinée » (consigne « Écrivez trois
  phrases sur votre matinée : l'heure du réveil, le petit-déjeuner et le départ. ») et `mots_minimum=20` pour la
  rédaction « Votre dernier week-end » (consigne « Écrivez au moins quatre phrases sur votre dernier week-end
  (où, avec qui, quoi). ») ; les rédactions pré-enregistrées de ces deux leçons sont servies en HIT, toute autre
  rédaction reçoit le repli local PASSIVE (max 3 erreurs, sans version corrigée) ou ACTIVE (max 8 erreurs, version
  corrigée si erreurs relevées) ;
- en **chatbot** : `niveau_preliminaire="B2"`, `niveau_confirme=true` (car `id_niveau_final` est semé à B2), sans
  `lecon_atteinte` dans le contexte ; le premier message d'une session (historique `[]`) correspond aux requêtes HIT
  du catalogue si son texte est pré-enregistré, et les messages suivants (historique non vide) tombent en MISS sauf
  correspondance exacte d'un historique du catalogue.

Le seed est idempotent (insert-only) : modifier `PERMISSIONS_INITIALES` ou `DROITS_PAR_ROLE`
ne reconfigure pas une base déjà peuplée. Les deux comptes US155 ne sont créés que si `SEED_DEMO=true` et ne sont
jamais recréés/modifiés s'ils existent déjà : utiliser `make seed` ou `make reset` sur une base vierge pour obtenir
le parcours semé exact.

## Vérification rapide

```bash
make dev
curl --fail --silent http://localhost:8000/health
docker compose exec -T backend python -c \
  "import urllib.request; urllib.request.urlopen('http://ia-service:8001/health', timeout=3)"
curl --fail --silent http://localhost:8000/api/v1/formules
```

L'apprenant doit pouvoir se connecter et obtenir un parcours : le job Docker de CI reproduit
exactement ce contrôle (seed, healthchecks, contrat IA).
