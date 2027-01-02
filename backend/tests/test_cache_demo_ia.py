"""Tests du mode démo backend ``DEMO_MODE`` et du rejeu local des réponses IA (US161-BE), sans base ni réseau.

Ces tests n'utilisent ni PostgreSQL ni le service IA : ils s'exécutent avec ``pytest --noconftest`` en local comme
avec ``make check`` (la fixture ``mode_demo`` isole les variables d'environnement et vide ``get_settings``).
"""

from __future__ import annotations

import copy
import json
import re
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any
from uuid import uuid4

import httpx
import pytest
from pydantic import BaseModel, ValidationError

from app.core.config import Settings, get_settings
from app.schemas.ia import (
    TYPE_EXERCICE_PAR_DOMAINE_IA,
    VERSION_AGENT_DIAGNOSTIC,
    VERSION_AGENT_POSITIONNEMENT,
    VERSION_PROMPT_DIAGNOSTIC,
    VERSION_PROMPT_POSITIONNEMENT,
    ContexteApprenantIA,
    EntreeChatbotIA,
    EntreeCorrectionIA,
    EntreeTraductionChatbotIA,
    MessageHistoriqueChatbotIA,
    PointFaibleIA,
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
from app.seed_parcours import EXERCICES_DEMO_PAR_LECON
from app.services import cache_demo_ia as cache
from app.services import ia as service_ia
from app.services.ia import ErreurServiceIA
from app.services.phase_parcours import phase_parcours
from scripts import verifier_contrat_ia as contrat

CONTRATS_IA = Path(__file__).resolve().parents[2] / "contrats" / "ia"

CHEMINS_ATTENDUS = {
    "/diagnostic/evaluer",
    "/correction/reponse-libre",
    "/bilan/session",
    "/chatbot/message",
    "/chatbot/correction",
    "/chatbot/traduction",
    "/chatbot/session/close",
    "/chatbot/exercice",
    "/recommandation/actions",
}

PROMPTS_ATTENDUS: dict[str, dict[str, str]] = {
    cache.CHEMIN_EVALUATION: {
        "1.0.0": "diagnostic/evaluation@1.1.0",
        "1.2.0": "diagnostic/evaluation@1.2.0",
    },
    cache.CHEMIN_CORRECTION: {"1.0.0": "correction/reponse-libre@1.0.0"},
    cache.CHEMIN_CHATBOT: {
        "1.2.0": "chatbot/conversation@1.2.0",
        "2.0.0": "chatbot/conversation@1.3.0",
    },
    cache.CHEMIN_CORRECTION_CHATBOT: {"1.0.0": "chatbot/correction@1.0.0"},
    cache.CHEMIN_TRADUCTION_CHATBOT: {"1.0.0": "chatbot/traduction@1.0.0"},
    cache.CHEMIN_CLOTURE_CHATBOT: {"1.0.0": "chatbot/memoire@1.0.0"},
    cache.CHEMIN_EXERCICE_CHATBOT: {"1.0.0": "chatbot/exercice@1.0.0"},
    cache.CHEMIN_RECOMMANDATION: {"1.0.0": "recommandation/actions@1.0.0"},
    cache.CHEMIN_BILAN: {"1.0.0": "bilan/session@1.0.0"},
}

VERSIONS_PAR_DEFAUT_ATTENDUES = {
    cache.CHEMIN_EVALUATION: "1.0.0",
    cache.CHEMIN_CORRECTION: "1.0.0",
    cache.CHEMIN_CHATBOT: "2.0.0",
    cache.CHEMIN_CORRECTION_CHATBOT: "1.0.0",
    cache.CHEMIN_TRADUCTION_CHATBOT: "1.0.0",
    cache.CHEMIN_CLOTURE_CHATBOT: "1.0.0",
    cache.CHEMIN_EXERCICE_CHATBOT: "1.0.0",
    cache.CHEMIN_RECOMMANDATION: "1.0.0",
    cache.CHEMIN_BILAN: "1.0.0",
}


def _lire_catalogue() -> dict[str, Any]:
    return json.loads(cache.CHEMIN_CATALOGUE.read_text(encoding="utf-8"))


def _classes_entree(chemin: str, entree: dict[str, Any]) -> tuple[type[BaseModel], type[BaseModel], Callable[..., Any]]:
    if chemin == cache.CHEMIN_EVALUATION:
        if entree["version_agent"] == VERSION_AGENT_POSITIONNEMENT or "statut" in entree["reponse"]["resultat"]:
            return RequetePositionnementIA, ReponsePositionnementIA, service_ia.evaluer_positionnement
        return RequeteDiagnosticIA, ReponseDiagnosticIA, service_ia.evaluer_diagnostic
    table: dict[str, tuple[type[BaseModel], type[BaseModel], Callable[..., Any]]] = {
        cache.CHEMIN_CORRECTION: (RequeteCorrectionIA, ReponseCorrectionIA, service_ia.corriger_reponse_libre),
        cache.CHEMIN_CHATBOT: (RequeteChatbotIA, ReponseChatbotIA, service_ia.envoyer_message_chatbot),
        cache.CHEMIN_CORRECTION_CHATBOT: (
            RequeteCorrectionChatbotIA,
            ReponseCorrectionChatbotIA,
            service_ia.corriger_message_chatbot,
        ),
        cache.CHEMIN_TRADUCTION_CHATBOT: (
            RequeteTraductionChatbotIA,
            ReponseTraductionChatbotIA,
            service_ia.traduire_message_chatbot,
        ),
        cache.CHEMIN_CLOTURE_CHATBOT: (RequeteClotureIA, ReponseClotureIA, service_ia.clore_session_chatbot),
        cache.CHEMIN_EXERCICE_CHATBOT: (RequeteExerciceIA, ReponseExerciceIA, service_ia.generer_exercice_chatbot),
        cache.CHEMIN_RECOMMANDATION: (
            RequeteRecommandationIA,
            ReponseRecommandationIA,
            service_ia.recommander_actions,
        ),
        cache.CHEMIN_BILAN: (RequeteBilanIA, ReponseBilanIA, service_ia.analyser_bilan_session),
    }
    return table[chemin]


# (nom, chemin, fonction publique, classe requête, classe réponse, requête JSON pré-enregistrée, prédicat d'entrée)
TypeSpecCas = tuple[str, str, Callable[..., Any], type[BaseModel], type[BaseModel], Callable[[dict[str, Any]], bool]]
TypeCas = tuple[str, str, Callable[..., Any], type[BaseModel], type[BaseModel], dict[str, Any]]


def _construire_cas_10() -> list[TypeCas]:
    entrees = _lire_catalogue()["entrees"]
    specs: list[TypeSpecCas] = [
        (
            "evaluer_diagnostic",
            cache.CHEMIN_EVALUATION,
            service_ia.evaluer_diagnostic,
            RequeteDiagnosticIA,
            ReponseDiagnosticIA,
            lambda e: "statut" not in e["reponse"]["resultat"],
        ),
        (
            "evaluer_positionnement",
            cache.CHEMIN_EVALUATION,
            service_ia.evaluer_positionnement,
            RequetePositionnementIA,
            ReponsePositionnementIA,
            lambda e: "statut" in e["reponse"]["resultat"],
        ),
        (
            "corriger_reponse_libre",
            cache.CHEMIN_CORRECTION,
            service_ia.corriger_reponse_libre,
            RequeteCorrectionIA,
            ReponseCorrectionIA,
            lambda e: e["requete"]["contexte"].get("lecon_atteinte") == 12,
        ),
        (
            "analyser_bilan_session",
            cache.CHEMIN_BILAN,
            service_ia.analyser_bilan_session,
            RequeteBilanIA,
            ReponseBilanIA,
            lambda e: True,
        ),
        (
            "envoyer_message_chatbot",
            cache.CHEMIN_CHATBOT,
            service_ia.envoyer_message_chatbot,
            RequeteChatbotIA,
            ReponseChatbotIA,
            lambda e: e["version_agent"] == "2.0.0",
        ),
        (
            "corriger_message_chatbot",
            cache.CHEMIN_CORRECTION_CHATBOT,
            service_ia.corriger_message_chatbot,
            RequeteCorrectionChatbotIA,
            ReponseCorrectionChatbotIA,
            lambda e: True,
        ),
        (
            "traduire_message_chatbot",
            cache.CHEMIN_TRADUCTION_CHATBOT,
            service_ia.traduire_message_chatbot,
            RequeteTraductionChatbotIA,
            ReponseTraductionChatbotIA,
            lambda e: True,
        ),
        (
            "clore_session_chatbot",
            cache.CHEMIN_CLOTURE_CHATBOT,
            service_ia.clore_session_chatbot,
            RequeteClotureIA,
            ReponseClotureIA,
            lambda e: True,
        ),
        (
            "generer_exercice_chatbot",
            cache.CHEMIN_EXERCICE_CHATBOT,
            service_ia.generer_exercice_chatbot,
            RequeteExerciceIA,
            ReponseExerciceIA,
            lambda e: True,
        ),
        (
            "recommander_actions",
            cache.CHEMIN_RECOMMANDATION,
            service_ia.recommander_actions,
            RequeteRecommandationIA,
            ReponseRecommandationIA,
            lambda e: e["requete"]["contexte"].get("lecon_atteinte") == 12,
        ),
    ]
    cas = []
    for nom, chemin, fonction, cls_req, cls_rep, filtre in specs:
        entree = next(e for e in entrees if e["chemin"] == chemin and filtre(e))
        cas.append((nom, chemin, fonction, cls_req, cls_rep, entree["requete"]))
    return cas


CAS_10 = _construire_cas_10()


@pytest.fixture
def mode_demo(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """Activer ``DEMO_MODE`` de façon isolée (URL IA volontairement absente par défaut dans ces tests)."""
    monkeypatch.setenv("DEMO_MODE", "true")
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("IA_SERVICE_URL", "")
    monkeypatch.setenv("IA_SERVICE_TOKEN", "")
    get_settings.cache_clear()
    cache.reinitialiser_cache()
    try:
        yield
    finally:
        get_settings.cache_clear()
        cache.reinitialiser_cache()


@pytest.fixture
def aucun_reseau(monkeypatch: pytest.MonkeyPatch) -> None:
    """Échouer immédiatement si un client HTTP ou un appel HTTP direct est tenté."""

    def interdit(*args: Any, **kwargs: Any) -> Any:
        raise AssertionError("Accès réseau interdit en DEMO_MODE")

    monkeypatch.setattr(httpx, "Client", interdit)
    monkeypatch.setattr(httpx, "AsyncClient", interdit)
    monkeypatch.setattr(httpx, "post", interdit)


def _transport_piege() -> httpx.MockTransport:
    def handler(_: httpx.Request) -> httpx.Response:
        raise AssertionError("Transport HTTP appelé alors que DEMO_MODE=true")

    return httpx.MockTransport(handler)


def _intercepter_infos(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    messages: list[str] = []

    def enregistrer(message: str, *args: Any) -> None:
        messages.append(message % args if args else message)

    monkeypatch.setattr(cache.logger, "info", enregistrer)
    return messages


def _perturber_volatils(donnees: dict[str, Any]) -> dict[str, Any]:
    d = copy.deepcopy(donnees)
    d["request_id"] = str(uuid4())
    entree = d["entree"]
    if "identifiant_session" in entree:
        entree["identifiant_session"] = "session-" + uuid4().hex[:12]
    if "id_message" in entree:
        entree["id_message"] = str(uuid4())
    if isinstance(entree.get("profil"), dict):
        entree["profil"]["profil_id"] = "profil-" + uuid4().hex[:12]
    for champ in ("reponses", "points_faibles"):
        for idx, item in enumerate(entree.get(champ, [])):
            if "id_question" in item:
                item["id_question"] = f"sql-{idx + 9000}-{uuid4().hex[:4]}"
    return d


def _rendre_miss(chemin: str, donnees: dict[str, Any]) -> dict[str, Any]:
    """Modifier le contenu pédagogique pour obtenir une clé absente du catalogue (garantie MISS)."""
    d = copy.deepcopy(donnees)
    d["request_id"] = str(uuid4())
    jeton = uuid4().hex[:10]
    entree = d["entree"]
    ctx = d["contexte"]
    if chemin == cache.CHEMIN_EVALUATION:
        entree["reponses"][0]["contenu"] = f"{entree['reponses'][0]['contenu']} Extra detail {jeton}."
    elif chemin == cache.CHEMIN_CORRECTION:
        entree["reponse"] = f"i go yesterday at market and i buy bread with my friend {jeton}"
    elif chemin in (cache.CHEMIN_CHATBOT, cache.CHEMIN_CORRECTION_CHATBOT):
        entree["message"] = f"i have a totally new question {jeton} about grammar"
        entree["historique"] = [
            {"role": "apprenant", "contenu": "Hello"},
            {"role": "assistant", "contenu": "Hi!"},
        ]
    elif chemin == cache.CHEMIN_TRADUCTION_CHATBOT:
        entree["message"] = f"This sentence was never recorded {jeton}"
        entree["id_message"] = str(uuid4())
    elif chemin == cache.CHEMIN_CLOTURE_CHATBOT:
        actuel = entree["profil"]["niveau_effectif"]
        entree["profil"]["niveau_effectif"] = "C1" if actuel != "C1" else "C2"
        ctx["niveau_preliminaire"] = entree["profil"]["niveau_effectif"]
    elif chemin == cache.CHEMIN_EXERCICE_CHATBOT:
        entree["erreur"] = f"point grammatical inédit {jeton}"[:120]
    elif chemin == cache.CHEMIN_RECOMMANDATION:
        entree["niveau_vise"] = "C1" if entree["niveau_vise"] != "C1" else "B2"
        entree["points_faibles"][0]["justification"] = f"Justification unique {jeton}"
    elif chemin == cache.CHEMIN_BILAN:
        entree["historique"][0]["contenu"] = f"I tried a completely new sentence {jeton}"
    else:  # pragma: no cover - garde de construction des tests
        raise AssertionError(f"Route inconnue : {chemin}")
    return d


# ---------------------------------------------------------------------------
# Clé de cache
# ---------------------------------------------------------------------------


def test_cle_requete_est_sha256_hexadecimal_stable() -> None:
    requete = contrat.requete(12)
    cle = cache.cle_requete(cache.CHEMIN_CORRECTION, requete)
    assert re.fullmatch(r"[0-9a-f]{64}", cle)
    assert cle == cache.cle_requete(cache.CHEMIN_CORRECTION, requete)
    assert cle != cache.cle_requete(cache.CHEMIN_CHATBOT, requete)


def test_cle_ignore_les_identifiants_techniques_volatils() -> None:
    entrees = _lire_catalogue()["entrees"]
    for chemin in sorted(CHEMINS_ATTENDUS):
        source = next(e for e in entrees if e["chemin"] == chemin)
        cls_req, _, _ = _classes_entree(chemin, source)
        originale = cls_req.model_validate(source["requete"])
        perturbee = cls_req.model_validate(_perturber_volatils(source["requete"]))
        assert cache.cle_requete(chemin, originale) == cache.cle_requete(chemin, perturbee), chemin


@pytest.mark.parametrize(
    "modification",
    [
        "reponse",
        "message",
        "historique",
        "niveau_confirme",
        "lecon_atteinte",
        "code_langue",
        "niveau_preliminaire",
    ],
)
def test_cle_change_si_le_contenu_pedagogique_change(modification: str) -> None:
    base = contrat.requete(12)
    d = base.model_dump(mode="json")
    if modification == "reponse":
        d["entree"]["reponse"] = "Today I stay at home and read a book."
    elif modification == "message":
        req_chat = RequeteChatbotIA(
            request_id=uuid4(),
            contexte=ContexteApprenantIA(code_langue="en", referentiel="CECRL", niveau_preliminaire="B1"),
            entree=EntreeChatbotIA(message="Hello there, how are you today?"),
        )
        d2 = req_chat.model_dump(mode="json")
        d2["entree"]["message"] = "Hello there, where do you live?"
        assert cache.cle_requete(cache.CHEMIN_CHATBOT, req_chat) != cache.cle_requete(
            cache.CHEMIN_CHATBOT, RequeteChatbotIA.model_validate(d2)
        )
        return
    elif modification == "historique":
        req_chat = RequeteChatbotIA(
            request_id=uuid4(),
            contexte=ContexteApprenantIA(code_langue="en", referentiel="CECRL", niveau_preliminaire="B1"),
            entree=EntreeChatbotIA(
                message="Yes, I did.", historique=[MessageHistoriqueChatbotIA(role="assistant", contenu="Hi")]
            ),
        )
        d2 = req_chat.model_dump(mode="json")
        d2["entree"]["historique"] = [
            {"role": "assistant", "contenu": "Hi"},
            {"role": "apprenant", "contenu": "I went out."},
        ]
        assert cache.cle_requete(cache.CHEMIN_CHATBOT, req_chat) != cache.cle_requete(
            cache.CHEMIN_CHATBOT, RequeteChatbotIA.model_validate(d2)
        )
        return
    elif modification == "niveau_confirme":
        d["contexte"]["niveau_confirme"] = True
    elif modification == "lecon_atteinte":
        d["contexte"]["lecon_atteinte"] = 13
    elif modification == "code_langue":
        d["contexte"]["code_langue"] = "fr"
    elif modification == "niveau_preliminaire":
        d["contexte"]["niveau_preliminaire"] = "A2"
    assert cache.cle_requete(cache.CHEMIN_CORRECTION, base) != cache.cle_requete(
        cache.CHEMIN_CORRECTION, RequeteCorrectionIA.model_validate(d)
    )


def test_cle_depend_de_la_version_de_prompt_et_aligne_les_defauts() -> None:
    ctx = ContexteApprenantIA(code_langue="en", referentiel="CECRL", niveau_preliminaire="B2", niveau_confirme=True)
    chat_defaut = RequeteChatbotIA(
        request_id=uuid4(), contexte=ctx, entree=EntreeChatbotIA(message="Hello, I am fine.")
    )
    chat_explicite = RequeteChatbotIA(
        request_id=uuid4(), version_agent="2.0.0", contexte=ctx, entree=EntreeChatbotIA(message="Hello, I am fine.")
    )
    chat_ancien = RequeteChatbotIA(
        request_id=uuid4(), version_agent="1.2.0", contexte=ctx, entree=EntreeChatbotIA(message="Hello, I am fine.")
    )
    assert cache.cle_requete(cache.CHEMIN_CHATBOT, chat_defaut) == cache.cle_requete(
        cache.CHEMIN_CHATBOT, chat_explicite
    )
    assert cache.cle_requete(cache.CHEMIN_CHATBOT, chat_defaut) != cache.cle_requete(cache.CHEMIN_CHATBOT, chat_ancien)

    diag = contrat.requete_diagnostic_reference()
    pos = contrat.requete_positionnement_reference()
    assert cache.resoudre_version_prompt(cache.CHEMIN_EVALUATION, None) == VERSION_PROMPT_DIAGNOSTIC
    assert cache.cle_requete(cache.CHEMIN_EVALUATION, diag) != cache.cle_requete(cache.CHEMIN_EVALUATION, pos)
    pos_sans_version = pos.model_copy(update={"version_agent": None})
    assert cache.cle_requete(cache.CHEMIN_EVALUATION, pos_sans_version) == cache.cle_requete(
        cache.CHEMIN_EVALUATION, pos
    )


def test_table_des_prompts_et_constantes_chemin_conformes() -> None:
    for nom in (
        "CHEMIN_EVALUATION",
        "CHEMIN_CORRECTION",
        "CHEMIN_BILAN",
        "CHEMIN_CHATBOT",
        "CHEMIN_CORRECTION_CHATBOT",
        "CHEMIN_TRADUCTION_CHATBOT",
        "CHEMIN_CLOTURE_CHATBOT",
        "CHEMIN_EXERCICE_CHATBOT",
        "CHEMIN_RECOMMANDATION",
    ):
        assert getattr(cache, nom) == getattr(service_ia, nom)
    assert cache._PROMPT_PAR_VERSION == PROMPTS_ATTENDUS
    assert cache._VERSION_EFFECTIVE_PAR_DEFAUT == VERSIONS_PAR_DEFAUT_ATTENDUES
    assert cache.resoudre_version_prompt(cache.CHEMIN_CHATBOT, "9.9.9") is None


# ---------------------------------------------------------------------------
# Catalogue versionné
# ---------------------------------------------------------------------------


def test_catalogue_structure_cles_uniques_et_statut_relecture() -> None:
    brut = cache.CHEMIN_CATALOGUE.read_text(encoding="utf-8")
    data = json.loads(brut)
    assert data["schema_version"] == 1
    assert data["statut_relecture_global"] == "RELUE_LOCALEMENT_US161_IA"
    assert len(data["entrees"]) == 30
    assert {e["chemin"] for e in data["entrees"]} == CHEMINS_ATTENDUS
    for mauvais in ("\ufffd", "Ǹ", "Ǧ"):
        assert mauvais not in brut

    cles: set[str] = set()
    prompts_par_route: dict[str, set[str]] = {c: set() for c in CHEMINS_ATTENDUS}
    for entree in data["entrees"]:
        chemin = entree["chemin"]
        cls_req, _, _ = _classes_entree(chemin, entree)
        requete = cls_req.model_validate(entree["requete"])
        assert re.fullmatch(r"[0-9a-f]{64}", entree["cle"])
        assert entree["cle"] == cache.cle_requete(chemin, requete)
        assert entree["cle"] not in cles
        cles.add(entree["cle"])
        assert entree["statut_relecture"] == "RELUE_LOCALEMENT_US161_IA"
        assert entree["version_prompt"] == cache.resoudre_version_prompt(chemin, entree["version_agent"])
        prompts_par_route[chemin].add(entree["version_prompt"])

    assert prompts_par_route[cache.CHEMIN_EVALUATION] == {
        VERSION_PROMPT_DIAGNOSTIC,
        VERSION_PROMPT_POSITIONNEMENT,
    }
    assert prompts_par_route[cache.CHEMIN_CHATBOT] == {
        "chatbot/conversation@1.2.0",
        "chatbot/conversation@1.3.0",
    }


def test_chaque_entree_du_catalogue_respecte_pydantic_et_les_regles_metier() -> None:
    for entree in _lire_catalogue()["entrees"]:
        chemin = entree["chemin"]
        cls_req, cls_rep, _ = _classes_entree(chemin, entree)
        requete = cls_req.model_validate(entree["requete"])
        enveloppe = cls_rep.model_validate(entree["reponse"])
        assert enveloppe.request_id == requete.request_id
        assert cache._verifier_metier(chemin, enveloppe, requete) is True, entree["scenario"]
        assert set(entree["reponse"]["meta"]) == {
            "duree_ms",
            "fournisseur",
            "modele",
            "version_corpus",
            "empreinte_prompt",
        }


# ---------------------------------------------------------------------------
# HIT et MISS sur les 10 fonctions publiques, sans aucun réseau
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("cas", CAS_10, ids=[c[0] for c in CAS_10])
def test_hit_sur_les_10_fonctions_sans_reseau(
    cas: tuple[str, str, Callable[..., Any], type[BaseModel], type[BaseModel], dict[str, Any]],
    mode_demo: None,
    aucun_reseau: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    nom, chemin, fonction, cls_req, cls_rep, requete_json = cas
    d = _perturber_volatils(requete_json)
    requete = cls_req.model_validate(d)
    assert cache.cle_requete(chemin, requete) in cache._index_par_cle(str(cache.CHEMIN_CATALOGUE)), nom

    messages_info = _intercepter_infos(monkeypatch)
    enveloppe = fonction(requete, transport=_transport_piege())

    assert isinstance(enveloppe, cls_rep)
    assert enveloppe.request_id == requete.request_id
    assert cache._verifier_metier(chemin, enveloppe, requete) is True
    assert any("(HIT," in message for message in messages_info)
    if isinstance(requete, RequeteTraductionChatbotIA):
        assert enveloppe.resultat.id_message == requete.entree.id_message
    if isinstance(requete, RequeteClotureIA):
        assert enveloppe.resultat.session.identifiant_session == requete.entree.identifiant_session
        assert enveloppe.resultat.profil.profil_id == requete.entree.profil.profil_id


@pytest.mark.parametrize("cas", CAS_10, ids=[c[0] for c in CAS_10])
def test_miss_sur_les_10_fonctions_sans_reseau(
    cas: tuple[str, str, Callable[..., Any], type[BaseModel], type[BaseModel], dict[str, Any]],
    mode_demo: None,
    aucun_reseau: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    nom, chemin, fonction, cls_req, cls_rep, requete_json = cas
    d = _rendre_miss(chemin, requete_json)
    requete = cls_req.model_validate(d)
    assert cache.cle_requete(chemin, requete) not in cache._index_par_cle(str(cache.CHEMIN_CATALOGUE)), nom

    messages_info = _intercepter_infos(monkeypatch)
    enveloppe = fonction(requete, transport=_transport_piege())

    assert isinstance(enveloppe, cls_rep)
    assert enveloppe.request_id == requete.request_id
    assert cache._verifier_metier(chemin, enveloppe, requete) is True
    assert any("(MISS," in message for message in messages_info)


def test_hit_rejoue_le_meme_contenu_metier_hors_ids(mode_demo: None, aucun_reseau: None) -> None:
    r1 = contrat.requete(50)
    r2 = r1.model_copy(update={"request_id": uuid4()})
    premiere = service_ia.corriger_reponse_libre(r1)
    seconde = service_ia.corriger_reponse_libre(r2, transport=_transport_piege())
    assert premiere.resultat.model_dump(mode="json") == seconde.resultat.model_dump(mode="json")
    assert premiere.resultat.phase == phase_parcours(50).value
    assert premiere.version_agent == seconde.version_agent == "1.0.0"
    assert premiere.version_prompt == seconde.version_prompt == "correction/reponse-libre@1.0.0"


def test_request_id_de_l_enveloppe_est_toujours_celui_de_la_requete(mode_demo: None, aucun_reseau: None) -> None:
    r1 = contrat.requete(50)
    r2 = r1.model_copy(update={"request_id": uuid4()})
    e1 = service_ia.corriger_reponse_libre(r1)
    e2 = service_ia.corriger_reponse_libre(r2)
    assert e1.request_id == r1.request_id
    assert e2.request_id == r2.request_id
    assert e1.request_id != e2.request_id


def test_script_verifier_contrat_ia_fonctionne_sans_reseau_en_mode_demo(mode_demo: None, aucun_reseau: None) -> None:
    assert contrat.verifier_diagnostic() is None
    assert contrat.verifier_positionnement() is None
    assert contrat.verifier_recommandation_reference() is None
    for lecon in contrat.LECONS:
        assert cache.cle_requete(cache.CHEMIN_CORRECTION, contrat.requete(lecon)) in cache._index_par_cle(
            str(cache.CHEMIN_CATALOGUE)
        )
        assert contrat.verifier_lecon(lecon) is None


@pytest.mark.parametrize(("lecon", "phase"), [(12, "PASSIVE"), (50, "ACTIVE")])
def test_requete_reelle_du_backend_us155_donne_un_hit_sur_les_lecons_semees(
    lecon: int, phase: str, mode_demo: None, aucun_reseau: None
) -> None:
    """Simuler ``correction_exercice._preparer`` pour les comptes US155 sur leur rédaction semée."""
    contenu = next(ex.contenu for ex in EXERCICES_DEMO_PAR_LECON[lecon] if ex.contenu["format"] == "redaction")
    candidats = [
        e
        for e in _lire_catalogue()["entrees"]
        if e["chemin"] == cache.CHEMIN_CORRECTION and e["requete"]["contexte"].get("lecon_atteinte") == lecon
    ]
    entree_hit = next(
        e
        for e in candidats
        if e["requete"]["entree"]["consigne"] == contenu["consigne"]
        and e["requete"]["entree"]["enonce"] == contenu["enonce"]
        and e["requete"]["entree"]["mots_minimum"] == contenu.get("mots_minimum", 30)
    )
    requete = RequeteCorrectionIA(
        request_id=uuid4(),
        contexte=ContexteApprenantIA(
            code_langue="en", referentiel="CECRL", niveau_preliminaire="B2", lecon_atteinte=lecon
        ),
        entree=EntreeCorrectionIA(
            consigne=contenu["consigne"],
            enonce=contenu["enonce"],
            mots_minimum=contenu.get("mots_minimum", 30),
            reponse=entree_hit["requete"]["entree"]["reponse"],
        ),
    )
    assert cache.cle_requete(cache.CHEMIN_CORRECTION, requete) in cache._index_par_cle(str(cache.CHEMIN_CATALOGUE))
    resultat = service_ia.corriger_reponse_libre(requete, transport=_transport_piege()).resultat
    assert resultat.phase == phase
    assert resultat.lecon_atteinte == lecon
    if phase == "PASSIVE":
        assert resultat.reformulation is None
        assert 1 <= len(resultat.erreurs) <= 3
    else:
        assert resultat.erreurs
        assert resultat.reformulation is not None


def test_requete_reelle_chatbot_us155_sans_version_agent_donne_un_hit(mode_demo: None, aucun_reseau: None) -> None:
    entree_chat = _source_par_version(cache.CHEMIN_CHATBOT, "2.0.0")
    msg = entree_chat["requete"]["entree"]["message"]
    requete = RequeteChatbotIA(
        request_id=uuid4(),
        contexte=ContexteApprenantIA(
            code_langue="en", referentiel="CECRL", niveau_preliminaire="B2", niveau_confirme=True
        ),
        entree=EntreeChatbotIA(message=msg, historique=[], identifiant_session="session-live-" + uuid4().hex[:6]),
    )
    assert cache.cle_requete(cache.CHEMIN_CHATBOT, requete) in cache._index_par_cle(str(cache.CHEMIN_CATALOGUE))
    enveloppe = service_ia.envoyer_message_chatbot(requete, transport=_transport_piege())
    assert enveloppe.version_agent == "2.0.0"
    assert enveloppe.version_prompt == "chatbot/conversation@1.3.0"


@pytest.mark.skipif(not CONTRATS_IA.is_dir(), reason="Dossier contrats/ia non présent (non monté hors dev)")
@pytest.mark.parametrize(
    ("dossier", "nom_requete", "nom_reponse"),
    [
        ("diagnostic-evaluer", "requete.json", "reponse.json"),
        ("diagnostic-evaluer-v2", "requete.json", "reponse.json"),
        ("correction-reponse-libre", "requete-passive.json", "reponse-passive.json"),
        ("correction-reponse-libre", "requete-active.json", "reponse-active.json"),
        ("recommandation-parcours", "requete.json", "reponse.json"),
    ],
)
def test_exemples_partages_sont_des_hit_et_restituent_leur_resultat(
    dossier: str, nom_requete: str, nom_reponse: str, mode_demo: None, aucun_reseau: None
) -> None:
    dossier_path = CONTRATS_IA / dossier
    q = json.loads((dossier_path / nom_requete).read_text(encoding="utf-8"))
    r = json.loads((dossier_path / nom_reponse).read_text(encoding="utf-8"))
    chemin = {
        "diagnostic-evaluer": cache.CHEMIN_EVALUATION,
        "diagnostic-evaluer-v2": cache.CHEMIN_EVALUATION,
        "correction-reponse-libre": cache.CHEMIN_CORRECTION,
        "recommandation-parcours": cache.CHEMIN_RECOMMANDATION,
    }[dossier]
    cls_req, cls_rep, fonction = _classes_entree(chemin, {"version_agent": r["version_agent"], "reponse": r})
    requete = cls_req.model_validate(q)
    enveloppe = fonction(requete, transport=_transport_piege())
    assert isinstance(enveloppe, cls_rep)
    assert enveloppe.resultat.model_dump(mode="json") == r["resultat"]
    assert enveloppe.version_agent == r["version_agent"]
    assert enveloppe.version_prompt == r["version_prompt"]


# ---------------------------------------------------------------------------
# Repli local (MISS) honnête et adapté à la requête
# ---------------------------------------------------------------------------


def _requete_correction(lecon: int, texte: str, mots_minimum: int = 10) -> RequeteCorrectionIA:
    return RequeteCorrectionIA(
        request_id=uuid4(),
        contexte=ContexteApprenantIA(
            code_langue="en", referentiel="CECRL", niveau_preliminaire="B1", lecon_atteinte=lecon
        ),
        entree=EntreeCorrectionIA(
            consigne="Write a short message to a friend.",
            enonce="Tell your friend about your week.",
            mots_minimum=mots_minimum,
            reponse=texte,
        ),
    )


def test_miss_correction_passive_sans_reformulation_et_points_forts_du_gabarit_absents(
    mode_demo: None, aucun_reseau: None
) -> None:
    texte = "i living in Antananarivo and i go to school every morning with my friends " + uuid4().hex[:6]
    requete = _requete_correction(12, texte, mots_minimum=10)
    assert cache.cle_requete(cache.CHEMIN_CORRECTION, requete) not in cache._index_par_cle(str(cache.CHEMIN_CATALOGUE))

    resultat = service_ia.corriger_reponse_libre(requete).resultat
    assert resultat.phase == "PASSIVE"
    assert resultat.reformulation is None
    assert len(resultat.erreurs) <= 3
    assert all(e.extrait.casefold() in texte.casefold() for e in resultat.erreurs)
    erreurs_i = [e for e in resultat.erreurs if e.extrait == "i"]
    assert len(erreurs_i) == 1 and erreurs_i[0].correction == "I"
    # Les points forts du gabarit décrivant un autre texte ne sont jamais recopiés.
    assert resultat.points_forts == ["Le nombre minimum de mots demandé est atteint."]
    assert resultat.score is not None


def test_miss_correction_passive_points_forts_vides_si_mots_insuffisants(mode_demo: None, aucun_reseau: None) -> None:
    requete = _requete_correction(12, "i go " + uuid4().hex[:6], mots_minimum=30)
    resultat = service_ia.corriger_reponse_libre(requete).resultat
    assert resultat.points_forts == []
    assert resultat.reformulation is None


def test_miss_correction_active_reformulation_bornee_ne_casse_pas_living(mode_demo: None, aucun_reseau: None) -> None:
    texte = "i living in a quiet area and i like it here " + uuid4().hex[:6]
    requete = _requete_correction(50, texte, mots_minimum=5)
    resultat = service_ia.corriger_reponse_libre(requete).resultat

    assert resultat.phase == "ACTIVE"
    assert resultat.erreurs
    assert resultat.reformulation is not None
    assert resultat.reformulation.startswith("I living")
    assert "Iiving" not in resultat.reformulation
    assert "living" in resultat.reformulation


def test_miss_correction_active_sans_erreur_reconnue_na_pas_de_reformulation(
    mode_demo: None, aucun_reseau: None
) -> None:
    texte = "Yesterday I visited my grandparents and we cooked together happily. " + uuid4().hex[:6]
    requete = _requete_correction(50, texte, mots_minimum=5)
    resultat = service_ia.corriger_reponse_libre(requete).resultat
    assert resultat.erreurs == []
    assert resultat.reformulation is None
    assert resultat.points_forts == ["Le nombre minimum de mots demandé est atteint."]


def _contexte_b2_confirme() -> ContexteApprenantIA:
    return ContexteApprenantIA(code_langue="en", referentiel="CECRL", niveau_preliminaire="B2", niveau_confirme=True)


def test_miss_correction_chatbot_conserve_message_et_structure_detaillee(mode_demo: None, aucun_reseau: None) -> None:
    message = "i want to practice a sentence that is unique " + uuid4().hex[:8]
    requete = RequeteCorrectionChatbotIA(
        request_id=uuid4(),
        contexte=_contexte_b2_confirme(),
        entree=EntreeChatbotIA(message=message, identifiant_session="s-" + uuid4().hex[:8]),
    )
    resultat = service_ia.corriger_message_chatbot(requete).resultat
    assert resultat.phrase_originale == message
    assert len(resultat.corrections) <= 3
    assert any(c.erreur == "i" and c.correction == "I" and c.type == "orthographe" for c in resultat.corrections)
    for c in resultat.corrections:
        assert c.erreur.casefold() in message.casefold()


def test_miss_traduction_annonce_absence_de_pre_enregistrement(mode_demo: None, aucun_reseau: None) -> None:
    id_message = uuid4()
    requete = RequeteTraductionChatbotIA(
        request_id=uuid4(),
        contexte=_contexte_b2_confirme(),
        entree=EntreeTraductionChatbotIA(
            identifiant_session="session-trad-" + uuid4().hex[:6],
            id_message=id_message,
            message="An utterly unrecorded sentence for translation " + uuid4().hex[:8],
        ),
    )
    resultat = service_ia.traduire_message_chatbot(requete).resultat
    assert "non pré-enregistrée" in resultat.traduction
    assert resultat.id_message == id_message
    assert resultat.cache_hit is False


def test_miss_bilan_et_cloture_n_inventent_pas_d_erreur(mode_demo: None, aucun_reseau: None) -> None:
    source_bilan = next(e for e in _lire_catalogue()["entrees"] if e["chemin"] == cache.CHEMIN_BILAN)
    req_bilan = RequeteBilanIA.model_validate(_rendre_miss(cache.CHEMIN_BILAN, source_bilan["requete"]))
    bilan = service_ia.analyser_bilan_session(req_bilan).resultat
    assert bilan.erreurs == []

    source_cloture = next(e for e in _lire_catalogue()["entrees"] if e["chemin"] == cache.CHEMIN_CLOTURE_CHATBOT)
    req_cloture = RequeteClotureIA.model_validate(_rendre_miss(cache.CHEMIN_CLOTURE_CHATBOT, source_cloture["requete"]))
    cloture = service_ia.clore_session_chatbot(req_cloture).resultat
    assert cloture.erreurs == []
    assert cloture.session.identifiant_session == req_cloture.entree.identifiant_session
    assert cloture.profil.profil_id == req_cloture.entree.profil.profil_id
    assert cloture.profil.niveau_effectif == req_cloture.entree.profil.niveau_effectif


def test_miss_exercice_porte_sur_l_erreur_demandee_sans_faux_descripteur(mode_demo: None, aucun_reseau: None) -> None:
    cible = "present perfect avec « since » (cas unique " + uuid4().hex[:6] + ")"
    requete = RequeteExerciceIA(
        request_id=uuid4(),
        contexte=_contexte_b2_confirme(),
        entree={
            "identifiant_session": "s-ex-" + uuid4().hex[:6],
            "type_erreur": "grammaire",
            "erreur": cible,
            "niveau": "B2",
        },
    )
    resultat = service_ia.generer_exercice_chatbot(requete).resultat
    assert cible in resultat.enonce
    assert cible in resultat.consigne
    assert resultat.descripteur_id == "demo-local-sans-descripteur-officiel"
    assert resultat.niveau == "B2"


def test_miss_recommandation_cible_les_domaines_demandes(mode_demo: None, aucun_reseau: None) -> None:
    domaines = ["vocabulaire", "comprehension_orale"]
    requete = RequeteRecommandationIA(
        request_id=uuid4(),
        contexte=_contexte_b2_confirme(),
        entree={
            "niveau_vise": "C1",
            "points_faibles": [
                PointFaibleIA(
                    domaine=d,
                    id_question=f"q-{i}",
                    observation=f"Point faible spécifique non enregistré {uuid4().hex[:6]}",
                    justification="Observation personnalisée de test unitaire.",
                )
                for i, d in enumerate(domaines)
            ],
        },
    )
    resultat = service_ia.recommander_actions(requete).resultat
    assert [a.domaine for a in resultat.recommandations] == domaines
    assert [a.priorite for a in resultat.recommandations] == [1, 2]
    for action in resultat.recommandations:
        assert action.type_exercice == TYPE_EXERCICE_PAR_DOMAINE_IA[action.domaine]
        assert action.domaine in resultat.resume
    assert resultat.niveau_cible == "C1"
    assert resultat.code_langue == "en"


def test_miss_recommandation_domaine_sans_type_exercice_donne_liste_vide(mode_demo: None, aucun_reseau: None) -> None:
    requete = RequeteRecommandationIA(
        request_id=uuid4(),
        contexte=ContexteApprenantIA(code_langue="en", referentiel="CECRL", niveau_preliminaire="B1"),
        entree={
            "niveau_vise": "B2",
            "points_faibles": [
                PointFaibleIA(
                    domaine="expression_ecrite",
                    id_question="q-red",
                    observation="Expression écrite à consolider " + uuid4().hex[:6],
                    justification="Aucun type d'exercice mappé pour expression_ecrite.",
                )
            ],
        },
    )
    resultat = service_ia.recommander_actions(requete).resultat
    assert resultat.recommandations == []
    assert resultat.confiance == 0.0


def _source_par_version(chemin: str, version_agent: str) -> dict[str, Any]:
    return next(
        e for e in _lire_catalogue()["entrees"] if e["chemin"] == chemin and e["version_agent"] == version_agent
    )


def test_miss_diagnostic_observations_generiques_et_statut_stt(mode_demo: None, aucun_reseau: None) -> None:
    source_v1 = _source_par_version(cache.CHEMIN_EVALUATION, "1.0.0")
    d1 = _rendre_miss(cache.CHEMIN_EVALUATION, source_v1["requete"])
    req1 = RequeteDiagnosticIA.model_validate(d1)
    rep1 = service_ia.evaluer_diagnostic(req1)
    observations_gabarit = {p["observation"] for p in source_v1["reponse"]["resultat"]["points_faibles"]}
    assert all(p.observation not in observations_gabarit for p in rep1.resultat.points_faibles)
    assert rep1.version_agent == VERSION_AGENT_DIAGNOSTIC
    assert rep1.version_prompt == VERSION_PROMPT_DIAGNOSTIC

    source_v2 = _source_par_version(cache.CHEMIN_EVALUATION, "1.2.0")
    d2 = _rendre_miss(cache.CHEMIN_EVALUATION, source_v2["requete"])
    # Preuve orale de faible confiance STT : statut « a_verifier » conforme au contrat v2.
    for idx, preuve in enumerate(d2["entree"]["reponses"]):
        if preuve["type_reponse"] == "audio":
            d2["entree"]["reponses"][idx]["confiance_stt"] = 0.3
            break
    req2 = RequetePositionnementIA.model_validate(d2)
    rep2 = service_ia.evaluer_positionnement(req2)
    assert rep2.resultat.statut == "a_verifier"
    assert rep2.version_agent == VERSION_AGENT_POSITIONNEMENT
    assert rep2.version_prompt == VERSION_PROMPT_POSITIONNEMENT
    assert cache._verifier_metier(cache.CHEMIN_EVALUATION, rep2, req2) is True


@pytest.mark.parametrize("chemin", [cache.CHEMIN_CHATBOT, cache.CHEMIN_CORRECTION, cache.CHEMIN_BILAN])
def test_version_agent_inconnue_en_miss_leve_reponse_invalide(chemin: str, mode_demo: None, aucun_reseau: None) -> None:
    entree = next(e for e in _lire_catalogue()["entrees"] if e["chemin"] == chemin)
    cls_req, _, fonction = _classes_entree(chemin, entree)
    d = _rendre_miss(chemin, entree["requete"])
    d["version_agent"] = "9.9.9"
    requete = cls_req.model_validate(d)
    with pytest.raises(ErreurServiceIA) as erreur:
        fonction(requete, transport=_transport_piege())
    assert erreur.value.code == "reponse_invalide"


def test_requete_v1_2_pour_chatbot_utilise_prompt_1_2_0_en_hit_et_miss(mode_demo: None, aucun_reseau: None) -> None:
    entree_v12 = next(
        e for e in _lire_catalogue()["entrees"] if e["chemin"] == cache.CHEMIN_CHATBOT and e["version_agent"] == "1.2.0"
    )
    req_hit = RequeteChatbotIA.model_validate(entree_v12["requete"])
    rep_hit = service_ia.envoyer_message_chatbot(req_hit)
    assert rep_hit.version_agent == "1.2.0"
    assert rep_hit.version_prompt == "chatbot/conversation@1.2.0"

    req_miss = RequeteChatbotIA.model_validate(_rendre_miss(cache.CHEMIN_CHATBOT, entree_v12["requete"]))
    rep_miss = service_ia.envoyer_message_chatbot(req_miss)
    assert rep_miss.version_agent == "1.2.0"
    assert rep_miss.version_prompt == "chatbot/conversation@1.2.0"


# ---------------------------------------------------------------------------
# Robustesse du chargement du catalogue
# ---------------------------------------------------------------------------


def test_catalogue_absent_leve_reponse_invalide(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, mode_demo: None
) -> None:
    monkeypatch.setattr(cache, "CHEMIN_CATALOGUE", tmp_path / "absent.json")
    cache.reinitialiser_cache()
    requete = contrat.requete(12)
    with pytest.raises(ErreurServiceIA) as erreur:
        service_ia.corriger_reponse_libre(requete)
    assert erreur.value.code == "reponse_invalide"


def test_entree_hit_corrompue_retombe_sur_le_repli_miss(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, mode_demo: None, aucun_reseau: None
) -> None:
    data = _lire_catalogue()
    requete = contrat.requete(1)
    cle = cache.cle_requete(cache.CHEMIN_CORRECTION, requete)
    cible = next(e for e in data["entrees"] if e["cle"] == cle)
    cible["reponse"]["resultat"] = {"phase": "phase_invalide"}
    copie = tmp_path / "catalogue.json"
    copie.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    monkeypatch.setattr(cache, "CHEMIN_CATALOGUE", copie)
    cache.reinitialiser_cache()

    enveloppe = service_ia.corriger_reponse_libre(requete)
    assert enveloppe.request_id == requete.request_id
    assert enveloppe.resultat.phase == "PASSIVE"
    assert cache._verifier_metier(cache.CHEMIN_CORRECTION, enveloppe, requete) is True


def test_schema_version_inconnu_est_refuse(monkeypatch: pytest.MonkeyPatch, tmp_path: Path, mode_demo: None) -> None:
    data = _lire_catalogue()
    data["schema_version"] = 99
    copie = tmp_path / "catalogue-v99.json"
    copie.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    monkeypatch.setattr(cache, "CHEMIN_CATALOGUE", copie)
    cache.reinitialiser_cache()

    with pytest.raises(ErreurServiceIA) as erreur:
        service_ia.corriger_reponse_libre(contrat.requete(1))
    assert erreur.value.code == "reponse_invalide"


# ---------------------------------------------------------------------------
# DEMO_MODE=false : non-régression du client HTTP
# ---------------------------------------------------------------------------


def test_demo_mode_false_est_le_defaut_et_appelle_le_client_http(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("DEMO_MODE", raising=False)
    monkeypatch.setenv("IA_SERVICE_URL", "http://ia.test")
    monkeypatch.setenv("IA_SERVICE_TOKEN", "jeton-test")
    monkeypatch.setenv("ENVIRONMENT", "development")
    get_settings.cache_clear()

    def cache_interdit(*args: Any, **kwargs: Any) -> Any:
        raise AssertionError("cache démo appelé avec DEMO_MODE=false")

    monkeypatch.setattr(cache, "servir_reponse_demo", cache_interdit)
    assert Settings(_env_file=None).demo_mode is False

    # Enveloppe HTTP valide : construite depuis une entrée v1 du catalogue, avec le request_id courant.
    requete = contrat.requete_diagnostic_reference()
    entree_v1 = _source_par_version(cache.CHEMIN_EVALUATION, "1.0.0")
    enveloppe_valid = ReponseDiagnosticIA.model_validate(entree_v1["reponse"]).model_copy(
        update={"request_id": requete.request_id}
    )

    appels: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        appels.append(request)
        return httpx.Response(200, json=enveloppe_valid.model_dump(mode="json"))

    try:
        reponse = service_ia.evaluer_diagnostic(requete, transport=httpx.MockTransport(handler))
        assert reponse.resultat.code_langue == "en"
        assert len(appels) == 1
        assert str(appels[0].url) == "http://ia.test/diagnostic/evaluer"
        assert appels[0].headers["x-ia-token"] == "jeton-test"
    finally:
        get_settings.cache_clear()


def test_demo_mode_false_sans_url_leve_non_configure(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DEMO_MODE", "false")
    monkeypatch.setenv("IA_SERVICE_URL", "")
    get_settings.cache_clear()
    try:
        with pytest.raises(ErreurServiceIA) as erreur:
            service_ia.evaluer_diagnostic(contrat.requete_diagnostic_reference())
        assert erreur.value.code == "non_configure"
    finally:
        get_settings.cache_clear()


def test_combinaison_demo_mode_et_ia_service_url_renseignee_n_appelle_pas_http(
    monkeypatch: pytest.MonkeyPatch, aucun_reseau: None
) -> None:
    monkeypatch.setenv("DEMO_MODE", "true")
    monkeypatch.setenv("IA_SERVICE_URL", "http://ia-service:8001")
    monkeypatch.setenv("ENVIRONMENT", "development")
    get_settings.cache_clear()
    try:
        enveloppe = service_ia.corriger_reponse_libre(contrat.requete(49))
        assert enveloppe.resultat.phase == "PASSIVE"
    finally:
        get_settings.cache_clear()


# ---------------------------------------------------------------------------
# Garde de configuration : DEMO_MODE interdit en production
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("environment", ["production", "prod", " Production ", "PRODUCTION"])
def test_settings_refuse_demo_mode_en_production(environment: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DEMO_MODE", raising=False)
    with pytest.raises(ValidationError, match="DEMO_MODE"):
        Settings(
            _env_file=None,
            environment=environment,
            demo_mode=True,
            secret_key="cle-de-production-suffisamment-longue",
            ia_service_token="jeton-ia-production-valide",
        )


@pytest.mark.parametrize("environment", ["development", "test", "staging"])
def test_settings_accepte_demo_mode_hors_production(environment: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DEMO_MODE", raising=False)
    settings = Settings(
        _env_file=None,
        environment=environment,
        demo_mode=True,
        secret_key="cle-de-test",
        ia_service_token="",
    )
    assert settings.demo_mode is True


def test_settings_production_sans_demo_mode_accepte() -> None:
    settings = Settings(
        _env_file=None,
        environment="production",
        demo_mode=False,
        secret_key="cle-de-production-suffisamment-longue",
        ia_service_token="jeton-ia-production-valide",
    )
    assert settings.demo_mode is False
    assert settings.environment == "production"
