"""Envoi d'e-mails par SMTP ; sans SMTP configuré (développement), le message est écrit dans les journaux."""

import logging
import smtplib
from datetime import datetime
from email.message import EmailMessage
from zoneinfo import ZoneInfo

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_JOURS = ("lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche")
_MOIS = (
    "janvier",
    "février",
    "mars",
    "avril",
    "mai",
    "juin",
    "juillet",
    "août",
    "septembre",
    "octobre",
    "novembre",
    "décembre",
)


def envoyer_email(destinataire: str, sujet: str, corps: str) -> None:
    settings = get_settings()
    if not settings.smtp_configure:
        logger.warning("SMTP non configuré : e-mail non envoyé à %s\nSujet : %s\n%s", destinataire, sujet, corps)
        return

    message = EmailMessage()
    message["From"] = settings.smtp_from
    message["To"] = destinataire
    message["Subject"] = sujet
    message.set_content(corps)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
            smtp.starttls()
            smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException):
        # Un e-mail non parti ne doit pas faire échouer la requête (ni révéler si le compte existe)
        logger.exception("Échec de l'envoi de l'e-mail à %s", destinataire)


def envoyer_lien_reinitialisation(destinataire: str, prenom: str, jeton: str) -> None:
    settings = get_settings()
    lien = f"{settings.frontend_url}/reset-password?token={jeton}"
    duree = settings.reset_token_expire_minutes
    envoyer_email(
        destinataire,
        "Réinitialisation de votre mot de passe – La Digithèque",
        f"Bonjour {prenom},\n\n"
        f"Pour choisir un nouveau mot de passe, ouvrez ce lien (valable {duree} minutes) :\n{lien}\n\n"
        "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe reste inchangé.\n",
    )


def envoyer_invitation_formateur(destinataire: str, prenom: str, jeton: str) -> None:
    """Compte créé par l'administrateur : le formateur choisit son mot de passe (page de réinitialisation)."""
    settings = get_settings()
    lien = f"{settings.frontend_url}/reset-password?token={jeton}"
    jours = settings.invitation_token_expire_minutes // (24 * 60)
    envoyer_email(
        destinataire,
        "Votre compte formateur – La Digithèque",
        f"Bonjour {prenom},\n\n"
        "Un compte formateur vient d'être créé pour vous sur La Digithèque.\n"
        f"Pour choisir votre mot de passe, ouvrez ce lien (valable {jours} jours) :\n{lien}\n\n"
        "Vous pourrez ensuite vous connecter avec votre adresse e-mail.\n",
    )


def _date_locale(date_heure: datetime) -> str:
    """« jeudi 3 décembre 2026 à 16:00 », en heure du centre."""
    local = date_heure.astimezone(ZoneInfo(get_settings().timezone))
    return f"{_JOURS[local.weekday()]} {local.day} {_MOIS[local.month - 1]} {local.year} à {local:%H:%M}"


def envoyer_annulation_atelier(destinataire: str, prenom: str, titre: str, date_heure: datetime, motif: str) -> None:
    """US60 : atelier annulé par le centre, avec la raison donnée par l'administrateur."""
    # Un saut de ligne dans un sujet est refusé par EmailMessage
    titre = " ".join(titre.split())
    envoyer_email(
        destinataire,
        f"Atelier annulé : {titre} – La Digithèque",
        f"Bonjour {prenom},\n\n"
        f"L'atelier « {titre} » du {_date_locale(date_heure)} (heure d'Antananarivo) est annulé par le centre.\n"
        f"Motif : {motif}\n\n"
        "Votre réservation est annulée, vous n'avez rien à faire. Vous pouvez choisir un autre atelier ici :\n"
        f"{get_settings().frontend_url}/espace/apprenant/ateliers/reserver\n",
    )


def envoyer_rappel_atelier(destinataire: str, prenom: str, titre: str, date_heure: datetime, salle: str) -> None:
    """US60 : rappel envoyé 24 h avant la séance aux apprenants dont la réservation est confirmée."""
    titre = " ".join(titre.split())
    envoyer_email(
        destinataire,
        f"Rappel : atelier {titre} – La Digithèque",
        f"Bonjour {prenom},\n\n"
        f"Vous êtes inscrit(e) à l'atelier « {titre} » :\n"
        f"- date : {_date_locale(date_heure)} (heure d'Antananarivo)\n"
        f"- salle : {salle}\n\n"
        f"Retrouvez vos ateliers ici :\n{get_settings().frontend_url}/espace/apprenant/ateliers\n",
    )
