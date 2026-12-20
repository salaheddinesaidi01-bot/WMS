import * as React from "react";
import {
  Document,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import {
  DOCUMENT_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  type DocumentDetailDTO,
} from "@/lib/types/erp";
import { amountToFrenchWords } from "@/lib/french-words";

export interface CompanyPdfInfo {
  name: string;
  address: string;
  phone: string;
  email: string;
  logo: string | null;
  rc: string;
  nif: string;
  nis: string;
  ai: string;
  defaultCurrency: string;
}

// Helvetica ne gère pas les espaces fines insécables (\u202F) retournées par Intl fr-DZ.
function pdfMoney(amount: number, currency: string): string {
  const formatted = new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(Number.isFinite(amount) ? amount : 0)
    .replace(/[\u00A0\u202F]/g, " ");
  return `${formatted} ${currency}`;
}

function pdfQty(quantity: number): string {
  return new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  })
    .format(Number.isFinite(quantity) ? quantity : 0)
    .replace(/[\u00A0\u202F]/g, " ");
}

function pdfDate(iso: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
}

const styles = StyleSheet.create({
  page: {
    fontFamily: "Helvetica",
    fontSize: 9,
    color: "#0F172A",
    paddingTop: 32,
    paddingBottom: 46,
    paddingHorizontal: 34,
    backgroundColor: "#FFFFFF",
  },
  statusBannerDraft: {
    backgroundColor: "#FEF3C7",
    borderWidth: 1,
    borderColor: "#F59E0B",
    borderRadius: 3,
    paddingVertical: 4,
    paddingHorizontal: 8,
    marginBottom: 12,
    textAlign: "center",
    fontSize: 8.5,
    fontFamily: "Helvetica-Bold",
    color: "#92400E",
  },
  statusBannerCancelled: {
    backgroundColor: "#FEE2E2",
    borderWidth: 1,
    borderColor: "#DC2626",
    borderRadius: 3,
    paddingVertical: 4,
    paddingHorizontal: 8,
    marginBottom: 12,
    textAlign: "center",
    fontSize: 8.5,
    fontFamily: "Helvetica-Bold",
    color: "#991B1B",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    borderBottomWidth: 1.5,
    borderBottomColor: "#1E3A8A",
    paddingBottom: 13,
    marginBottom: 16,
  },
  brandBlock: {
    maxWidth: "56%",
  },
  logo: {
    width: 112,
    height: 44,
    objectFit: "contain",
    marginBottom: 6,
  },
  companyName: {
    fontSize: 15,
    fontFamily: "Helvetica-Bold",
    color: "#0F172A",
    marginBottom: 3,
  },
  companyLine: {
    fontSize: 8.2,
    color: "#475569",
    marginBottom: 1.5,
  },
  fiscalLine: {
    fontSize: 7.4,
    color: "#64748B",
    marginTop: 4,
  },
  docBox: {
    width: "41%",
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 4,
    padding: 10,
    alignItems: "flex-end",
  },
  docTitle: {
    fontSize: 13,
    fontFamily: "Helvetica-Bold",
    color: "#1E3A8A",
    marginBottom: 4,
    textAlign: "right",
  },
  docMeta: {
    fontSize: 8.4,
    color: "#334155",
    marginBottom: 2,
    textAlign: "right",
  },
  docMetaBold: {
    fontFamily: "Helvetica-Bold",
    color: "#0F172A",
  },
  clientBox: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 4,
    padding: 10,
    marginBottom: 16,
    backgroundColor: "#FFFFFF",
  },
  sectionLabel: {
    fontSize: 7.3,
    fontFamily: "Helvetica-Bold",
    color: "#64748B",
    textTransform: "uppercase",
    marginBottom: 4,
  },
  clientName: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    color: "#0F172A",
    marginBottom: 2,
  },
  table: {
    width: "100%",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 3,
    marginBottom: 14,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#1E293B",
    color: "#FFFFFF",
    paddingVertical: 6,
    paddingHorizontal: 7,
    fontSize: 7.8,
    fontFamily: "Helvetica-Bold",
  },
  tableRow: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
    paddingVertical: 5.5,
    paddingHorizontal: 7,
    fontSize: 8.2,
  },
  tableRowAlt: {
    backgroundColor: "#F8FAFC",
  },
  colIndex: { width: "5%", color: "#64748B" },
  colSku: { width: "14%", color: "#475569" },
  colDesig: { width: "38%" },
  colQty: { width: "13%", textAlign: "right" },
  colPrice: { width: "15%", textAlign: "right" },
  colTotal: { width: "15%", textAlign: "right", fontFamily: "Helvetica-Bold" },
  summaryWrap: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 14,
  },
  notesBox: {
    width: "54%",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 4,
    padding: 9,
    backgroundColor: "#F8FAFC",
  },
  totalsBox: {
    width: "43%",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 4,
    padding: 10,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 2.2,
    fontSize: 8.4,
  },
  totalRowFinal: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1.2,
    borderTopColor: "#1E3A8A",
    marginTop: 4,
    paddingTop: 5,
    fontSize: 10.5,
    fontFamily: "Helvetica-Bold",
    color: "#1E3A8A",
  },
  wordsBox: {
    marginTop: 12,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderLeftWidth: 3,
    borderLeftColor: "#1E3A8A",
    backgroundColor: "#F1F5F9",
  },
  wordsLabel: {
    fontSize: 7.5,
    color: "#475569",
    marginBottom: 2,
  },
  wordsText: {
    fontSize: 8.8,
    fontFamily: "Helvetica-BoldOblique",
    color: "#0F172A",
  },
  paymentsBox: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 4,
    padding: 8,
  },
  paymentLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7.8,
    color: "#334155",
    paddingVertical: 1.5,
  },
  signatureRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 26,
  },
  signatureBox: {
    width: "44%",
    borderTopWidth: 1,
    borderTopColor: "#94A3B8",
    paddingTop: 5,
    textAlign: "center",
    fontSize: 8,
    color: "#475569",
  },
  footer: {
    position: "absolute",
    bottom: 18,
    left: 34,
    right: 34,
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
    paddingTop: 6,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7.3,
    color: "#64748B",
  },
});

