"""Cache de réponses IA pré-enregistrées pour la démonstration hors ligne (US161-BE).

Activé uniquement quand ``DEMO_MODE=true`` côté backend (combinaison refusée en production par ``Settings``).
``app.services.ia._poster`` délègue alors à :func:`servir_reponse_demo` **avant** toute résolution d'URL ou création
de client HTTP : en mode démo, aucun appel réseau n'est émis (ni vers ``ia-service``, ni vers un fournisseur LLM).

Clé de cache : SHA-256 du JSON canonique réunissant ``chemin``, ``version_prompt`` résolue (ou ``version_agent``
effectif si cette version n'a pas de prompt référencé), ``contexte`` et ``entree`` sérialisés depuis le modèle
Pydantic backend (défauts appliqués, ``None`` exclus). Seuls ``request_id``, ``version_agent`` (déjà représenté par
la version résolue), ``identifiant_session``, ``id_message``, ``profil_id`` et les ``id_question`` propres à la base
sont exclus de l'empreinte : changer de session, de compte ou de base reseedée ne perd pas le rejeu, alors que toute
variation de contenu pédagogique (réponse, message, consigne, langue, niveau, leçon, prompt…) change la clé.

Deux issues, toutes deux sans réseau et revalidées (Pydantic + vérificateurs métier du backend) avant retour :
- ``HIT`` : réponse pré-enregistrée du catalogue ``app/data/reponses_demo_ia.json``, identifiants techniques réécrits
  depuis la requête courante et cohérence métier adaptée (phase, preuves citées, domaines demandés…) ;
- ``MISS`` : gabarit local de même route et même ``version_prompt`` adapté de façon déterministe à la requête
  (ex. texte libre tapé pendant la démo). Si aucun gabarit sûr ne peut satisfaire le contrat, lève
  ``ErreurServiceIA("reponse_invalide")`` comme un client IA classique — jamais de contenu non validé.

Les réponses du catalogue ont été relues localement (statut ``RELUE_LOCALEMENT_US161_IA`` dans les métadonnées).
La validation humaine finale US161-IA (Fafa/PO) reste requise avant clôture officielle de la tâche.
"""

from __future__ import annotations

import copy
import hashlib
import json
import logging
import re
from functools import lru_cache
from pathlib import Path
from typing import Any, TypeVar

from pydantic import BaseModel, ValidationError

from app.schemas.ia import (
    NIVEAUX_IA,
    TYPE_EXERCICE_PAR_DOMAINE_IA,
    VERSION_AGENT_DIAGNOSTIC,
    VERSION_AGENT_POSITIONNEMENT,
    VERSION_PROMPT_DIAGNOSTIC,
    VERSION_PROMPT_POSITIONNEMENT,
    ReponseBilanIA,
    ReponseChatbotIA,
    ReponseClotureIA,
    ReponseCorrectionChatbotIA,
    ReponseCorrectionIA,
    ReponseDiagnosticIA,
    ReponseExerciceIA,
    ReponsePositionnementIA,
    ReponseRecommandationIA,
    ReponseTraductionChatbotIA,
    RequeteBilanIA,
    RequeteChatbotIA,
    RequeteClotureIA,
    RequeteCorrectionChatbotIA,
    RequeteCorrectionIA,
    RequeteDiagnosticIA,
    RequeteExerciceIA,
    RequetePositionnementIA,
    RequeteRecommandationIA,
    RequeteTraductionChatbotIA,
)
from app.services.phase_parcours import phase_parcours

logger = logging.getLogger(__name__)

TModele = TypeVar("TModele", bound=BaseModel)

STATUT_RELECTURE_INITIAL = "RELUE_LOCALEMENT_US161_IA"
ERREURS_MAX_PASSIVE = 3
ERREURS_MAX_ACTIVE = 8

# Miroirs des constantes ``CHEMIN_*`` de ``app.services.ia`` (testées pour rester identiques).
CHEMIN_EVALUATION = "/diagnostic/evaluer"
CHEMIN_CORRECTION = "/correction/reponse-libre"
CHEMIN_BILAN = "/bilan/session"
CHEMIN_CHATBOT = "/chatbot/message"
CHEMIN_CORRECTION_CHATBOT = "/chatbot/correction"
CHEMIN_TRADUCTION_CHATBOT = "/chatbot/traduction"
CHEMIN_CLOTURE_CHATBOT = "/chatbot/session/close"
CHEMIN_EXERCICE_CHATBOT = "/chatbot/exercice"
CHEMIN_RECOMMANDATION = "/recommandation/actions"

CHEMIN_CATALOGUE = Path(__file__).resolve().parents[1] / "data" / "reponses_demo_ia.json"

