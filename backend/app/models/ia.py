"""Journal minimal des appels IA (RG-11).

Une ligne par appel, gratuit ou décompté, sans requête, sans réponse et sans jeton : seuls l'identifiant de
l'appel, l'apprenant, le module IA appelé, la date et le succès technique sont conservés.
"""

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.utilisateurs import Apprenant


class LogIA(Base):
    """Journal d'un appel IA (RG-11), minimal et sans contenu pédagogique."""

    __tablename__ = "log_ia"
    __table_args__ = (Index("ix_log_ia_apprenant_date", "id_apprenant", "date_log"),)

    id_log: Mapped[int] = mapped_column(primary_key=True)
    id_apprenant: Mapped[int] = mapped_column(ForeignKey("apprenant.id_user", ondelete="CASCADE"))
    module_ia: Mapped[str] = mapped_column(String(64))
    date_log: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    succes: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))

    apprenant: Mapped[Apprenant] = relationship()
