"use client";

import type { CSSProperties } from "react";
import { formatDateCourte } from "@/lib/date";
import {
  IDENTITE_CENTRE,
  STATUT_FACTURE_LABELS,
  formaterMontant,
  resteAPayer,
} from "@/lib/facturation";
import { nomApprenant } from "@/hooks/useAdminAnnuaire";
import type { StatutEcheance, StatutFacture } from "@/types/facturation";
import type { Formule } from "@/types/formule";
import type { FactureDetail } from "@/types/facturation";
import type { Utilisateur } from "@/types/utilisateur";

/* Document de facture A4, reproduisant la maquette PDF (794 × 1123 px, police Inter). */

const COULEUR_TEXTE = "#062f38";
const COULEUR_SECONDAIRE = "#52666b";
const COULEUR_ACCENT = "#043d49";
const COULEUR_BORDURE = "#d5e0e0";
const COULEUR_ENTETE_TABLE = "#edf5f5";

const STYLES_PASTILLE_STATUT: Record<StatutFacture, CSSProperties> = {
  EN_ATTENTE: { background: "#ffedcc", color: "#7a3e00" },
  PARTIELLEMENT_PAYEE: { background: "#ffedcc", color: "#7a3e00" },
  PAYEE: { background: "#dcfce7", color: "#166534" },
  ANNULEE: { background: "#e5e7eb", color: "#374151" },
};

/** Libellés de statut d'échéance tels qu'imprimés sur la maquette. */
const LIBELLES_ECHEANCE_DOCUMENT: Record<StatutEcheance, string> = {
  EN_ATTENTE: "À régler",
  PAYEE: "Payée",
  EN_RETARD: "En retard",
  ANNULEE: "Annulée",
};

const styleTable: CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: 13,
};

function styleEnteteTable(align: "left" | "right"): CSSProperties {
  return {
    textAlign: align,
    padding: 10,
    background: COULEUR_ENTETE_TABLE,
    fontSize: 12,
    color: COULEUR_SECONDAIRE,
    fontWeight: 700,
  };
}

function styleCelluleTable(align: "left" | "right", gras = false): CSSProperties {
  return {
    textAlign: align,
    padding: 10,
    borderBottom: `1px solid ${COULEUR_BORDURE}`,
    fontWeight: gras ? 700 : 400,
  };
}

function libelleTypeFacture(typeFacture: string): string {
  return typeFacture === "ABONNEMENT"
    ? "abonnement"
    : typeFacture.toLocaleLowerCase("fr").replace(/_/g, " ");
}

function libelleFormule(libelle: string): string {
  return libelle.toLocaleLowerCase("fr").startsWith("formule") ? libelle : `Formule ${libelle}`;
}

/** Champs d'abonnement utiles au document, communs aux vues admin et apprenant. */
export interface AbonnementDocument {
  dateDebut: string;
  dateFin: string;
  formule: Pick<Formule, "libelle">;
}

interface FactureA4Props {
  facture: FactureDetail;
  apprenant: Utilisateur | undefined;
  abonnement?: AbonnementDocument;
}

