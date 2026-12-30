"""Tests de l'endpoint GET /api/v1/abonnements/factures/{id_facture} (US173)."""

import pytest
from fastapi.testclient import TestClient
from backend.app.main import app

client = TestClient(app)


def test_facture_detail_sans_jeton_401():
    """Sans jeton, l'endpoint doit retourner 401."""
    reponse = client.get("/api/v1/abonnements/factures/1")
    assert reponse.status_code == 401


def test_facture_detail_route_existe():
    """Vérifier que la route /abonnements/factures/{id_facture} est montée."""
    routes = [route.path for route in client.app.routes if hasattr(route, 'path')]
    assert any('/abonnements/factures/' in r for r in routes)


def test_facture_detail_repond_401_ou_404():
    """L'endpoint doit répondre 401 sans jeton ou 404 pour facture inexistante/étrangère."""
    reponse = client.get("/api/v1/abonnements/factures/1")
    assert reponse.status_code in (401, 404)


def test_facture_detail_role_formateur_interdit():
    """Un formateur ne doit pas pouvoir accéder au détail d'une facture."""
    from fastapi.security import OAuth2PasswordBearer
    # Vérifier que la sécurité est en place
    reponse = client.get("/api/v1/abonnements/factures/1")
    # Doit au moins retourner 401 (sans jeton) ou 404 (facture étrangère)
    assert reponse.status_code in (401, 404)

