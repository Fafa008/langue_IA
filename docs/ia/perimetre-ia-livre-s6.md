# PRE-S6-03 — Périmètre IA livré (figé par le code)

> Document de gel factuel du périmètre du service IA réellement livré sur `develop`.
> Référence auditée : commit `5a97faa` (branche `develop`, alignée `origin/develop` au moment de la rédaction).
> Source de vérité : code (`ia-service/app/main.py`, `ia-service/app/api/*.py`, `ia-service/app/routes/chatbot.py`, `ia-service/app/agent/*.py`, `ia-service/app/agents/*.py`, `backend/app/services/ia.py`). En cas d'écart avec une prose documentaire, le code fait foi.

## 1. Point d'entrée et ressources partagées

- Point d'entrée : `ia-service/app/main.py`.
- Au démarrage (lifespan) : chargement `RegistrePrompts`, création du client LLM (`obtenir_client()`), création du client TTS (`obtenir_client_tts()`), construction du récupérateur RAG (`construire_recuperateur()`), construction de la mémoire courte (Redis si configuré, sinon `MemoireCourteVide`), enregistrement des agents, puis création du `Harness`.
- Garde-fous de démarrage : en `ENVIRONNEMENT=prod`, `IA_SERVICE_TOKEN` est requis ; une configuration LLM invalide empêche le démarrage. Une configuration TTS invalide empêche aussi le démarrage ; le défaut `TTS_FOURNISSEUR=desactive` reste valide.
- Ressources exposées sur `app.state` : `client_llm`, `client_tts`, `registre_agents`, `registre_prompts`, `recuperateur_rag`, `memoire`, `harness`.
- À l'arrêt : fermeture RAG, mémoire, client LLM, client TTS, puis réinitialisation des fabriques LLM/TTS.
- Sécurité : vérification du jeton interne (`X-IA-Token`) selon `app/core/securite.py` (obligatoire en production).

## 2. Routes HTTP exposées par le service IA

Total : **10 routes HTTP** (1 GET + 9 POST).

| Méthode | Chemin | Routeur / fichier | Agent Harness appelé | Contrat entrée / sortie (schémas) |
|---|---|---|---|---|
| GET | `/health` | `ia-service/app/main.py` | Aucun | `{ "status": "ok" }` |
| POST | `/diagnostic/evaluer` | `ia-service/app/api/diagnostic.py` (`prefix=/diagnostic`) | `diagnostic` (v1 par défaut ; v2 si `version_agent` demande la version de positionnement) | `RequeteAgent[EntreeDiagnostic \| EntreeDiagnosticPositionnement]` -> `ReponseAgent[ResultatDiagnostic \| ResultatDiagnosticPositionnement]` |
| POST | `/correction/reponse-libre` | `ia-service/app/api/correction.py` (`prefix=/correction`) | `correction` | `RequeteAgent[EntreeCorrection]` -> `ReponseAgent[ResultatCorrection]` |
| POST | `/bilan/session` | `ia-service/app/api/bilan.py` (`prefix=/bilan`) | `bilan` | `RequeteAgent[EntreeBilan]` -> `ReponseAgent[ResultatBilan]` |
| POST | `/recommandation/actions` | `ia-service/app/api/recommandation.py` (`prefix=/recommandation`) | `recommandation` | `RequeteAgent[EntreeRecommandation]` -> `ReponseAgent[ResultatRecommandation]` |
| POST | `/chatbot/message` | `ia-service/app/routes/chatbot.py` (`prefix=/chatbot`, exposé via `app/api/chatbot.py` shim) | `chatbot` (résolution par défaut = dernière version enregistrée) | `RequeteAgent[EntreeConversation]` -> `ReponseAgent[ResultatChatbot]` |
| POST | `/chatbot/correction` | `ia-service/app/routes/chatbot.py` | `chatbot-correction` | `RequeteAgent[EntreeCorrectionChatbot]` -> `ReponseAgent[ResultatCorrection]` |
| POST | `/chatbot/traduction` | `ia-service/app/routes/chatbot.py` | `chatbot-traduction` | `RequeteAgent[EntreeTraduction]` -> `ReponseAgent[ResultatTraduction]` |
| POST | `/chatbot/session/close` | `ia-service/app/routes/chatbot.py` | `chatbot-memoire` | `RequeteAgent[EntreeClotureSession]` -> `ReponseAgent[ChargeMemoireLongTerme]` |
| POST | `/chatbot/exercice` | `ia-service/app/routes/chatbot.py` | `chatbot-exercice` | `RequeteAgent[EntreeExercice]` -> `ReponseAgent[ResultatExercice]` |

