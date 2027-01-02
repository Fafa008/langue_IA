"""Règles pures du temps d'usage IA (US176) : écart, troncature unique, accès et plafonnement."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace

import pytest

from app.services.regles_heures import (
    heures_consommees_a_enregistrer,
    minutes_consommees,
    quota_heures_atteint,
    temps_actif_secondes,
)

BASE = datetime(2026, 12, 31, 10, 0, tzinfo=UTC)


def _appels(*minutes: int) -> list[datetime]:
    return [BASE + timedelta(minutes=minute) for minute in minutes]


def test_exemple_10h_10h03_10h07_10h30_donne_9_minutes():
    appels = _appels(0, 3, 7, 30)
    assert temps_actif_secondes(appels) == 540
    assert minutes_consommees(appels) == 9


def test_ecart_de_300_secondes_ajoute_l_ecart():
    appels = [BASE, BASE + timedelta(seconds=300)]
    assert temps_actif_secondes(appels) == 60 + 300


def test_ecart_de_301_secondes_repart_sur_60_secondes():
    appels = [BASE, BASE + timedelta(seconds=301)]
    assert temps_actif_secondes(appels) == 60 + 60


def test_secondes_cumulees_avant_une_troncature_unique():
    appels = [BASE, BASE + timedelta(seconds=50), BASE + timedelta(seconds=100)]
    # 60 + 50 + 50 = 160 s -> 2 min (pas 1 min par appel)
    assert minutes_consommees(appels) == 2


def test_ordre_des_appels_indifferent():
    appels = _appels(0, 3, 7, 30)
    assert minutes_consommees(reversed(appels)) == 9


def test_sans_appel_le_temps_est_nul():
    assert temps_actif_secondes([]) == 0
    assert minutes_consommees([]) == 0


def test_premier_appel_vaut_60_secondes():
    assert temps_actif_secondes([BASE]) == 60


def _serie(nombre: int, ecart_s: int = 60) -> list[datetime]:
    return [BASE + timedelta(seconds=i * ecart_s) for i in range(nombre)]


def test_acces_avec_une_minute_restante_puis_quota_atteint():
    abonnement = SimpleNamespace(quota_heures=1)
    # 59 minutes consommées sur 60 : il reste 1 minute, l'accès est encore autorisé
    assert minutes_consommees(_serie(59)) == 59
    assert not quota_heures_atteint(abonnement, _serie(59))
    # 60 minutes consommées : quota atteint
    assert minutes_consommees(_serie(60)) == 60
    assert quota_heures_atteint(abonnement, _serie(60))


def test_decision_en_minutes_et_stockage_en_heures_arrondies():
    abonnement = SimpleNamespace(quota_heures=1)
    # 59 min 42 s : la troncature donne 59 min, l'accès reste ouvert et le stockage vaut 0.98 h
    appels = [*_serie(59), BASE + timedelta(minutes=58, seconds=42)]
    assert minutes_consommees(appels) == 59
    assert heures_consommees_a_enregistrer(appels, quota_heures=1) == Decimal("0.98")
    assert not quota_heures_atteint(abonnement, appels)


def test_stockage_en_decimal_a_deux_decimales():
    assert heures_consommees_a_enregistrer(_appels(0, 3, 7, 30), quota_heures=12) == Decimal("0.15")


def test_stockage_plafonne_au_quota():
    appels = _serie(122)
    assert minutes_consommees(appels) == 122
    assert heures_consommees_a_enregistrer(appels, quota_heures=1) == Decimal("1.00")


def test_quota_zero_bloque_et_reste_a_zero():
    abonnement = SimpleNamespace(quota_heures=0)
    assert quota_heures_atteint(abonnement, [])
    assert heures_consommees_a_enregistrer(_appels(0), quota_heures=0) == Decimal("0.00")


@pytest.mark.parametrize(
    ("appels", "minutes", "attendu"),
    [
        ([], 0, Decimal("0.00")),
        ([BASE], 1, Decimal("0.02")),
        ([BASE, BASE + timedelta(seconds=100)], 2, Decimal("0.03")),
    ],
)
def test_conversion_minutes_vers_heures(appels, minutes, attendu):
    assert minutes_consommees(appels) == minutes
    assert heures_consommees_a_enregistrer(appels, quota_heures=12) == attendu
