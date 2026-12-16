"use client";
import { useEffect, useState } from "react";
import { aujourdhui, estJour } from "@/lib/calendrier";

interface FiltreDateProps {
  /** « 2026-12-14 », ou null : à partir d'aujourd'hui. */
  value: string | null;
  onChange: (jour: string | null) => void;
}

/**
 * Filtre par date. La saisie est gardée localement : pendant qu'une année est tapée (« 0002 »), la date est encore
 * incomplète et n'est pas appliquée.
 */
export default function FiltreDate({ value, onChange }: FiltreDateProps) {
  const [saisie, setSaisie] = useState(value ?? "");
  const min = aujourdhui();
  useEffect(() => setSaisie(value ?? ""), [value]);

  return (
    <label className="flex items-center gap-2 rounded-btn border border-border bg-surface px-4 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
      <span className="whitespace-nowrap text-content-secondary">Date :</span>
      <input
        type="date"
        aria-label="Filtrer par date"
        min={min}
        value={saisie}
        onChange={(e) => {
          const jour = e.target.value;
          setSaisie(jour);
          if (!jour) onChange(null);
          else if (estJour(jour) && jour >= min) onChange(jour);
        }}
        className="w-full bg-transparent py-3 text-body text-content focus:outline-none"
      />
    </label>
  );
}
