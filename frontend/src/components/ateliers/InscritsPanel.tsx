"use client";
import { Loader2, UsersRound } from "lucide-react";
import Alert from "@/components/ui/Alert";
import Avatar from "@/components/ui/Avatar";
import Badge from "@/components/ui/Badge";
import Select from "@/components/ui/Select";
import SidePanel from "@/components/ui/SidePanel";
import { useEnregistrerPresence, usePresencesAtelier } from "@/hooks/useAteliersFormateur";
import { getErrorMessage } from "@/lib/api-client";
import {
  formatDateHeureAtelier,
  formatJourAtelier,
  formatPlageHoraire,
  nomPersonne,
  STATUT_PRESENCE_LABELS,
  STATUTS_PRESENCE_SAISIE,
} from "@/lib/atelier";
import { pluriel } from "@/lib/format";
import type { Atelier, StatutPresence, StatutPresenceSaisi } from "@/types/atelier";

const OPTIONS = STATUTS_PRESENCE_SAISIE.map((statut) => ({ value: statut, label: STATUT_PRESENCE_LABELS[statut] }));

const TONS: Record<StatutPresence, "soft" | "medium" | "muted"> = {
  PRESENT: "soft",
  ABSENT: "muted",
  EXCUSE: "medium",
  NON_RENSEIGNE: "muted",
};

interface InscritsPanelProps {
  atelier: Atelier;
  onClose: () => void;
  /** Le formateur responsable peut saisir les présences ; administrateur en lecture seule sinon. */
  peutSaisir?: boolean;
}

/**
 * Participants confirmés (sans e-mail) avec leur présence (US65) : saisie pour le formateur responsable,
 * lecture seule pour l'administrateur.
 */
export default function InscritsPanel({ atelier, onClose, peutSaisir = false }: InscritsPanelProps) {
  const presences = usePresencesAtelier(atelier.idAtelier);
  const enregistrer = useEnregistrerPresence();

  const changerStatut = (idReservation: number, statutPresence: StatutPresenceSaisi) =>
    enregistrer.mutate({ idAtelier: atelier.idAtelier, idReservation, statutPresence });

  return (
    <SidePanel title="Inscrits" icon={UsersRound} onClose={onClose}>
      <p className="font-semibold text-content">{atelier.titre}</p>
      <p className="text-small text-content-secondary">
        {formatJourAtelier(atelier.dateHeure)} · {formatPlageHoraire(atelier.dateHeure, atelier.fin)} · {atelier.salle}
      </p>

      {enregistrer.isError && (
        <Alert className="mt-4">{getErrorMessage(enregistrer.error)}</Alert>
      )}

      {presences.isError ? (
        <Alert className="mt-4">{getErrorMessage(presences.error)}</Alert>
      ) : !presences.data ? (
        <div className="flex justify-center py-10 text-content-secondary">
          <Loader2 className="animate-spin" aria-label="Chargement des inscrits" />
        </div>
      ) : presences.data.length === 0 ? (
        <p className="mt-6 text-content-secondary">Aucune réservation confirmée pour cet atelier.</p>
      ) : (
        <>
          <p className="mt-6 text-small text-content-secondary">
            {pluriel(presences.data.length, "inscrit")} sur {atelier.capaciteMax} places
          </p>
          <ul className="mt-2 divide-y divide-border rounded-btn border border-border">
            {presences.data.map((p) => (
              <li key={p.idReservation} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <Avatar prenom={p.prenom} nom={p.nom} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-content">{nomPersonne(p)}</p>
                  {p.dateSaisiePresence && (
                    <p className="mt-0.5 text-small text-content-secondary">
                      Saisie le {formatDateHeureAtelier(p.dateSaisiePresence)}
                    </p>
                  )}
                </div>
                {peutSaisir ? (
                  <Select
                    aria-label={`Statut de présence de ${nomPersonne(p)}`}
                    value={p.statutPresence === "NON_RENSEIGNE" ? "" : p.statutPresence}
                    options={OPTIONS}
                    placeholder={STATUT_PRESENCE_LABELS.NON_RENSEIGNE}
                    disabled={enregistrer.isPending}
                    onChange={(e) => changerStatut(p.idReservation, e.target.value as StatutPresenceSaisi)}
                    className="w-36 py-2 text-small"
                  />
                ) : (
                  <Badge tone={TONS[p.statutPresence]}>{STATUT_PRESENCE_LABELS[p.statutPresence]}</Badge>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </SidePanel>
  );
}