# Correspondance (chemin, version_agent effectif) -> version_prompt publiée par ia-service.
# Vérifiée par test contre ``ia-service/app/prompts/registre.py`` :
# - route /diagnostic/evaluer : ``version_agent or "1.0.0"`` (``None`` vaut donc 1.0.0, PAS la dernière version) ;
# - route /chatbot/message : Harness résout ``None`` en max SemVer = 2.0.0 (prompt conversation@1.3.0) ;
# - toutes les autres routes n'ont qu'un agent en 1.0.0 (``None`` résout en 1.0.0).
_PROMPT_PAR_VERSION: dict[str, dict[str, str]] = {
    CHEMIN_EVALUATION: {
        VERSION_AGENT_DIAGNOSTIC: VERSION_PROMPT_DIAGNOSTIC,
        VERSION_AGENT_POSITIONNEMENT: VERSION_PROMPT_POSITIONNEMENT,
    },
    CHEMIN_CORRECTION: {"1.0.0": "correction/reponse-libre@1.0.0"},
    CHEMIN_CHATBOT: {
        "1.2.0": "chatbot/conversation@1.2.0",
        "2.0.0": "chatbot/conversation@1.3.0",
    },
    CHEMIN_CORRECTION_CHATBOT: {"1.0.0": "chatbot/correction@1.0.0"},
    CHEMIN_TRADUCTION_CHATBOT: {"1.0.0": "chatbot/traduction@1.0.0"},
    CHEMIN_CLOTURE_CHATBOT: {"1.0.0": "chatbot/memoire@1.0.0"},
    CHEMIN_EXERCICE_CHATBOT: {"1.0.0": "chatbot/exercice@1.0.0"},
    CHEMIN_RECOMMANDATION: {"1.0.0": "recommandation/actions@1.0.0"},
    CHEMIN_BILAN: {"1.0.0": "bilan/session@1.0.0"},
}

# Version effective quand ``requete.version_agent`` vaut ``None``, selon la logique propre de chaque route IA.
_VERSION_EFFECTIVE_PAR_DEFAUT: dict[str, str] = {
    CHEMIN_EVALUATION: "1.0.0",
    CHEMIN_CORRECTION: "1.0.0",
    CHEMIN_CHATBOT: "2.0.0",
    CHEMIN_CORRECTION_CHATBOT: "1.0.0",
    CHEMIN_TRADUCTION_CHATBOT: "1.0.0",
    CHEMIN_CLOTURE_CHATBOT: "1.0.0",
    CHEMIN_EXERCICE_CHATBOT: "1.0.0",
    CHEMIN_RECOMMANDATION: "1.0.0",
    CHEMIN_BILAN: "1.0.0",
}


def resoudre_version_prompt(chemin: str, version_agent: str | None) -> str | None:
    """Retourner la ``version_prompt`` publiée attendue pour ``(chemin, version_agent)``, ou ``None`` si inconnue."""
    effective = version_agent if version_agent is not None else _VERSION_EFFECTIVE_PAR_DEFAUT.get(chemin)
    if effective is None:
        return None
    return _PROMPT_PAR_VERSION.get(chemin, {}).get(effective)


def _version_effective(chemin: str, version_agent: str | None) -> str | None:
    return version_agent if version_agent is not None else _VERSION_EFFECTIVE_PAR_DEFAUT.get(chemin)


def _version_agent_resolue(chemin: str, requete: BaseModel) -> str | None:
    """Version d'agent effective pour le rejeu (une requête v2 sans ``version_agent`` reste une requête v2)."""
    version_agent = getattr(requete, "version_agent", None)
    if version_agent is None and chemin == CHEMIN_EVALUATION and isinstance(requete, RequetePositionnementIA):
        version_agent = "1.2.0"
    return _version_effective(chemin, version_agent)


def _sans_ids_volatils(valeur: Any, *, chemin_courant: str = "") -> Any:
    """Recopier ``valeur`` en retirant uniquement les identifiants techniques variables d'un appel à l'autre."""
    if isinstance(valeur, dict):
        resultat: dict[str, Any] = {}
        for cle, contenu in valeur.items():
            if cle in {"identifiant_session", "id_message"}:
                continue
            if cle == "profil_id" and chemin_courant == "profil":
                continue
            resultat[cle] = _sans_ids_volatils(contenu, chemin_courant=cle)
        return resultat
    if isinstance(valeur, list):
        return [_sans_ids_volatils(element, chemin_courant=chemin_courant) for element in valeur]
    return valeur


