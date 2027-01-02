import type { Metadata } from "next";
import { Suspense } from "react";
import AdminAbonnementsView from "@/components/admin/abonnements/AdminAbonnementsView";

export const metadata: Metadata = { title: "Abonnements et formules – Digithèque" };

export default function AdminAbonnementsPage() {
  // Les filtres sont lus dans l'URL (useSearchParams), ce qui demande une frontière Suspense
  return (
    <Suspense>
      <AdminAbonnementsView />
    </Suspense>
  );
}
