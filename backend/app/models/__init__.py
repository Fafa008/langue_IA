"""Tous les modèles, importés ici pour qu'Alembic et SQLAlchemy connaissent chaque table."""

from app.models.ateliers import Atelier, Presence, Reservation
from app.models.bilan import BilanSession
from app.models.chatbot import (
    ErreurRecurrenteChatbot,
    JournalChatbot,
    MessageChatbot,
    ProfilMemoireChatbot,
    QuotaChatbot,
    SessionMemoireChatbot,
)
from app.models.diagnostic import Reponse, TestDiagnostic
from app.models.enums import (
    Role,
    StatutAbonnement,
    StatutAtelier,
    StatutDiagnostic,
    StatutEcheance,
    StatutFacture,
    StatutPaiement,
    StatutParcours,
    StatutPresence,
    StatutReservation,
    StatutUtilisateur,
    TypeExercice,
)
from app.models.facturation import (
    Abonnement,
    CompteurFacture,
    Echeance,
    Facture,
    Formule,
    LigneFacture,
    ModePaiement,
    Paiement,
    Remise,
    abonnement_langue,
    formule_langue,
)
from app.models.ia import LogIA
from app.models.parcours import Exercice, Parcours, ParcoursExercice, ProgressionLecon
from app.models.pedagogie import Certification, Langue, Niveau, langue_niveau
from app.models.roles import Permission, RoleRBAC, role_permission
from app.models.utilisateurs import (
    Administrateur,
    Apprenant,
    Formateur,
    Utilisateur,
    apprenant_langue,
)

# Alias transitoire (US-N01) : la table `question` n'existe plus, le contrat IA garde `id_question` (T2).
Question = Exercice

__all__ = [
    "Abonnement",
    "Administrateur",
    "Apprenant",
    "Atelier",
    "BilanSession",
    "Certification",
    "CompteurFacture",
    "Echeance",
    "Facture",
    "Formateur",
    "Formule",
    "JournalChatbot",
    "Langue",
    "LigneFacture",
    "LogIA",
    "MessageChatbot",
    "ModePaiement",
    "Niveau",
    "ErreurRecurrenteChatbot",
    "Exercice",
    "Paiement",
    "Parcours",
    "ParcoursExercice",
    "Permission",
    "ProgressionLecon",
    "ProfilMemoireChatbot",
    "QuotaChatbot",
    "Remise",
    "SessionMemoireChatbot",
    "Question",
    "Reponse",
    "Presence",
    "Reservation",
    "Role",
    "RoleRBAC",
    "StatutAbonnement",
    "StatutAtelier",
    "StatutDiagnostic",
    "StatutEcheance",
    "StatutFacture",
    "StatutPaiement",
    "StatutParcours",
    "StatutPresence",
    "StatutReservation",
    "StatutUtilisateur",
    "TestDiagnostic",
    "TypeExercice",
    "Utilisateur",
    "abonnement_langue",
    "apprenant_langue",
    "formule_langue",
    "langue_niveau",
    "role_permission",
]
