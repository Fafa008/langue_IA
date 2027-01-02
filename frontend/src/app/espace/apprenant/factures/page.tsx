import type { Metadata } from "next";
import MesFacturesView from "@/components/apprenant/facturation/MesFacturesView";

export const metadata: Metadata = { title: "Mes factures – Digithèque" };

export default function MesFacturesPage() {
  return <MesFacturesView />;
}
