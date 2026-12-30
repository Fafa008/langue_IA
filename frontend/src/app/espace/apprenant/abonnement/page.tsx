import type { Metadata } from "next";
import MonAbonnementView from "@/components/apprenant/abonnement/MonAbonnementView";

export const metadata: Metadata = { title: "Mon abonnement – Digithèque" };

export default function MonAbonnementPage() {
  return <MonAbonnementView />;
}
