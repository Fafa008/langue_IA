import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AdminFormuleForm from "@/components/admin/formules/AdminFormuleForm";

export const metadata: Metadata = { title: "Modifier la formule – Digithèque" };

function idDepuisUrl(valeur: string): number | null {
  if (!/^\d+$/.test(valeur)) return null;
  const id = Number(valeur);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export default function ModifierFormulePage({ params }: { params: { idFormule: string } }) {
  const idFormule = idDepuisUrl(params.idFormule);
  if (idFormule === null) notFound();
  return <AdminFormuleForm idFormule={idFormule} />;
}