Notes :
- `app/api/chatbot.py` est un shim de compatibilité qui réexporte `router` depuis `app.routes.chatbot`.
- Les routes métier retournent une enveloppe `ReponseAgent[...]` en succès, ou une enveloppe `ReponseErreur` traduite en statut HTTP via `app/core/codes_erreur.py`.
- Aucune route TTS HTTP n'est exposée. Le client TTS est initialisé au démarrage mais n'est pas branché sur une route.

## 3. Agents enregistrés dans le Harness

Total : **11 définitions d'agents** enregistrées au démarrage (`app/main.py`), correspondant à **9 codes d'agent** (2 codes ont 2 versions co-enregistrées).

| Code agent | Version | Définition / exécution | Prompt (id/version chargé par registre) | Schéma entrée | Schéma sortie | Budget ms |
|---|---:|---|---|---|---|---:|
| `diagnostic` | `1.0.0` | `agents/diagnostic.py` (`construire_definition`) | `diagnostic/evaluation@<registre>` (diagnostic v1) | `EntreeDiagnostic` | `ResultatDiagnostic` | 45 000 |
| `diagnostic` | `1.2.0` | `agents/diagnostic.py` (`construire_definition_positionnement`) | `diagnostic/evaluation@1.2.0` (`VERSION_EVALUATION_POSITIONNEMENT`) | `EntreeDiagnosticPositionnement` | `ResultatDiagnosticPositionnement` | 45 000 |
| `chatbot` | `1.2.0` | `agent/chatbot.py` (`definir_agent_chatbot`) | `chatbot/conversation@1.2.0` (`VERSION_CONVERSATION_CHATBOT`) | `EntreeChatbot` | `ResultatChatbot` | 30 000 |
| `chatbot` | `2.0.0` | `agent/conversation.py` (`definir_agent_conversation_chatbot`, tuteur v2 CECRL/Assimil + mémoire courte) | `chatbot/conversation@1.3.0` (`VERSION_CONVERSATION_CHATBOT_V2`) | `EntreeConversation` | `ResultatChatbot` | 35 000 |
| `chatbot-correction` | `1.0.0` | `agent/correction.py` (`definir_agent_correction_chatbot`) | `chatbot/correction@1.0.0` | `EntreeChatbot` | `ResultatCorrection` | 12 000 |
| `chatbot-traduction` | `1.0.0` | `agent/traduction.py` (`definir_agent_traduction_chatbot`) | `chatbot/traduction@1.0.0` | `EntreeTraduction` | `ResultatTraduction` | 15 000 |
| `chatbot-memoire` | `1.0.0` | `agent/memoire.py` (`definir_agent_memoire_chatbot`) | `chatbot/memoire@1.0.0` | `EntreeClotureSession` | `ChargeMemoireLongTerme` | 20 000 |
| `chatbot-exercice` | `1.0.0` | `agent/exercice.py` (`definir_agent_exercice_chatbot`) | `chatbot/exercice@1.0.0` | `EntreeExercice` | `ResultatExercice` | 20 000 |
| `correction` | `1.0.0` | `agents/correction.py` (`definir_agent_correction`) | `correction/reponse-libre@1.0.0` (`VERSION_CORRECTION_REPONSE_LIBRE`) | `EntreeCorrection` | `ResultatCorrection` | 45 000 |
| `bilan` | `1.0.0` | `agents/bilan.py` (`definir_agent_bilan`) | `bilan/session@1.0.0` (`VERSION_BILAN_SESSION`) | `EntreeBilan` | `ResultatBilan` | 30 000 |
| `recommandation` | `1.0.0` | `agents/recommandation.py` (`definir_agent_recommandation`) | `recommandation/actions@1.0.0` (`registre_prompts.identite_actions_recommandation()`) | `EntreeRecommandation` | `ResultatRecommandation` | 30 000 |

