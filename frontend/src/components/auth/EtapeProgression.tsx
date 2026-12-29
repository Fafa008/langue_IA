import { Check } from "lucide-react";

const ETAPES = ["Inscription", "Récapitulatif", "Paiement"] as const;

interface EtapeProgressionProps {
  etape: 1 | 2 | 3;
}

/** Indicateur visuel et accessible des trois étapes du parcours d'inscription. */
export default function EtapeProgression({ etape }: EtapeProgressionProps) {
  return (
    <ol aria-label="Étapes de l'inscription" className="mb-6 flex items-start justify-between gap-1">
      {ETAPES.map((libelle, index) => {
        const numero = (index + 1) as 1 | 2 | 3;
        const courante = numero === etape;
        const terminee = numero < etape;
        return (
          <li
            key={libelle}
            aria-current={courante ? "step" : undefined}
            className="flex min-w-0 flex-1 flex-col items-center text-center"
          >
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-full border text-small font-semibold ${
                courante
                  ? "border-primary bg-primary text-white"
                  : terminee
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-surface text-content-secondary"
              }`}
              aria-hidden
            >
              {terminee ? <Check size={16} /> : numero}
            </span>
            <span
              className={`mt-1.5 text-[0.6875rem] font-medium leading-tight sm:text-small ${
                courante ? "text-primary" : "text-content-secondary"
              }`}
            >
              {libelle}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