export default function FactureA4({ facture, apprenant, abonnement }: FactureA4Props) {
  const montant = (valeur: number) => formaterMontant(valeur, facture.devise);
  const nom = apprenant
    ? `${apprenant.prenom} ${apprenant.nom}`
    : nomApprenant(undefined, facture.idApprenant);

  const sousTotal = facture.montantTotal + facture.montantRemise;
  const pourcentageRemise = sousTotal > 0 ? Math.round((facture.montantRemise / sousTotal) * 100) : 0;
  const libelleRemise = facture.montantRemise > 0 ? `Remise (${pourcentageRemise} %)` : "Remise";
  const montantRemise =
    facture.montantRemise > 0 ? `− ${montant(facture.montantRemise)}` : montant(facture.montantRemise);

  const mentionFormule = abonnement?.formule.libelle
    ? libelleFormule(abonnement.formule.libelle)
    : facture.lignes[0]?.designation;

  const periode = abonnement
    ? `${formatDateCourte(abonnement.dateDebut)} – ${formatDateCourte(abonnement.dateFin)}`
    : null;

  const paiementsValides = (facture.paiements ?? []).filter((paiement) => paiement.statut === "VALIDE");
  const aPaiementSimule = (facture.paiements ?? []).some((paiement) => paiement.estSimule);

  const mentionDevise =
    facture.devise === "MGA" ? "Montants en ariary (MGA)." : `Montants en ${facture.devise}.`;
  const mentionBasDePage = aPaiementSimule
    ? "Document de démonstration : données fictives, paiements simulés."
    : "Document de facturation émis par Digithèque-Centre de langues.";

  return (
    <article
      className="facture-a4"
      aria-labelledby="titre-facture-a4"
      style={{
        width: 794,
        minHeight: 1123,
        boxSizing: "border-box",
        background: "#fff",
        color: COULEUR_TEXTE,
        fontFamily: "Inter, sans-serif",
        padding: 48,
        display: "flex",
        flexDirection: "column",
        gap: 20,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 24 }}>
        <div style={{ lineHeight: 1.6, fontSize: 13 }}>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{IDENTITE_CENTRE.nom}</div>
          <div>{IDENTITE_CENTRE.adresse}</div>
        </div>
        <div style={{ textAlign: "right", lineHeight: 1.7, fontSize: 13 }}>
          <h1
            id="titre-facture-a4"
            style={{
              fontSize: 28,
              lineHeight: "inherit",
              fontWeight: 700,
              color: "inherit",
              margin: 0,
            }}
          >
            FACTURE
          </h1>
          <div style={{ fontWeight: 700 }}>{facture.numeroFacture}</div>
          <span
            style={{
              display: "inline-block",
              padding: "3px 10px",
              borderRadius: 99,
              fontWeight: 700,
              ...STYLES_PASTILLE_STATUT[facture.statut],
            }}
          >
            {STATUT_FACTURE_LABELS[facture.statut]}
          </span>
        </div>
      </div>

      <div style={{ height: 3, background: COULEUR_ACCENT }} />

      <div style={{ display: "flex", justifyContent: "space-between", gap: 24 }}>
        <div style={{ lineHeight: 1.7, fontSize: 13 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: COULEUR_SECONDAIRE }}>FACTURÉ À</div>
          <div style={{ fontWeight: 700 }}>{nom}</div>
          <div>Apprenant · Abonnement #{facture.idAbonnement}</div>
          {mentionFormule && <div>{mentionFormule}</div>}
        </div>
        <div style={{ lineHeight: 1.7, fontSize: 13 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: COULEUR_SECONDAIRE }}>DÉTAILS</div>
          <div>Type : {libelleTypeFacture(facture.typeFacture)}</div>
          <div>Date d’émission : {formatDateCourte(facture.dateEmission)}</div>
          <div>Date d’échéance : {formatDateCourte(facture.dateEcheance)}</div>
          {periode && <div>Période : {periode}</div>}
        </div>
      </div>

      <table style={styleTable}>
        <thead>
          <tr>
            <th scope="col" style={styleEnteteTable("left")}>
              Désignation
            </th>
            <th scope="col" style={styleEnteteTable("right")}>
              Quantité
            </th>
            <th scope="col" style={styleEnteteTable("right")}>
              Prix unitaire
            </th>
            <th scope="col" style={styleEnteteTable("right")}>
              Montant
            </th>
          </tr>
        </thead>
        <tbody>
          {facture.lignes.length === 0 ? (
            <tr>
              <td style={styleCelluleTable("left")} colSpan={4}>
                Aucune ligne sur cette facture.
              </td>
            </tr>
          ) : (
            facture.lignes.map((ligne) => (
              <tr key={ligne.idLigne}>
                <td style={styleCelluleTable("left")}>{ligne.designation}</td>
                <td style={styleCelluleTable("right")}>{ligne.quantite}</td>
                <td style={styleCelluleTable("right")}>{montant(ligne.prixUnitaire)}</td>
                <td style={styleCelluleTable("right")}>{montant(ligne.montant)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <div style={{ alignSelf: "flex-end", width: 320, fontSize: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0" }}>
          <span>Sous-total</span>
          <span>{montant(sousTotal)}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0" }}>
          <span>{libelleRemise}</span>
          <span>{montantRemise}</span>
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            padding: "6px 0",
            fontWeight: 700,
            borderTop: `1px solid ${COULEUR_BORDURE}`,
          }}
        >
          <span>Montant total</span>
          <span>{montant(facture.montantTotal)}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0" }}>
          <span>Montant payé</span>
          <span>{montant(facture.montantPaye)}</span>
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontWeight: 700,
            fontSize: 17,
            background: COULEUR_ACCENT,
            color: "#fff",
            padding: "10px 12px",
            borderRadius: 8,
          }}
        >
          <span>Reste à payer</span>
          <span>{montant(resteAPayer(facture))}</span>
        </div>
      </div>

      {facture.echeances !== undefined && (
        <section aria-labelledby="titre-echeancier-a4">
          <h2
            id="titre-echeancier-a4"
            style={{ fontSize: 14, lineHeight: "inherit", fontWeight: 700, color: "inherit", margin: 0 }}
          >
            Échéancier
          </h2>
          <table style={styleTable}>
            <thead>
              <tr>
                <th scope="col" style={styleEnteteTable("left")}>
                  Date prévue
                </th>
                <th scope="col" style={styleEnteteTable("right")}>
                  Montant dû
                </th>
                <th scope="col" style={styleEnteteTable("right")}>
                  Statut
                </th>
              </tr>
            </thead>
            <tbody>
              {facture.echeances.length === 0 ? (
                <tr>
                  <td style={styleCelluleTable("left")} colSpan={3}>
                    Aucune échéance.
                  </td>
                </tr>
              ) : (
                facture.echeances.map((echeance) => (
                  <tr key={echeance.idEcheance}>
                    <td style={styleCelluleTable("left")}>{formatDateCourte(echeance.datePrevue)}</td>
                    <td style={styleCelluleTable("right")}>{montant(echeance.montantDu)}</td>
                    <td style={styleCelluleTable("right")}>
                      {LIBELLES_ECHEANCE_DOCUMENT[echeance.statut]}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      )}

      {facture.paiements !== undefined && (
        <section aria-labelledby="titre-paiements-a4">
          <h2
            id="titre-paiements-a4"
            style={{ fontSize: 14, lineHeight: "inherit", fontWeight: 700, color: "inherit", margin: 0 }}
          >
            Paiements validés
          </h2>
          <table style={styleTable}>
            <thead>
              <tr>
                <th scope="col" style={styleEnteteTable("left")}>
                  Date
                </th>
                <th scope="col" style={styleEnteteTable("left")}>
                  Mode
                </th>
                <th scope="col" style={styleEnteteTable("left")}>
                  Référence
                </th>
                <th scope="col" style={styleEnteteTable("right")}>
                  Montant
                </th>
              </tr>
            </thead>
            <tbody>
              {paiementsValides.length === 0 ? (
                <tr>
                  <td style={styleCelluleTable("left")} colSpan={4}>
                    Aucun paiement validé.
                  </td>
                </tr>
              ) : (
                paiementsValides.map((paiement) => (
                  <tr key={paiement.idPaiement}>
                    <td style={styleCelluleTable("left")}>{formatDateCourte(paiement.datePaiement)}</td>
                    <td style={styleCelluleTable("left")}>{paiement.modePaiement.libelle}</td>
                    <td style={styleCelluleTable("left")}>{paiement.reference}</td>
                    <td style={styleCelluleTable("right")}>{montant(paiement.montant)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      )}

      <div
        style={{
          marginTop: "auto",
          borderTop: `1px solid ${COULEUR_BORDURE}`,
          paddingTop: 12,
          fontSize: 11,
          color: COULEUR_SECONDAIRE,
          textAlign: "center",
        }}
      >
        <div>{mentionDevise} Chaque échéance bénéficie de 3 jours calendaires de grâce.</div>
        <div>{mentionBasDePage}</div>
      </div>
    </article>
  );
}
