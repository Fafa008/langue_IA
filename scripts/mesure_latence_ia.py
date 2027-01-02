#!/usr/bin/env python3
"""Mesure de latence par route IA (US76-QA).

Script relançable, sans dépendance externe (stdlib uniquement).
Il lit un jeu de cas JSON (format docs/ia/us76-cas-representatifs.json),
appelle les routes ciblées N fois, puis exporte un rapport horodaté
(JSON + CSV) avec min/moy/p50/p95/max par cas/route.

Aucun secret n'est lu depuis le dépôt ni écrit dans les rapports.
Le jeton optionnel est lu depuis une variable d'environnement
(`IA_SERVICE_TOKEN` par défaut) si elle est définie.

Exemples:
  python scripts/mesure_latence_ia.py --base-url http://localhost:8001 --help
  python scripts/mesure_latence_ia.py --base-url http://localhost:8001 --runs 10
  python scripts/mesure_latence_ia.py --base-url http://localhost:8001 \
      --cases docs/ia/us76-cas-representatifs.json --only US76-DIAG-01 --only US76-CHAT-01
  IA_SERVICE_TOKEN=... python scripts/mesure_latence_ia.py --base-url http://localhost:8001
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import os
import statistics
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


@dataclass
class Mesure:
    cas_id: str
    route: str
    methode: str
    run: int
    statut_http: int | None
    duree_ms: float
    erreur: str | None
    taille_reponse: int | None


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _percentile(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    if len(values) == 1:
        return values[0]
    ordered = sorted(values)
    # percentile linéaire (type 7) pour petits échantillons
    rank = (len(ordered) - 1) * (p / 100.0)
    low = math.floor(rank)
    high = math.ceil(rank)
    if low == high:
        return ordered[low]
    return ordered[low] + (ordered[high] - ordered[low]) * (rank - low)


def _stats(values: list[float]) -> dict[str, float]:
    ordered = sorted(values)
    return {
        "min_ms": round(min(ordered), 2),
        "moy_ms": round(statistics.fmean(ordered), 2),
        "p50_ms": round(_percentile(ordered, 50), 2),
        "p95_ms": round(_percentile(ordered, 95), 2),
        "max_ms": round(max(ordered), 2),
    }


def _charger_cas(path: Path) -> list[dict[str, Any]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    cas = data.get("cas")
    if not isinstance(cas, list) or not cas:
        raise ValueError(f"Aucun cas trouvé dans {path} (clé 'cas').")
    return cas


def _methode_et_chemin(route_agent: str) -> tuple[str, str]:
    route = route_agent.strip()
    for methode in ("GET", "POST", "PUT", "PATCH", "DELETE"):
        prefix = methode + " "
        if route.upper().startswith(prefix):
            reste = route[len(prefix) :].strip()
            chemin = reste.split()[0]
            return methode, chemin
    # format inattendu: on tente de prendre le premier token qui ressemble à un chemin
    for token in route.split():
        if token.startswith("/"):
            return "POST", token
    raise ValueError(f"Route non reconnue: {route_agent!r}")


def _construire_requete(
    cas: dict[str, Any], base_url: str, headers: dict[str, str], timeout: float
) -> urllib.request.Request:
    methode, chemin = _methode_et_chemin(cas["route_agent"])
    url = base_url.rstrip("/") + chemin
    body = None
    req_headers = {"Accept": "application/json", **headers}
    entree = cas.get("entree")
    if methode != "GET" and entree is not None:
        body = json.dumps(entree, ensure_ascii=False).encode("utf-8")
        req_headers["Content-Type"] = "application/json"
    return urllib.request.Request(url, data=body, headers=req_headers, method=methode)


def _mesurer_un_appel(
    cas: dict[str, Any], base_url: str, headers: dict[str, str], timeout: float, run: int
) -> Mesure:
    cas_id = str(cas.get("id_cas", "inconnu"))
    methode, chemin = _methode_et_chemin(cas["route_agent"])
    route = f"{methode} {chemin}"
    req = _construire_requete(cas, base_url, headers, timeout)
    debut = time.perf_counter()
    statut = None
    erreur = None
    taille = None
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            payload = resp.read()
            statut = resp.status
            taille = len(payload)
    except urllib.error.HTTPError as exc:
        payload = exc.read()
        statut = exc.code
        taille = len(payload)
        # message court uniquement, sans corps (peut contenir des détails sensibles)
        erreur = f"HTTP {exc.code}"
    except Exception as exc:  # noqa: BLE001 - on veut un rapport même en cas d'erreur réseau
        erreur = type(exc).__name__
    duree_ms = (time.perf_counter() - debut) * 1000
    return Mesure(
        cas_id=cas_id,
        route=route,
        methode=methode,
        run=run,
        statut_http=statut,
        duree_ms=duree_ms,
        erreur=erreur,
        taille_reponse=taille,
    )


def _filtrer_cas(
    cas: list[dict[str, Any]], only: list[str], routes: list[str], types: list[str]
) -> list[dict[str, Any]]:
    selected = cas
    if only:
        wanted = set(only)
        selected = [c for c in selected if c.get("id_cas") in wanted]
        missing = wanted - {c.get("id_cas") for c in selected}
        if missing:
            raise ValueError(f"Cas introuvables: {', '.join(sorted(missing))}")
    if routes:
        needles = [r.lower() for r in routes]
        selected = [
            c
            for c in selected
            if any(n in str(c.get("route_agent", "")).lower() for n in needles)
        ]
    if types:
        wanted_types = set(types)
        selected = [c for c in selected if c.get("type") in wanted_types]
    if not selected:
        raise ValueError("Aucun cas sélectionné après filtrage.")
    return selected


def _collecter_headers(args: argparse.Namespace) -> dict[str, str]:
    headers: dict[str, str] = {}
    token = os.environ.get(args.token_env)
    if token:
        headers["X-IA-Token"] = token
    for item in args.header:
        if ":" not in item:
            raise ValueError(f"En-tête invalide (format 'Nom: valeur' attendu): {item!r}")
        nom, valeur = item.split(":", 1)
        nom = nom.strip()
        if not nom:
            raise ValueError(f"Nom d'en-tête vide: {item!r}")
        # ne jamais afficher la valeur
        headers[nom] = valeur.strip()
    return headers


def _ecrire_csv(path: Path, rows: list[dict[str, Any]]) -> None:
    if not rows:
        return
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)


def _construire_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="Mesure la latence des routes IA (US76-QA) et exporte un rapport JSON/CSV.",
    )
    p.add_argument("--base-url", required=True, help="Base URL du service cible (ex: http://localhost:8001).")
    p.add_argument(
        "--cases",
        default="docs/ia/us76-cas-representatifs.json",
        help="Fichier JSON de cas (format US76-IA).",
    )
    p.add_argument("--runs", type=int, default=5, help="Nombre d'appels par cas (défaut: 5).")
    p.add_argument("--timeout", type=float, default=30.0, help="Timeout HTTP en secondes par appel (défaut: 30).")
    p.add_argument("--warmup", type=int, default=0, help="Appels de chauffe non mesurés par cas (défaut: 0).")
    p.add_argument("--only", action="append", default=[], help="Limiter à un id_cas (répétable).")
    p.add_argument("--route", action="append", default=[], help="Filtrer par sous-chaîne de route (répétable).")
    p.add_argument(
        "--type",
        action="append",
        default=[],
        choices=["nominal", "repli", "erreur"],
        help="Filtrer par type de cas.",
    )
    p.add_argument(
        "--output-dir",
        default="rapports/latence-ia",
        help="Dossier de sortie des rapports (défaut: rapports/latence-ia).",
    )
    p.add_argument(
        "--token-env",
        default="IA_SERVICE_TOKEN",
        help=(
            "Nom de la variable d'environnement contenant le jeton interne "
            "(défaut: IA_SERVICE_TOKEN). La valeur n'est jamais affichée ni écrite."
        ),
    )
    p.add_argument(
        "--header",
        action="append",
        default=[],
        help="En-tête HTTP additionnel 'Nom: valeur' (répétable). Éviter les secrets en ligne de commande.",
    )
    p.add_argument(
        "--fail-on-http-error",
        action="store_true",
        help="Retourne code 2 si un appel retourne un statut HTTP >= 400 ou une erreur réseau.",
    )
    p.add_argument("--dry-run", action="store_true", help="Affiche les cas sélectionnés sans appeler les routes.")
    return p


def main(argv: list[str] | None = None) -> int:
    parser = _construire_parser()
    args = parser.parse_args(argv)

    if args.runs < 1:
        parser.error("--runs doit être >= 1")
    if args.warmup < 0:
        parser.error("--warmup doit être >= 0")
    if args.timeout <= 0:
        parser.error("--timeout doit être > 0")

    cas = _filtrer_cas(_charger_cas(Path(args.cases)), args.only, args.route, args.type)
    headers = _collecter_headers(args)

    selection = [
        {"id_cas": c.get("id_cas"), "type": c.get("type"), "route_agent": c.get("route_agent")}
        for c in cas
    ]
    print(f"Base URL      : {args.base_url}")
    print(f"Cas           : {len(cas)} (fichier: {args.cases})")
    print(f"Runs/cas      : {args.runs} (+ warmup {args.warmup})")
    print(f"Token env     : {args.token_env}={'présent' if os.environ.get(args.token_env) else 'absent'}")
    for s in selection:
        print(f" - {s['id_cas']} [{s['type']}] {s['route_agent']}")

    if args.dry_run:
        print("Dry-run: aucun appel effectué.")
        return 0

    mesures: list[Mesure] = []
    for c in cas:
        cas_id = str(c.get("id_cas"))
        methode, chemin = _methode_et_chemin(c["route_agent"])
        for i in range(args.warmup):
            _mesurer_un_appel(c, args.base_url, headers, args.timeout, run=-(i + 1))
        for i in range(1, args.runs + 1):
            m = _mesurer_un_appel(c, args.base_url, headers, args.timeout, run=i)
            mesures.append(m)
            statut = m.statut_http if m.statut_http is not None else "ERR"
            err = f" erreur={m.erreur}" if m.erreur else ""
            print(f"[{cas_id}] run {i}/{args.runs} {methode} {chemin} -> {statut} {m.duree_ms:.1f}ms{err}")

    # Agrégation par cas (et route)
    par_cas: list[dict[str, Any]] = []
    for c in cas:
        cas_id = str(c.get("id_cas"))
        route = c["route_agent"]
        methode, chemin = _methode_et_chemin(route)
        m_cas = [m for m in mesures if m.cas_id == cas_id]
        durees = [m.duree_ms for m in m_cas]
        erreurs = [m for m in m_cas if m.erreur or (m.statut_http is not None and m.statut_http >= 400)]
        statuts = sorted({m.statut_http for m in m_cas if m.statut_http is not None})
        ligne = {
            "id_cas": cas_id,
            "type": c.get("type"),
            "route": f"{methode} {chemin}",
            "runs": len(m_cas),
            "erreurs": len(erreurs),
            "statuts_http": ",".join(str(s) for s in statuts),
            **_stats(durees),
        }
        par_cas.append(ligne)

    horodatage = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    base = f"latence-ia-{horodatage}"
    json_path = out_dir / f"{base}.json"
    csv_path = out_dir / f"{base}.csv"
    raw_csv_path = out_dir / f"{base}-runs.csv"

    rapport = {
        "meta": {
            "horodatage_utc": _now_iso(),
            "base_url": args.base_url,
            "fichier_cas": str(args.cases),
            "runs": args.runs,
            "warmup": args.warmup,
            "timeout_s": args.timeout,
            "token_env": args.token_env,
            "token_present": bool(os.environ.get(args.token_env)),
            "nombre_cas": len(cas),
            "cas": selection,
        },
        "resume_par_cas": par_cas,
        "mesures": [m.__dict__ for m in mesures],
    }
    json_path.write_text(json.dumps(rapport, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    _ecrire_csv(csv_path, par_cas)
    _ecrire_csv(raw_csv_path, [m.__dict__ for m in mesures])

    print(f"Rapport JSON  : {json_path}")
    print(f"Rapport CSV   : {csv_path}")
    print(f"Détail runs   : {raw_csv_path}")

    total_erreurs = sum(int(ligne["erreurs"]) for ligne in par_cas)
    if args.fail_on_http_error and total_erreurs > 0:
        print(f"Échec: {total_erreurs} appel(s) en erreur.")
        return 2
    print(f"Terminé: {len(mesures)} appels, {total_erreurs} erreur(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
