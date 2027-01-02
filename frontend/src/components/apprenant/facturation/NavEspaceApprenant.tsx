import Link from "next/link";
import { ROUTES } from "@/lib/routes";

type Onglet = "abonnement" | "factures";

const ONGLETS: { id: Onglet; label: string; href: string }[] = [
  { id: "abonnement", label: "Mon abonnement", href: ROUTES.apprenant.abonnement },
  { id: "factures", label: "Factures", href: ROUTES.apprenant.factures },
];

/** Navigation locale de l'espace facturation apprenant (maquette « Espace apprenant »). */
export default function NavEspaceApprenant({ actif }: { actif: Onglet }) {
  return (
    <nav aria-label="Espace apprenant" className="flex flex-wrap items-center gap-x-7 gap-y-2">
      <span className="text-small text-content-secondary">Espace apprenant</span>
      {ONGLETS.map((onglet) => {
        const actifOnglet = onglet.id === actif;
        return (
          <Link
            key={onglet.id}
            href={onglet.href}
            aria-current={actifOnglet ? "page" : undefined}
            className={`border-b-2 py-2 text-body font-semibold transition-colors ${
              actifOnglet
                ? "border-primary text-primary"
                : "border-transparent text-content hover:border-primary/40 hover:text-primary"
            }`}
          >
            {onglet.label}
          </Link>
        );
      })}
    </nav>
  );
}
