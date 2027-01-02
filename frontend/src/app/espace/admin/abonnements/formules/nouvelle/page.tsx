import type { Metadata } from "next";
import AdminFormuleForm from "@/components/admin/formules/AdminFormuleForm";

export const metadata: Metadata = { title: "Nouvelle formule – Digithèque" };

export default function NouvelleFormulePage() {
  return <AdminFormuleForm />;
}
