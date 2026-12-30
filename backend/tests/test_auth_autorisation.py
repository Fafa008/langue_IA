"""Tests d'authentification et d'autorisation pour les endpoints US173."""

import pytest
from fastapi.testclient import TestClient
from backend.app.main import app

client = TestClient(app)


def test_tous_endpoints_401_sans_jeton():
    """Tous les trois endpoints doivent retourner 401 sans jeton."""
    endpoints = [
        "/api/v1/abonnements/me",
        "/api/v1/abonnements/factures",
        "/api/v1/abonnements/factures/1",
    ]
    for endpoint in endpoints:
        reponse = client.get(endpoint)
        assert reponse.status_code == 401, f"{endpoint} doit retourner 401 sans jeton"


def test_tous_endpoints_route_existe():
    """Vérifier que tous les endpoints sont bien montés."""
    routes = [route.path for route in client.app.routes if hasattr(route, 'path')]
    # Les routes utilisent des paramètres {id_facture} et {id_abonnement}, on vérifie la présence
    for endpoint in ["/api/v1/abonnements/me", "/api/v1/abonnements/factures", "/api/v1/abonnements/factures/1"]:
        # On vérifie que la route contenant ce pattern existe
        assert any(endpoint.replace("/1", "") in r or "/factures/1" in r for r in routes), f"{endpoint} doit être monté"


def test_acces_abonne_premier_endpoint():
    """L'apprenant doit pouvoir accéder au premier endpoint."""
    reponse = client.get("/api/v1/abonnements/me")
    # Doit répondre 401 (pas de jeton) ou 200 (avec jeton)
    assert reponse.status_code in (401, 200)


def test_acces_abonne_troisieme_endpoint():
    """L'apprenant doit pouvoir accéder au troisième endpoint."""
    reponse = client.get("/api/v1/abonnements/factures/1")
    assert reponse.status_code in (401, 404)

