"""Règles métier pures du quota d'heures IA (US176), sans base de données.

Les appels IA sont regroupés par module : seuls les appels décomptés et réussis de l'apprenant, dans la période
de son abonnement, alimentent le temps d'usage. Un appel isolé vaut 60 s ; deux appels séparés de 300 s au plus
ajoutent leur écart ; au-delà, le second repart sur 60 s. Les secondes sont additionnées puis tronquées une seule
fois en minutes. La décision d'accès se fait toujours en minutes, jamais sur les heures arrondies.
"""

from collections.abc import Iterable
from datetime import datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Protocol

DUREE_MINIMALE_APPEL_S = 60
ECART_MAXIMAL_S = 300

MODULES_DECOMPTES: frozenset[str] = frozenset(
    {
        "envoyer_message_chatbot",
        "corriger_message_chatbot",
        "traduire_message_chatbot",
        "generer_exercice_chatbot",
    }
)

MODULES_GRATUITS: frozenset[str] = frozenset(
    {
        "evaluer_diagnostic",
        "evaluer_positionnement",
        "analyser_bilan_session",
        "recommander_actions",
        "clore_session_chatbot",
        "corriger_reponse_libre",
    }
)


class _AbonnementHeures(Protocol):
    quota_heures: int


def temps_actif_secondes(appels: Iterable[datetime]) -> int:
    """Temps d'usage actif en secondes pour des appels réussis et décomptés, triés par date."""
    dates = sorted(appels)
    if not dates:
        return 0
    total = DUREE_MINIMALE_APPEL_S
    precedent = dates[0]
    ecart_maximal = timedelta(seconds=ECART_MAXIMAL_S)
    for date_log in dates[1:]:
        ecart = date_log - precedent
        total += int(ecart.total_seconds()) if ecart <= ecart_maximal else DUREE_MINIMALE_APPEL_S
        precedent = date_log
    return total


def minutes_consommees(appels: Iterable[datetime]) -> int:
    """Minutes consommées : somme en secondes tronquée une seule fois en minutes entières."""
    return temps_actif_secondes(appels) // 60


def quota_heures_atteint(abonnement: _AbonnementHeures, appels: Iterable[datetime]) -> bool:
    """Vrai si le quota d'heures est épuisé : la décision se fait en minutes, jamais en heures arrondies."""
    return minutes_consommees(appels) >= abonnement.quota_heures * 60


def heures_consommees_a_enregistrer(appels: Iterable[datetime], quota_heures: int) -> Decimal:
    """Heures à stocker sur l'abonnement : plafonnées au quota, en décimal à deux décimales."""
    minutes = min(minutes_consommees(appels), quota_heures * 60)
    return (Decimal(minutes) / Decimal(60)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
