"""Administration des formules (US180) : erreurs métier, langues et instantanés d'abonnement."""

from collections.abc import Iterable
from decimal import Decimal
from enum import Enum

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Abonnement, Formule, Langue


class CodeErreurFormule(str, Enum):
    FORMULE_INTROUVABLE = "FORMULE_INTROUVABLE"
    FORMULE_UTILISEE = "FORMULE_UTILISEE"
    FORMULE_INACTIVE = "FORMULE_INACTIVE"
    LANGUE_INCONNUE = "LANGUE_INCONNUE"


class ErreurFormule(Exception):
    """Erreur métier de l'administration des formules, traduite en HTTP par la route."""

    def __init__(self, code: CodeErreurFormule, message: str | None = None) -> None:
        self.code = code
        self.message = message
        super().__init__(code.value)


def copier_instantane_formule(abonnement: Abonnement, formule: Formule) -> None:
    """Fige sur l'abonnement les valeurs de la formule au moment de la souscription (US180)."""
    abonnement.libelle_formule = formule.libelle
    abonnement.prix_mensuel_formule = formule.prix_mensuel
    abonnement.duree_mois_formule = formule.duree_mois
    abonnement.langues_formule = list(formule.langues)


def libelle_formule_effectif(abonnement: Abonnement) -> str:
    if abonnement.libelle_formule is not None:
        return abonnement.libelle_formule
    return abonnement.formule.libelle


def prix_mensuel_formule_effectif(abonnement: Abonnement) -> Decimal:
    if abonnement.prix_mensuel_formule is not None:
        return Decimal(abonnement.prix_mensuel_formule)
    return Decimal(abonnement.formule.prix_mensuel)


def duree_mois_formule_effective(abonnement: Abonnement) -> int:
    if abonnement.duree_mois_formule is not None:
        return abonnement.duree_mois_formule
    return abonnement.formule.duree_mois


def langues_formule_effectives(abonnement: Abonnement) -> list[Langue]:
    if abonnement.libelle_formule is not None:
        return list(abonnement.langues_formule)
    return list(abonnement.formule.langues)


def resoudre_langues(db: Session, references: Iterable[int | str]) -> list[Langue]:
    """Résout des langues existantes par identifiant ou par code ; 422 métier si l'une est inconnue."""
    ids: list[int] = []
    codes: list[str] = []
    for reference in references:
        if isinstance(reference, bool):
            raise ErreurFormule(CodeErreurFormule.LANGUE_INCONNUE, f"Langue inconnue : {reference}.")
        if isinstance(reference, int):
            if reference not in ids:
                ids.append(reference)
        else:
            code = str(reference).strip().lower()
            if code and code not in codes:
                codes.append(code)

    langues: list[Langue] = []
    inconnues: list[str] = []
    if ids:
        par_id = {langue.id_langue: langue for langue in db.scalars(select(Langue).where(Langue.id_langue.in_(ids)))}
        inconnues.extend(str(identifiant) for identifiant in ids if identifiant not in par_id)
        langues.extend(par_id[identifiant] for identifiant in ids if identifiant in par_id)
    if codes:
        par_code = {langue.code: langue for langue in db.scalars(select(Langue).where(Langue.code.in_(codes)))}
        inconnues.extend(code for code in codes if code not in par_code)
        langues.extend(par_code[code] for code in codes if code in par_code)

    if inconnues:
        raise ErreurFormule(
            CodeErreurFormule.LANGUE_INCONNUE,
            f"Langue inconnue : {', '.join(sorted(dict.fromkeys(inconnues)))}.",
        )
    return sorted(langues, key=lambda langue: langue.libelle)