export function CommercialDocumentPdf({
  document: doc,
  company,
}: {
  document: DocumentDetailDTO;
  company: CompanyPdfInfo;
}) {
  const currency = company.defaultCurrency || "DZD";
  const isInvoice = doc.type === "INVOICE";
  const companyFiscal = [
    company.rc ? `RC : ${company.rc}` : null,
    company.nif ? `NIF : ${company.nif}` : null,
    company.nis ? `NIS : ${company.nis}` : null,
    company.ai ? `AI : ${company.ai}` : null,
  ]
    .filter(Boolean)
    .join("   |   ");

  const clientFiscal = [
    doc.client.rc ? `RC : ${doc.client.rc}` : null,
    doc.client.nif ? `NIF : ${doc.client.nif}` : null,
    doc.client.nis ? `NIS : ${doc.client.nis}` : null,
    doc.client.ai ? `AI : ${doc.client.ai}` : null,
  ]
    .filter(Boolean)
    .join("   |   ");

  const showLogo =
    company.logo && company.logo.startsWith("data:image/") ? company.logo : null;

  const amountWords = amountToFrenchWords(doc.totalTTC, currency);

  return (
    <Document
      title={`${isInvoice ? "Facture" : "BL"} ${doc.number}`}
      author={company.name}
    >
      <Page size="A4" style={styles.page}>
        {doc.status === "DRAFT" ? (
          <Text style={styles.statusBannerDraft}>
            BROUILLON — DOCUMENT PROVISOIRE SANS VALEUR COMPTABLE
          </Text>
        ) : doc.status === "CANCELLED" ? (
          <Text style={styles.statusBannerCancelled}>
            DOCUMENT ANNULÉ — NE PAS PRENDRE EN COMPTE
          </Text>
        ) : null}

        {/* En-tête entreprise & bloc document */}
        <View style={styles.header}>
          <View style={styles.brandBlock}>
            {showLogo ? (
              // eslint-disable-next-line jsx-a11y/alt-text
              <Image src={showLogo} style={styles.logo} />
            ) : null}
            <Text style={styles.companyName}>{company.name}</Text>
            {company.address ? (
              <Text style={styles.companyLine}>{company.address}</Text>
            ) : null}
            {company.phone || company.email ? (
              <Text style={styles.companyLine}>
                {[
                  company.phone ? `Tél : ${company.phone}` : null,
                  company.email || null,
                ]
                  .filter(Boolean)
                  .join("  |  ")}
              </Text>
            ) : null}
            {companyFiscal ? (
              <Text style={styles.fiscalLine}>{companyFiscal}</Text>
            ) : null}
          </View>

          <View style={styles.docBox}>
            <Text style={styles.docTitle}>
              {isInvoice ? "FACTURE" : "BON DE LIVRAISON"}
            </Text>
            <Text style={styles.docMeta}>
              N° : <Text style={styles.docMetaBold}>{doc.number}</Text>
            </Text>
            <Text style={styles.docMeta}>
              Date : <Text style={styles.docMetaBold}>{pdfDate(doc.date)}</Text>
            </Text>
            <Text style={styles.docMeta}>
              Statut :{" "}
              <Text style={styles.docMetaBold}>
                {DOCUMENT_STATUS_LABELS[doc.status]}
              </Text>
            </Text>
            {doc.sourceBlNumber ? (
              <Text style={styles.docMeta}>
                Réf. BL :{" "}
                <Text style={styles.docMetaBold}>{doc.sourceBlNumber}</Text>
              </Text>
            ) : null}
          </View>
        </View>

        {/* Encadré client */}
        <View style={styles.clientBox}>
          <Text style={styles.sectionLabel}>Client / Destinataire</Text>
          <Text style={styles.clientName}>{doc.client.name}</Text>
          {doc.client.address ? (
            <Text style={styles.companyLine}>{doc.client.address}</Text>
          ) : null}
          {doc.client.phone || doc.client.email ? (
            <Text style={styles.companyLine}>
              {[
                doc.client.phone ? `Tél : ${doc.client.phone}` : null,
                doc.client.email || null,
              ]
                .filter(Boolean)
                .join("  |  ")}
            </Text>
          ) : null}
          {clientFiscal ? (
            <Text style={styles.fiscalLine}>{clientFiscal}</Text>
          ) : null}
        </View>

        {/* Lignes articles */}
        <View style={styles.table}>
          <View style={styles.tableHeader} fixed>
            <Text style={styles.colIndex}>#</Text>
            <Text style={styles.colSku}>Réf.</Text>
            <Text style={styles.colDesig}>Désignation</Text>
            <Text style={styles.colQty}>Quantité</Text>
            <Text style={styles.colPrice}>P.U. HT</Text>
            <Text style={styles.colTotal}>Total HT</Text>
          </View>
          {doc.items.map((item, idx) => (
            <View
              key={item.id}
              wrap={false}
              style={
                idx % 2 === 1
                  ? [styles.tableRow, styles.tableRowAlt]
                  : styles.tableRow
              }
            >
              <Text style={styles.colIndex}>{idx + 1}</Text>
              <Text style={styles.colSku}>{item.productSku}</Text>
              <Text style={styles.colDesig}>{item.designation}</Text>
              <Text style={styles.colQty}>
                {pdfQty(item.quantity)} {item.productUnit}
              </Text>
              <Text style={styles.colPrice}>
                {pdfMoney(item.unitPrice, currency)}
              </Text>
              <Text style={styles.colTotal}>
                {pdfMoney(item.totalLine, currency)}
              </Text>
            </View>
          ))}
        </View>

        {/* Notes & Totaux */}
        <View style={styles.summaryWrap} wrap={false}>
          <View style={styles.notesBox}>
            <Text style={styles.sectionLabel}>Observations & règlement</Text>
            <Text style={styles.companyLine}>
              État du paiement : {PAYMENT_STATUS_LABELS[doc.paymentStatus]}
            </Text>
            {doc.notes ? (
              <Text style={[styles.companyLine, { marginTop: 4 }]}>
                {doc.notes}
              </Text>
            ) : null}
          </View>

          <View style={styles.totalsBox}>
            <View style={styles.totalRow}>
              <Text style={{ color: "#475569" }}>Total HT</Text>
              <Text>{pdfMoney(doc.subtotalHT, currency)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={{ color: "#475569" }}>TVA ({doc.vatRate} %)</Text>
              <Text>{pdfMoney(doc.vatAmount, currency)}</Text>
            </View>
            <View style={styles.totalRowFinal}>
              <Text>Total TTC</Text>
              <Text>{pdfMoney(doc.totalTTC, currency)}</Text>
            </View>
            {doc.amountPaid > 0 || doc.status === "VALIDATED" ? (
              <>
                <View style={[styles.totalRow, { marginTop: 5 }]}>
                  <Text style={{ color: "#047857" }}>Déjà réglé</Text>
                  <Text style={{ color: "#047857" }}>
                    {pdfMoney(doc.amountPaid, currency)}
                  </Text>
                </View>
                <View style={styles.totalRow}>
                  <Text style={{ fontFamily: "Helvetica-Bold" }}>
                    Reste à payer
                  </Text>
                  <Text style={{ fontFamily: "Helvetica-Bold" }}>
                    {pdfMoney(doc.remainingAmount, currency)}
                  </Text>
                </View>
              </>
            ) : null}
          </View>
        </View>

        {/* Montant TTC en toutes lettres (conformité facturation algérienne) */}
        <View style={styles.wordsBox} wrap={false}>
          <Text style={styles.wordsLabel}>
            {isInvoice
              ? "Arrêtée la présente facture à la somme TTC de :"
              : "Arrêté le présent bon de livraison à la somme TTC de :"}
          </Text>
          <Text style={styles.wordsText}>{amountWords}.</Text>
        </View>

        {/* Récapitulatif compact des versements perçus */}
        {doc.payments.length > 0 ? (
          <View style={styles.paymentsBox} wrap={false}>
            <Text style={styles.sectionLabel}>Règlements enregistrés</Text>
            {doc.payments.map((p) => (
              <View key={p.id} style={styles.paymentLine}>
                <Text>
                  {pdfDate(p.date)} — {PAYMENT_METHOD_LABELS[p.method]}
                  {p.note ? ` (${p.note})` : ""}
                </Text>
                <Text style={{ fontFamily: "Helvetica-Bold", color: "#047857" }}>
                  {pdfMoney(p.amount, currency)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Signatures */}
        <View style={styles.signatureRow} wrap={false}>
          <Text style={styles.signatureBox}>
            Cachet et signature de l&apos;entreprise
          </Text>
          <Text style={styles.signatureBox}>
            {isInvoice ? "Signature du client" : "Bon pour réception (Client)"}
          </Text>
        </View>

        {/* Pied de page avec pagination dynamique */}
        <View style={styles.footer} fixed>
          <Text>{company.name}</Text>
          <Text>
            {doc.number} — Édité le {pdfDate(new Date().toISOString())}
          </Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `Page ${pageNumber} / ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}
