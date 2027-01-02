"""Point d'entrée du backend FastAPI : routes /api/v1, photos sous /media, santé sous /health."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.router import api_router
from app.api.routes.ateliers import gerer_erreur_atelier
from app.api.routes.chatbot import gerer_erreur_quota_ia
from app.api.routes.facturation import gerer_erreur_facturation
from app.api.routes.formules import gerer_erreur_formule
from app.core.config import get_settings
from app.services.ateliers import ErreurAtelier
from app.services.facturation import ErreurFacturation
from app.services.formules import ErreurFormule
from app.services.notifications_ateliers import boucle_rappels
from app.services.quota_ia import ErreurQuotaIA

settings = get_settings()


@asynccontextmanager
async def cycle_de_vie(_app: FastAPI) -> AsyncIterator[None]:
    """Lance les rappels d'ateliers (US60) avec l'application, s'ils sont activés, et les arrête avec elle."""
    if not get_settings().rappel_ateliers_actif:
        yield
        return
    tache = asyncio.create_task(boucle_rappels())
    try:
        yield
    finally:
        tache.cancel()
        with suppress(asyncio.CancelledError):
            await tache


app = FastAPI(
    title="Centre de langues IA — API",
    version="0.1.0",
    description="API du centre de langues La Digithèque (contrat : docs/api/contrat-frontend.md).",
    lifespan=cycle_de_vie,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

app.include_router(api_router)
# Erreurs métier des ateliers et de la facturation : {"detail": message, "code": CODE}
app.add_exception_handler(ErreurAtelier, gerer_erreur_atelier)
app.add_exception_handler(ErreurFacturation, gerer_erreur_facturation)
app.add_exception_handler(ErreurFormule, gerer_erreur_formule)
app.add_exception_handler(ErreurQuotaIA, gerer_erreur_quota_ia)

# Photos de profil, en lecture publique (le chemin est enregistré dans Utilisateur.photo_url)
(settings.media_dir / "photos").mkdir(parents=True, exist_ok=True)
app.mount("/media", StaticFiles(directory=settings.media_dir), name="media")


@app.get("/health", tags=["supervision"])
def health() -> dict[str, str]:
    """Utilisée par le healthcheck Docker et la supervision."""
    return {"status": "ok", "service": "backend"}
