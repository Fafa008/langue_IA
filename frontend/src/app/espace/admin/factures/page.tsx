import type { Metadata } from "next";
import { Suspense } from "react";
import AdminFacturesView from "@/components/admin/factures/AdminFacturesView";

export const metadata: Metadata = { title: "Facturation et paiements – Digithèque" };

export default function AdminFacturesPage() {
  // Les filtres sont lus dans l'URL (useSearchParams), ce qui demande une frontière Suspense
  return (
    <Suspense>
      <AdminFacturesView />
    </Suspense>
  );
}
