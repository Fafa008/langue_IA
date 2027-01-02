import type { Metadata } from "next";
import { notFound } from "next/navigation";
import FactureDetailView from "@/components/apprenant/facturation/FactureDetailView";

export const metadata: Metadata = { title: "Facture – Digithèque" };

function idDepuisUrl(valeur: string): number | null {
  if (!/^\d+$/.test(valeur)) return null;
  const id = Number(valeur);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export default function FacturePage({
  params,
  searchParams,
}: {
  params: { idFacture: string };
  searchParams?: { telecharger?: string | string[] };
}) {
  const idFacture = idDepuisUrl(params.idFacture);
  if (idFacture === null) notFound();
  const telecharger = searchParams?.telecharger === "1";
  return <FactureDetailView idFacture={idFacture} telecharger={telecharger} />;
}