def cle_requete(chemin: str, requete: BaseModel) -> str:
    """Empreinte SHA-256 (64 hexadécimaux) de la route, de la version de prompt et de l'entrée non volatile."""
    version_resolue = _version_agent_resolue(chemin, requete)
    version_prompt = resoudre_version_prompt(chemin, version_resolue)
    charge = requete.model_dump(mode="json", exclude_none=True)
    charge.pop("request_id", None)
    charge.pop("version_agent", None)
    entree = _sans_ids_volatils(charge.get("entree", {}))
    # ``id_question`` est l'identifiant SQL de la ligne de question (variable selon la base/reseed) :
    # l'ordre de la liste ``reponses`` et le contenu pédagogique suffisent à identifier la copie du test.
    for champ_liste in ("reponses", "points_faibles"):
        elements = entree.get(champ_liste) if isinstance(entree, dict) else None
        if isinstance(elements, list):
            for element in elements:
                if isinstance(element, dict):
                    element.pop("id_question", None)
    materiau: dict[str, Any] = {"chemin": chemin, "entree": entree, "contexte": charge.get("contexte", {})}
    if version_prompt is not None:
        materiau["version_prompt"] = version_prompt
    else:
        materiau["version_agent"] = version_resolue
    brut = json.dumps(materiau, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(brut.encode("utf-8")).hexdigest()


@lru_cache(maxsize=2)
def _entrees_catalogue(chemin_catalogue: str) -> tuple[dict[str, Any], ...]:
    brut = json.loads(Path(chemin_catalogue).read_text(encoding="utf-8"))
    if brut.get("schema_version") != 1 or not isinstance(brut.get("entrees"), list):
        raise ValueError("Catalogue de réponses démo invalide (schema_version/entrees).")
    return tuple(brut["entrees"])


@lru_cache(maxsize=2)
def _index_par_cle(chemin_catalogue: str) -> dict[str, dict[str, Any]]:
    index: dict[str, dict[str, Any]] = {}
    for entree in _entrees_catalogue(chemin_catalogue):
        cle = entree["cle"]
        if cle in index:
            raise ValueError(f"Clé dupliquée dans le catalogue démo ({cle[:12]}).")
        index[cle] = entree
    return index


def reinitialiser_cache() -> None:
    """Vider les caches mémoire du catalogue (utilisé par les tests qui remplacent le fichier)."""
    _entrees_catalogue.cache_clear()
    _index_par_cle.cache_clear()


def _normaliser(texte: str) -> str:
    return " ".join(texte.split()).casefold()


# Textes pédagogiques génériques utilisés uniquement en repli local (MISS) lorsque les extraits du gabarit ne
# correspondent pas au texte réellement saisi par l'apprenant. Aucune citation inventée n'est présentée comme preuve.
_OBSERVATION_PAR_DOMAINE: dict[str, str] = {
    "grammaire": "Des formulations du texte montrent une maîtrise encore instable de la grammaire.",
    "vocabulaire": "Le lexique employé dans la réponse reste parfois imprécis pour exprimer l'idée.",
    "expression_ecrite": "Le texte produit gagnerait en structure et en précision de formulation.",
    "expression_orale": "L'expression orale gagne à gagner en fluidité et en naturel de formulation.",
    "comprehension_ecrite": "La compréhension du passage écrit laisse subsister une ambiguïté.",
    "comprehension_orale": "La compréhension de l'extrait oral demande à être consolidée.",
}

_JUSTIFICATION_PAR_DOMAINE: dict[str, str] = {
    "grammaire": "Travailler les structures de phrase fréquentes permet de fiabiliser l'expression.",
    "vocabulaire": "Enrichir le champ lexical du thème aide à formuler des idées plus précises.",
    "expression_ecrite": "S'entraîner sur de courtes rédactions guidées consolide l'organisation des phrases.",
    "expression_orale": "S'entraîner à parler sur des situations familières renforce la spontanéité.",
    "comprehension_ecrite": "Lire des textes courts avec des questions de détail améliore la compréhension fine.",
    "comprehension_orale": "Écouter de courts échanges et les reformuler améliore l'écoute active.",
}

_ACTION_PAR_DOMAINE: dict[str, tuple[str, str]] = {
    "grammaire": (
        "Refaire une série d'exercices courts sur la structure de phrase et les temps.",
        "Le point faible « grammaire » se travaille par la pratique répétée des structures ciblées.",
    ),
    "vocabulaire": (
        "Apprendre puis réutiliser dans des phrases personnelles une quinzaine de mots du thème.",
        "Le point faible « vocabulaire » se consolide par l'emploi actif du lexique.",
    ),
    "comprehension_ecrite": (
        "Lire un court texte adapté au niveau puis répondre à des questions de compréhension.",
        "Le point faible « comprehension_ecrite » demande un entraînement régulier sur des textes courts.",
    ),
    "comprehension_orale": (
        "Écouter deux courtes situations de dialogue et en noter les informations principales.",
        "Le point faible « comprehension_orale » se travaille par des écoutes guidées courtes.",
    ),
    "expression_orale": (
        "S'enregistrer une minute sur une situation familière puis écouter et reformuler.",
        "Le point faible « expression_orale » se développe par la prise de parole guidée.",
    ),
}

_COMMENTAIRE_MISS_SANS_ERREUR = "Aucune erreur n'a été repérée par la correction locale pour ce texte."
_COMMENTAIRE_MISS_AVEC_ERREUR = "Voici les points que la correction de démonstration a pu relever dans votre texte."
_CONSEIL_MISS = "Relisez les corrections proposées puis réécrivez une phrase en appliquant ces remarques."
_OBSERVATION_I_CHATBOT = {
    "extrait": "i",
    "correction": "I",
    "explication": "En anglais, le pronom « I » prend toujours une majuscule.",
}


def _erreur_majuscule_i(texte: str) -> dict[str, str] | None:
    """Repérer un pronom « i » isolé en minuscule (anglais), sans jamais citer hors du texte."""
    if re.search(r"(?<![A-Za-z])i(?![A-Za-z])", texte) is None:
        return None
    return dict(_OBSERVATION_I_CHATBOT)


def _remplacer_sans_casse(texte: str, extrait: str, correction: str) -> str:
    """Remplacer la première occurrence de ``extrait`` dans ``texte`` en tolérant casse et espaces variables.

    Des bornes non alphabétiques sont ajoutées autour des bords alphanumériques : un extrait ``"i"`` ne doit
    remplacer que le pronom isolé, jamais la lettre initiale de ``"living"`` ou d'un autre mot.
    """
    extrait_nettoye = extrait.strip()
    morceaux = [re.escape(partie) for partie in extrait_nettoye.split()]
    if not morceaux:
        return texte
    motif = r"\s+".join(morceaux)
    if extrait_nettoye[0].isalnum():
        motif = r"(?<![A-Za-z])" + motif
    if extrait_nettoye[-1].isalnum():
        motif = motif + r"(?![A-Za-z])"
    remplace, _ = re.subn(motif, lambda _: correction, texte, count=1, flags=re.IGNORECASE)
    return remplace


def _adapter_diagnostic(donnees: dict[str, Any], requete: RequeteDiagnosticIA, *, est_miss: bool, v2: bool) -> None:
    from app.services.analyse_diagnostic import _preuve_directe

    resultat = donnees["resultat"]
    contexte = requete.contexte
    referentiel = "HSK" if contexte.code_langue == "zh" else "CECRL"
    niveaux = NIVEAUX_IA[referentiel]
    resultat["code_langue"] = contexte.code_langue
    resultat["referentiel"] = contexte.referentiel
    resultat["niveau_preliminaire"] = contexte.niveau_preliminaire
    if resultat.get("niveau_estime") not in niveaux:
        resultat["niveau_estime"] = (
            contexte.niveau_preliminaire if contexte.niveau_preliminaire in niveaux else niveaux[0]
        )
    indice_preliminaire = (
        niveaux.index(contexte.niveau_preliminaire)
        if contexte.niveau_preliminaire in niveaux
        else niveaux.index(resultat["niveau_estime"])
    )
    resultat["ecart_avec_niveau_preliminaire"] = max(
        -5, min(5, niveaux.index(resultat["niveau_estime"]) - indice_preliminaire)
    )

    if v2:
        if not resultat.get("justification"):
            resultat["justification"] = (
                "Estimation fondée sur les réponses fournies et le score préliminaire du test de positionnement."
            )
        resultat["statut"] = (
            "a_verifier"
            if any(
                getattr(p, "confiance_stt", None) is not None and p.confiance_stt < 0.7 for p in requete.entree.reponses
            )
            else "succes"
        )
    else:
        resultat.pop("justification", None)
        resultat.pop("statut", None)

    preuves_disponibles = list(requete.entree.reponses)
    points_adaptes: list[dict[str, Any]] = []
    domaines_vus: set[str] = set()
    ids_utilises: set[str] = set()
    for point in resultat.get("points_faibles", []):
        domaine = point.get("domaine")
        if domaine in domaines_vus or len(points_adaptes) >= 5:
            continue
        candidat = next(
            (p for p in preuves_disponibles if p.id_question not in ids_utilises and _preuve_directe(domaine, p)),
            None,
        )
        if candidat is None:
            continue
        nouveau_point = dict(point)
        nouveau_point["id_question"] = candidat.id_question
        if est_miss:
            nouveau_point["observation"] = _OBSERVATION_PAR_DOMAINE.get(
                domaine, "Cette compétence peut encore être consolidée."
            )
            nouveau_point["justification"] = _JUSTIFICATION_PAR_DOMAINE.get(
                domaine, "Un entraînement ciblé sur ce domaine est recommandé."
            )
        points_adaptes.append(nouveau_point)
        domaines_vus.add(domaine)
        ids_utilises.add(candidat.id_question)

    resultat["points_faibles"] = points_adaptes
    if resultat.get("score_confiance", 0.0) == 0.0 and points_adaptes:
        resultat["score_confiance"] = 0.8
    if resultat.get("score_confiance", 0.0) == 0.0:
        resultat["points_faibles"] = []
    if resultat.get("phase_assimil") == "activation" and not any(
        p.type_reponse in ("texte", "audio") for p in preuves_disponibles
    ):
        resultat["phase_assimil"] = "impregnation"


def _adapter_correction(donnees: dict[str, Any], requete: RequeteCorrectionIA, *, est_miss: bool) -> None:
    lecon = requete.contexte.lecon_atteinte
    if lecon is None:
        return
    phase = phase_parcours(lecon).value
    resultat = donnees["resultat"]
    resultat["lecon_atteinte"] = lecon
    resultat["phase"] = phase

    texte_normalise = _normaliser(requete.entree.reponse)
    maximum = ERREURS_MAX_PASSIVE if phase == "PASSIVE" else ERREURS_MAX_ACTIVE
    erreurs_filtrees: list[dict[str, Any]] = []
    vus: set[str] = set()
    for erreur in resultat.get("erreurs", []):
        extrait = erreur.get("extrait", "")
        cle_extrait = _normaliser(extrait)
        if not cle_extrait or cle_extrait in vus or cle_extrait not in texte_normalise:
            continue
        if extrait == erreur.get("correction") or len(extrait) > 120 or len(erreur.get("correction", "")) > 120:
            continue
        if len(erreur.get("explication", "")) > 240:
            continue
        erreurs_filtrees.append(dict(erreur))
        vus.add(cle_extrait)
        if len(erreurs_filtrees) >= maximum:
            break

    if est_miss and requete.contexte.code_langue == "en" and "i" not in vus and len(erreurs_filtrees) < maximum:
        erreur_i = _erreur_majuscule_i(requete.entree.reponse)
        if erreur_i is not None:
            erreurs_filtrees.append(erreur_i)
            vus.add("i")

    resultat["erreurs"] = erreurs_filtrees

    if phase == "PASSIVE":
        resultat["reformulation"] = None
    elif erreurs_filtrees:
        if est_miss:
            texte = requete.entree.reponse
            for erreur in erreurs_filtrees:
                texte = _remplacer_sans_casse(texte, erreur["extrait"], erreur["correction"])
            resultat["reformulation"] = texte[:5000] or requete.entree.reponse[:5000]
        elif not resultat.get("reformulation"):
            texte = requete.entree.reponse
            for erreur in erreurs_filtrees:
                texte = _remplacer_sans_casse(texte, erreur["extrait"], erreur["correction"])
            resultat["reformulation"] = texte[:5000] or requete.entree.reponse[:5000]
    else:
        resultat["reformulation"] = None

    if est_miss:
        # Ne reprendre ni les points forts ni les observations du gabarit : ils décriraient un autre texte.
        points_forts_miss: list[str] = []
        if len(requete.entree.reponse.split()) >= requete.entree.mots_minimum:
            points_forts_miss.append("Le nombre minimum de mots demandé est atteint.")
        resultat["points_forts"] = points_forts_miss
        if erreurs_filtrees:
            resultat["commentaire"] = _COMMENTAIRE_MISS_AVEC_ERREUR
            resultat["conseil"] = _CONSEIL_MISS
            resultat["score"] = min(resultat.get("score", 70), 75)
        else:
            resultat["commentaire"] = _COMMENTAIRE_MISS_SANS_ERREUR
            resultat["conseil"] = "Continuez à écrire des phrases personnelles sur les thèmes de vos leçons."
            resultat["score"] = max(resultat.get("score", 80), 80)


def _adapter_chatbot(donnees: dict[str, Any], requete: RequeteChatbotIA, *, est_miss: bool) -> None:
    message_normalise = _normaliser(requete.entree.message)
    corrections = []
    for correction in donnees["resultat"].get("corrections", []):
        extrait = _normaliser(correction.get("extrait", ""))
        if extrait and extrait in message_normalise and len(corrections) < 3:
            corrections.append(dict(correction))
    if est_miss and requete.contexte.code_langue == "en" and len(corrections) < 3:
        if not any(_normaliser(c.get("extrait", "")) == "i" for c in corrections):
            erreur_i = _erreur_majuscule_i(requete.entree.message)
            if erreur_i is not None:
                corrections.append(erreur_i)
    donnees["resultat"]["corrections"] = corrections[:3]


def _adapter_correction_chatbot(
    donnees: dict[str, Any], requete: RequeteCorrectionChatbotIA, *, est_miss: bool
) -> None:
    message = requete.entree.message
    message_normalise = _normaliser(message)
    resultat = donnees["resultat"]
    resultat["phrase_originale"] = message
    corrections = []
    for correction in resultat.get("corrections", []):
        extrait = _normaliser(correction.get("erreur", ""))
        if extrait and extrait in message_normalise and len(corrections) < 3:
            corrections.append(dict(correction))
    if est_miss and requete.contexte.code_langue == "en" and len(corrections) < 3:
        if not any(_normaliser(c.get("erreur", "")) == "i" for c in corrections):
            erreur_i = _erreur_majuscule_i(message)
            if erreur_i is not None:
                erreur_detail = {
                    "type": "orthographe",
                    "erreur": erreur_i["extrait"],
                    "correction": erreur_i["correction"],
                    "explication": erreur_i["explication"],
                }
                corrections.append(erreur_detail)
    resultat["corrections"] = corrections[:3]


def _adapter_traduction(donnees: dict[str, Any], requete: RequeteTraductionChatbotIA, *, est_miss: bool) -> None:
    resultat = donnees["resultat"]
    resultat["id_message"] = str(requete.entree.id_message)
    resultat["cache_hit"] = False
    if est_miss:
        # Ne jamais présenter la traduction d'une autre phrase comme celle du message demandé.
        resultat["traduction"] = "Traduction non pré-enregistrée pour cette phrase en mode démonstration hors ligne."
        resultat["explication"] = (
            "En mode démonstration sans réseau, seules les traductions pré-enregistrées du scénario sont restituées."
        )


def _adapter_cloture(donnees: dict[str, Any], requete: RequeteClotureIA, *, est_miss: bool) -> None:
    resultat = donnees["resultat"]
    niveaux = NIVEAUX_IA[requete.contexte.referentiel]
    resultat["session"]["identifiant_session"] = requete.entree.identifiant_session
    resultat["session"]["nombre_tours"] = max(0, min(1000, int(resultat["session"].get("nombre_tours", 0))))
    resultat["profil"]["profil_id"] = requete.entree.profil.profil_id
    resultat["profil"]["code_langue"] = requete.entree.profil.code_langue
    if requete.entree.profil.niveau_effectif in niveaux:
        resultat["profil"]["niveau_effectif"] = requete.entree.profil.niveau_effectif
    elif resultat["profil"].get("niveau_effectif") not in niveaux:
        resultat["profil"]["niveau_effectif"] = niveaux[0]
    if est_miss:
        resultat["erreurs"] = []
        resultat["session"]["resume"] = (
            "Session clôturée en mode démonstration hors ligne (synthèse générique, aucune erreur inventée)."
        )


def _adapter_exercice(donnees: dict[str, Any], requete: RequeteExerciceIA, *, est_miss: bool) -> None:
    niveaux = NIVEAUX_IA[requete.contexte.referentiel]
    if requete.entree.niveau in niveaux:
        donnees["resultat"]["niveau"] = requete.entree.niveau
    elif donnees["resultat"].get("niveau") not in niveaux:
        donnees["resultat"]["niveau"] = niveaux[0]
    if est_miss:
        # Ne pas servir l'exercice d'un autre point grammatical pour une erreur non pré-enregistrée.
        erreur = requete.entree.erreur.strip()
        type_erreur = requete.entree.type_erreur
        donnees["resultat"]["enonce"] = (
            f"Exercice local de démonstration (sans IA) sur le point « {type_erreur} » : « {erreur} ». "
            "Écrivez trois phrases personnelles courtes qui emploient correctement ce point."
        )
        donnees["resultat"]["consigne"] = (
            "En mode démonstration hors ligne, cet exercice générique est construit localement autour de la "
            f"forme à travailler (« {erreur} ») ; il ne provient pas d'un descripteur officiel du référentiel."
        )
        donnees["resultat"]["descripteur_id"] = "demo-local-sans-descripteur-officiel"


def _adapter_recommandation(donnees: dict[str, Any], requete: RequeteRecommandationIA, *, est_miss: bool) -> None:
    resultat = donnees["resultat"]
    resultat["code_langue"] = requete.contexte.code_langue
    resultat["referentiel"] = requete.contexte.referentiel
    resultat["niveau_cible"] = requete.entree.niveau_vise

    par_domaine = {action.get("domaine"): action for action in resultat.get("recommandations", [])}
    domaines_ordonnes: list[str] = []
    for point in requete.entree.points_faibles:
        if point.domaine not in domaines_ordonnes and point.domaine in TYPE_EXERCICE_PAR_DOMAINE_IA:
            domaines_ordonnes.append(point.domaine)

    retenues: list[dict[str, Any]] = []
    for domaine in domaines_ordonnes[:5]:
        type_exercice = TYPE_EXERCICE_PAR_DOMAINE_IA[domaine]
        source = par_domaine.get(domaine)
        if source is None:
            action_texte, justification_texte = _ACTION_PAR_DOMAINE[domaine]
            nouvelle_action = {
                "domaine": domaine,
                "type_exercice": type_exercice,
                "action": action_texte,
                "justification": justification_texte,
            }
        else:
            nouvelle_action = dict(source)
            nouvelle_action["type_exercice"] = type_exercice
        nouvelle_action["priorite"] = len(retenues) + 1
        retenues.append(nouvelle_action)

    resultat["recommandations"] = retenues
    if not retenues:
        resultat["confiance"] = 0.0
    elif resultat.get("confiance") == 0.0:
        resultat["confiance"] = 0.8
    if est_miss:
        domaines_retenus = ", ".join(action["domaine"] for action in retenues)
        resultat["resume"] = (
            f"Recommandations de démonstration hors ligne ciblant : {domaines_retenus}."
            if retenues
            else "Recommandations non disponibles hors ligne pour ces points faibles."
        )


def _adapter_bilan(donnees: dict[str, Any], *, est_miss: bool) -> None:
    if est_miss:
        # Le contrat autorise explicitement une liste vide plutôt que d'inventer des erreurs non observées.
        donnees["resultat"]["erreurs"] = []
        return
    erreurs: list[dict[str, Any]] = []
    titres_vus: set[str] = set()
    for erreur in donnees["resultat"].get("erreurs", []):
        titre = erreur.get("titre", "").casefold()
        if not titre or titre in titres_vus or len(erreurs) >= 3:
            continue
        erreurs.append(erreur)
        titres_vus.add(titre)
    donnees["resultat"]["erreurs"] = erreurs


def _adapter_enveloppe(
    chemin: str, donnees: dict[str, Any], requete: BaseModel, *, est_miss: bool, modele: type[BaseModel]
) -> dict[str, Any]:
    """Adapter une copie de l'enveloppe aux identifiants et au contexte de la requête courante."""
    donnees = copy.deepcopy(donnees)
    donnees["request_id"] = str(requete.request_id)
    version_agent = _version_agent_resolue(chemin, requete)
    version_prompt = resoudre_version_prompt(chemin, version_agent)
    if version_agent is not None and "version_agent" in donnees:
        donnees["version_agent"] = version_agent
    if version_prompt is not None and "version_prompt" in donnees:
        donnees["version_prompt"] = version_prompt

    if chemin == CHEMIN_EVALUATION and isinstance(requete, RequeteDiagnosticIA):
        v2 = modele is ReponsePositionnementIA
        if v2:
            donnees["version_agent"] = VERSION_AGENT_POSITIONNEMENT
            donnees["version_prompt"] = VERSION_PROMPT_POSITIONNEMENT
        else:
            donnees["version_agent"] = VERSION_AGENT_DIAGNOSTIC
            donnees["version_prompt"] = VERSION_PROMPT_DIAGNOSTIC
        _adapter_diagnostic(donnees, requete, est_miss=est_miss, v2=v2)
    elif isinstance(requete, RequeteCorrectionIA) and chemin == CHEMIN_CORRECTION:
        _adapter_correction(donnees, requete, est_miss=est_miss)
    elif isinstance(requete, RequeteChatbotIA) and chemin == CHEMIN_CHATBOT:
        _adapter_chatbot(donnees, requete, est_miss=est_miss)
    elif isinstance(requete, RequeteCorrectionChatbotIA) and chemin == CHEMIN_CORRECTION_CHATBOT:
        _adapter_correction_chatbot(donnees, requete, est_miss=est_miss)
    elif isinstance(requete, RequeteTraductionChatbotIA) and chemin == CHEMIN_TRADUCTION_CHATBOT:
        _adapter_traduction(donnees, requete, est_miss=est_miss)
    elif isinstance(requete, RequeteClotureIA) and chemin == CHEMIN_CLOTURE_CHATBOT:
        _adapter_cloture(donnees, requete, est_miss=est_miss)
    elif isinstance(requete, RequeteExerciceIA) and chemin == CHEMIN_EXERCICE_CHATBOT:
        _adapter_exercice(donnees, requete, est_miss=est_miss)
    elif isinstance(requete, RequeteRecommandationIA) and chemin == CHEMIN_RECOMMANDATION:
        _adapter_recommandation(donnees, requete, est_miss=est_miss)
    elif isinstance(requete, RequeteBilanIA) and chemin == CHEMIN_BILAN:
        _adapter_bilan(donnees, est_miss=est_miss)
    return donnees


def _verifier_metier(chemin: str, enveloppe: BaseModel, requete: BaseModel) -> bool:
    """Exécuter les mêmes contrôles métier que l'orchestration backend avant de livrer une réponse rejouée."""
    if chemin == CHEMIN_EVALUATION:
        from app.services.analyse_diagnostic import (
            verifier_reponse_diagnostic,
            verifier_reponse_diagnostic_v2,
        )

        if isinstance(enveloppe, ReponsePositionnementIA) and isinstance(requete, RequetePositionnementIA):
            return verifier_reponse_diagnostic_v2(enveloppe, requete)
        if isinstance(enveloppe, ReponseDiagnosticIA) and isinstance(requete, RequeteDiagnosticIA):
            return verifier_reponse_diagnostic(enveloppe, requete)
        return False

    if chemin == CHEMIN_CORRECTION:
        from app.services.correction_exercice import verifier_feedback

        if isinstance(enveloppe, ReponseCorrectionIA) and isinstance(requete, RequeteCorrectionIA):
            return verifier_feedback(enveloppe.resultat, requete)
        return False

    if chemin == CHEMIN_RECOMMANDATION:
        from app.services.recommandation import verifier_recommandation

        if isinstance(enveloppe, ReponseRecommandationIA) and isinstance(requete, RequeteRecommandationIA):
            return verifier_recommandation(enveloppe.resultat, requete)
        return False

    if chemin == CHEMIN_CHATBOT:
        from app.services.chatbot import verifier_corrections

        if isinstance(enveloppe, ReponseChatbotIA) and isinstance(requete, RequeteChatbotIA):
            return verifier_corrections(enveloppe.resultat, requete.entree.message)
        return False

    if chemin == CHEMIN_CORRECTION_CHATBOT:
        from app.services.chatbot import verifier_corrections_separees

        if isinstance(enveloppe, ReponseCorrectionChatbotIA) and isinstance(requete, RequeteCorrectionChatbotIA):
            return verifier_corrections_separees(enveloppe.resultat, requete.entree.message)
        return False

    if chemin == CHEMIN_TRADUCTION_CHATBOT:
        if isinstance(enveloppe, ReponseTraductionChatbotIA) and isinstance(requete, RequeteTraductionChatbotIA):
            return enveloppe.resultat.id_message == requete.entree.id_message
        return False

    if chemin == CHEMIN_CLOTURE_CHATBOT:
        if isinstance(enveloppe, ReponseClotureIA) and isinstance(requete, RequeteClotureIA):
            return (
                enveloppe.resultat.session.identifiant_session == requete.entree.identifiant_session
                and enveloppe.resultat.profil.code_langue == requete.entree.profil.code_langue
            )
        return False

    if chemin == CHEMIN_EXERCICE_CHATBOT:
        if isinstance(enveloppe, ReponseExerciceIA) and isinstance(requete, RequeteExerciceIA):
            return enveloppe.resultat.niveau in NIVEAUX_IA[requete.contexte.referentiel]
        return False

    if chemin == CHEMIN_BILAN:
        return isinstance(enveloppe, ReponseBilanIA) and isinstance(requete, RequeteBilanIA)

    return False


def _choisir_gabarit(chemin: str, requete: BaseModel, modele: type[BaseModel]) -> dict[str, Any] | None:
    """Sélectionner le gabarit de repli pour une route et une version de prompt données (MISS uniquement)."""
    version_agent = _version_agent_resolue(chemin, requete)
    version_prompt = resoudre_version_prompt(chemin, version_agent)
    candidats = [
        entree
        for entree in _entrees_catalogue(str(CHEMIN_CATALOGUE))
        if entree["chemin"] == chemin
        and entree.get("version_prompt") == version_prompt
        and entree.get("version_agent") == version_agent
    ]
    if not candidats and version_prompt is not None:
        candidats = [
            entree
            for entree in _entrees_catalogue(str(CHEMIN_CATALOGUE))
            if entree["chemin"] == chemin and entree.get("version_prompt") == version_prompt
        ]
    if chemin == CHEMIN_EVALUATION:
        attend_v2 = modele is ReponsePositionnementIA
        candidats = [entree for entree in candidats if ("statut" in entree["reponse"].get("resultat", {})) == attend_v2]
    if not candidats:
        return None

    marques_defaut = [entree for entree in candidats if entree.get("gabarit_defaut")]
    pool = marques_defaut or candidats
    if isinstance(requete, RequeteCorrectionIA) and requete.contexte.lecon_atteinte is not None:
        phase_voulue = phase_parcours(requete.contexte.lecon_atteinte).value
        par_phase = [entree for entree in pool if entree["reponse"].get("resultat", {}).get("phase") == phase_voulue]
        if par_phase:
            return par_phase[0]
        par_phase_large = [
            entree for entree in candidats if entree["reponse"].get("resultat", {}).get("phase") == phase_voulue
        ]
        if par_phase_large:
            return par_phase_large[0]
    return pool[0]


def servir_reponse_demo(chemin: str, requete: BaseModel, modele: type[TModele]) -> TModele:
    """Servir une réponse pré-enregistrée (HIT) ou adaptée localement (MISS) sans aucun accès réseau.

    Lève ``ErreurServiceIA("reponse_invalide")`` uniquement si aucune réponse conforme au contrat et aux
    vérificateurs métier ne peut être produite localement (ex. langue/niveau hors contrat).
    """
    # Import différé : ``app.services.ia`` importe ce module dans ``_poster``.
    from app.services.ia import ErreurServiceIA

    cle = cle_requete(chemin, requete)
    chemin_catalogue = str(CHEMIN_CATALOGUE)

    try:
        entree_hit = _index_par_cle(chemin_catalogue).get(cle)
    except (OSError, ValueError, KeyError, json.JSONDecodeError):
        logger.error("Catalogue de démo IA illisible (chemin=%s)", chemin)
        raise ErreurServiceIA("reponse_invalide") from None

    if entree_hit is not None:
        try:
            donnees_hit = _adapter_enveloppe(chemin, entree_hit["reponse"], requete, est_miss=False, modele=modele)
            enveloppe = modele.model_validate(donnees_hit)
            if _verifier_metier(chemin, enveloppe, requete):
                logger.info("Réponse IA servie par le cache démo (HIT, chemin=%s, cle=%s)", chemin, cle[:12])
                return enveloppe
        except (ValidationError, KeyError, TypeError, ValueError):
            logger.warning(
                "Entrée du catalogue démo refusée par les gardes métier (chemin=%s, cle=%s)", chemin, cle[:12]
            )

    gabarit = _choisir_gabarit(chemin, requete, modele)
    if gabarit is not None:
        try:
            donnees_miss = _adapter_enveloppe(chemin, gabarit["reponse"], requete, est_miss=True, modele=modele)
            enveloppe = modele.model_validate(donnees_miss)
            if _verifier_metier(chemin, enveloppe, requete):
                logger.info("Réponse IA de repli servie par le cache démo (MISS, chemin=%s, cle=%s)", chemin, cle[:12])
                return enveloppe
        except (ValidationError, KeyError, TypeError, ValueError):
            logger.warning("Repli local du cache démo invalide (chemin=%s, cle=%s)", chemin, cle[:12])

    raise ErreurServiceIA("reponse_invalide")