Notes :
- Le registre (`app/harness/registre.py`) indexe par `(code, version)`, refuse les doublons, et résout la dernière version SemVer quand aucune version n'est demandée.
- `chatbot` a deux versions enregistrées (`1.2.0` et `2.0.0`) ; la route `/chatbot/message` appelle `CODE_AGENT_CHATBOT` sans version explicite, donc la version résolue par défaut est la plus récente (`2.0.0`).
- `diagnostic` a deux contrats co-enregistrés (`1.0.0` et `1.2.0`) ; la route `/diagnostic/evaluer` sélectionne la version demandée via `requete.version_agent` (défaut v1 pour compatibilité).
- `app/agents/chatbot.py` est un shim de compatibilité qui réexporte la définition historique.

## 4. Intégration backend (client HTTP interne)

Le backend appelle le service IA via `backend/app/services/ia.py` (HTTP interne, timeout borné, validation Pydantic des enveloppes, aucun contenu apprenant/prompt/clé journalisé). Chemins utilisés :

| Fonction backend | Chemin IA appelé |
|---|---|
| `evaluer_diagnostic` | `POST /diagnostic/evaluer` |
| `evaluer_positionnement` | `POST /diagnostic/evaluer` (contrat v2) |
| `corriger_reponse_libre` | `POST /correction/reponse-libre` |
| `analyser_bilan_session` | `POST /bilan/session` |
| `envoyer_message_chatbot` | `POST /chatbot/message` |
| `corriger_message_chatbot` | `POST /chatbot/correction` |
| `traduire_message_chatbot` | `POST /chatbot/traduction` |
| `clore_session_chatbot` | `POST /chatbot/session/close` |
| `generer_exercice_chatbot` | `POST /chatbot/exercice` |
| `recommander_actions` | `POST /recommandation/actions` |

Le navigateur ne parle jamais au service IA : le frontend appelle le backend, qui relaie vers l'IA.

## 5. Composants hors route HTTP (livrés mais non exposés)

| Composant | État | Preuve |
|---|---|---|
| TTS (socle + adaptateur Google) | Initialisé au démarrage, `app.state.client_tts`, fermé à l'arrêt ; défaut `desactive` | `app/main.py`, `app/tts/*`, docs `docs/ia/US163-socle-tts.md`, `docs/ia/US164-adaptateur-google-tts.md` |
| Route TTS HTTP | **Non exposée** | Aucun `include_router`/endpoint TTS dans `app/main.py` ou `app/api/*` |
| RAG | Brancheable via `construire_recuperateur()` ; désactivé par défaut selon config (`RAG_CORPUS_ACTIF=false`) | `app/main.py`, `app/rag/*` |
| Mémoire courte | Redis si configuré, sinon `MemoireCourteVide` | `app/main.py`, `app/memory/*` |

## 6. Écarts de périmètre à connaître

- La prose de `AGENTS.md` (racine) mentionne « 5 routes » IA ; le code expose en réalité **10 routes HTTP** (dont 5 routes chatbot supplémentaires + `/health`).
- L'agent `chatbot` est présent en deux versions (`1.2.0` et `2.0.0`) sous le même code ; le comportement par défaut est la v2.
- L'agent `diagnostic` supporte deux contrats sur le même endpoint (`/diagnostic/evaluer`) via `version_agent`.
- TTS : code présent et initialisé, mais **aucun contrat HTTP client** exposé à ce stade.
- Ce document fige le périmètre livré observé dans le code ; il ne vaut pas validation produit/PO ni résultat d'exécution des tests.
