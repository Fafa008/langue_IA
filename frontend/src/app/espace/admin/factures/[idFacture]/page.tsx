import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AdminFactureDetailView from "@/components/admin/factures/AdminFactureDetailView";

export const metadata: Metadata = { title: "Détail de la facture – Digithèque" };

function idDepuisUrl(valeur: string): number | null {
  if (!/^\d+$/.test(valeur)) return null;
  const id = Number(valeur);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export default function AdminFacturePage({ params }: { params: { idFacture: string } }) {
  const idFacture = idDepuisUrl(params.idFacture);
  if (idFacture === null) notFound();
  return <AdminFactureDetailView idFacture={idFacture} />;
}
