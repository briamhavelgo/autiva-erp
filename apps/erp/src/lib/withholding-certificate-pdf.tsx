import React from "react";
import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { fmtDate, formatCedula, formatRnc } from "@/lib/format";

const styles = StyleSheet.create({
  page: { padding: 42, fontFamily: "Helvetica", fontSize: 10, color: "#111827" },
  title: { marginBottom: 4, fontFamily: "Helvetica-Bold", fontSize: 16, textAlign: "center" },
  subtitle: { marginBottom: 22, color: "#475569", fontSize: 9, textAlign: "center" },
  issuer: { marginBottom: 18, borderBottom: "1px solid #cbd5e1", paddingBottom: 12 },
  issuerName: { marginBottom: 3, fontFamily: "Helvetica-Bold", fontSize: 12 },
  grid: { flexDirection: "row", gap: 18 },
  column: { flexGrow: 1, flexBasis: 0 },
  section: { marginBottom: 14, border: "1px solid #cbd5e1", padding: 12 },
  sectionTitle: { marginBottom: 8, fontFamily: "Helvetica-Bold", fontSize: 10 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12, marginBottom: 5 },
  label: { color: "#475569" },
  value: { fontFamily: "Helvetica-Bold", textAlign: "right" },
  total: { marginTop: 5, borderTop: "1px solid #94a3b8", paddingTop: 7, fontSize: 11 },
  note: { marginTop: 16, color: "#475569", fontSize: 8, lineHeight: 1.4 },
  signature: { marginTop: 48, width: "45%", borderTop: "1px solid #111827", paddingTop: 6, textAlign: "center" }
});

function money(value: number, currency: "DOP" | "USD"): string {
  return new Intl.NumberFormat("es-DO", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

export type WithholdingCertificatePdfProps = {
  readonly certificateNumber: string;
  readonly generatedAt: Date;
  readonly dealer: {
    readonly name: string;
    readonly legalName: string | null;
    readonly documentType: "rnc" | "cedula";
    readonly document: string;
    readonly address: string | null;
  };
  readonly supplier: {
    readonly name: string;
    readonly documentType: 1 | 2 | null;
    readonly document: string | null;
  };
  readonly ncf: string;
  readonly paidAt: string;
  readonly currency: "DOP" | "USD";
  readonly exchangeRate: number;
  readonly amountPaid: number;
  readonly itbisRetained: number;
  readonly isrRetentionType: number | null;
  readonly isrRetained: number;
};

export function WithholdingCertificatePdf(props: WithholdingCertificatePdfProps) {
  const dealerDocument = props.dealer.documentType === "cedula"
    ? formatCedula(props.dealer.document)
    : formatRnc(props.dealer.document);
  const supplierDocument = props.supplier.document
    ? props.supplier.documentType === 2 ? formatCedula(props.supplier.document) : formatRnc(props.supplier.document)
    : "No aplica";
  const totalRetained = props.itbisRetained + props.isrRetained;

  return (
    <Document
      title={`Constancia de retención ${props.certificateNumber}`}
      author={props.dealer.name}
      creator="Autiva ERP"
      producer="Autiva ERP"
      creationDate={props.generatedAt}
      modificationDate={props.generatedAt}
    >
      <Page size="LETTER" style={styles.page}>
        <Text style={styles.title}>CONSTANCIA DE RETENCIONES PRACTICADAS</Text>
        <Text style={styles.subtitle}>Soporte del evento de pago registrado para el formato DGII 606</Text>

        <View style={styles.issuer}>
          <Text style={styles.issuerName}>{props.dealer.legalName ?? props.dealer.name}</Text>
          <Text>{props.dealer.documentType === "cedula" ? "Cédula" : "RNC"}: {dealerDocument}</Text>
          {props.dealer.address ? <Text>{props.dealer.address}</Text> : null}
        </View>

        <View style={styles.grid}>
          <View style={[styles.section, styles.column]}>
            <Text style={styles.sectionTitle}>Constancia</Text>
            <View style={styles.row}><Text style={styles.label}>Número</Text><Text style={styles.value}>{props.certificateNumber}</Text></View>
            <View style={styles.row}><Text style={styles.label}>Fecha de pago</Text><Text style={styles.value}>{fmtDate(props.paidAt)}</Text></View>
            <View style={styles.row}><Text style={styles.label}>NCF / e-NCF</Text><Text style={styles.value}>{props.ncf}</Text></View>
          </View>
          <View style={[styles.section, styles.column]}>
            <Text style={styles.sectionTitle}>Proveedor</Text>
            <View style={styles.row}><Text style={styles.label}>Nombre</Text><Text style={styles.value}>{props.supplier.name}</Text></View>
            <View style={styles.row}><Text style={styles.label}>Documento</Text><Text style={styles.value}>{supplierDocument}</Text></View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Detalle del pago y las retenciones</Text>
          <View style={styles.row}><Text style={styles.label}>Monto pagado</Text><Text style={styles.value}>{money(props.amountPaid, props.currency)}</Text></View>
          {props.currency === "USD" ? <View style={styles.row}><Text style={styles.label}>Tasa usada</Text><Text style={styles.value}>{props.exchangeRate.toFixed(6)} DOP/USD</Text></View> : null}
          <View style={styles.row}><Text style={styles.label}>ITBIS retenido</Text><Text style={styles.value}>{money(props.itbisRetained, props.currency)}</Text></View>
          <View style={styles.row}><Text style={styles.label}>ISR retenido{props.isrRetentionType ? ` · tipo ${props.isrRetentionType}` : ""}</Text><Text style={styles.value}>{money(props.isrRetained, props.currency)}</Text></View>
          <View style={[styles.row, styles.total]}><Text style={styles.value}>Total retenido</Text><Text style={styles.value}>{money(totalRetained, props.currency)}</Text></View>
        </View>

        <Text style={styles.note}>
          Esta constancia reproduce los importes del evento fiscal registrado en Autiva. Debe conservarse junto con el comprobante y el soporte de pago correspondiente.
        </Text>
        <View style={styles.signature}><Text>Firma y sello del agente de retención</Text></View>
      </Page>
    </Document>
  );
}
