import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { QUOTE_PAYMENT_FORMS, estimatedQuoteTotal, sumQuoteCharges, type QuoteCharge, type QuotePaymentForm, type QuoteSnapshot } from "./lead-vehicle-quotes";

const styles = StyleSheet.create({
  page: { paddingHorizontal: 42, paddingTop: 30, paddingBottom: 62, fontFamily: "Helvetica", fontSize: 10, color: "#0f172a" },
  topRule: { height: 5, backgroundColor: "#0ea5e9", marginBottom: 10 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid #cbd5e1", paddingBottom: 10 },
  dealer: { fontSize: 17, fontFamily: "Helvetica-Bold" },
  eyebrow: { color: "#0369a1", fontSize: 9, fontFamily: "Helvetica-Bold", letterSpacing: 1.2 },
  title: { marginTop: 7, fontSize: 20, fontFamily: "Helvetica-Bold" },
  quoteNo: { marginTop: 4, fontSize: 12, fontFamily: "Helvetica-Bold", color: "#0369a1" },
  small: { fontSize: 9, color: "#475569", lineHeight: 1.4 },
  label: { color: "#64748b", fontSize: 8, fontFamily: "Helvetica-Bold", marginBottom: 4 },
  meta: { textAlign: "right", lineHeight: 1.5 },
  warning: { marginTop: 12, padding: 10, backgroundColor: "#f0f9ff", borderLeft: "3px solid #0ea5e9", color: "#075985", fontFamily: "Helvetica-Bold", fontSize: 9 },
  section: { marginTop: 12 },
  sectionTitle: { fontSize: 11, fontFamily: "Helvetica-Bold", borderBottom: "1px solid #cbd5e1", paddingBottom: 6, marginBottom: 10 },
  vehicleTitle: { fontSize: 16, fontFamily: "Helvetica-Bold", marginBottom: 5 },
  specs: { flexDirection: "row", flexWrap: "wrap" },
  spec: { width: "25%", paddingVertical: 4 },
  specValue: { fontFamily: "Helvetica-Bold" },
  priceRow: { marginTop: 12, borderTop: "1px solid #cbd5e1", paddingTop: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  price: { fontSize: 22, fontFamily: "Helvetica-Bold", color: "#0369a1" },
  conditions: { lineHeight: 1.5 },
  chargeRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3, borderBottom: "1px solid #e2e8f0" },
  chargeTotal: { flexDirection: "row", justifyContent: "space-between", paddingTop: 4, fontFamily: "Helvetica-Bold" },
  twoColumns: { marginTop: 12, flexDirection: "row", gap: 24 },
  column: { flex: 1 },
  columnWide: { flex: 2 },
  note: { marginTop: 8, color: "#475569", fontSize: 8.5, lineHeight: 1.4 },
  footer: { position: "absolute", bottom: 24, left: 42, right: 42, borderTop: "1px solid #cbd5e1", paddingTop: 8, color: "#64748b", fontSize: 8, lineHeight: 1.4 }
});

export type QuotePdfDealer = {
  legalName: string | null;
  rnc: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
};

export function QuotePdf({
  dealerName,
  customerName,
  vehicle,
  price,
  currency,
  conditions,
  validUntil,
  createdAt,
  charges = [],
  paymentForm = null,
  paymentDetails = null,
  quoteNo = null,
  dealer = null,
  customer = null,
  sellerName = null
}: {
  dealerName: string;
  customerName: string;
  vehicle: QuoteSnapshot;
  price: number;
  currency: "DOP" | "USD";
  conditions: string | null;
  validUntil: string;
  createdAt: string;
  charges?: QuoteCharge[];
  paymentForm?: QuotePaymentForm | null;
  paymentDetails?: string | null;
  quoteNo?: string | null;
  dealer?: QuotePdfDealer | null;
  customer?: { phone: string | null; email: string | null } | null;
  sellerName?: string | null;
}) {
  const format = (amount: number, code: "DOP" | "USD") => new Intl.NumberFormat("es-DO", { style: "currency", currency: code, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
  const money = format(price, currency);
  const chargeTotals = sumQuoteCharges(charges);
  const estimatedTotal = estimatedQuoteTotal(price, currency, charges);
  const date = (value: string) => new Intl.DateTimeFormat("es-DO", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${value.slice(0, 10)}T00:00:00.000Z`));
  const specs: [string, string][] = [
    ["Stock", vehicle.stock_no],
    ["VIN", vehicle.vin],
    ["Año", vehicle.year ? String(vehicle.year) : "—"],
    ["Color", vehicle.color ?? "—"],
    ["Millaje", `${vehicle.mileage.toLocaleString("es-DO")} km`],
    ["Motor", vehicle.engine ?? "—"],
    ["Transmisión", vehicle.transmission ?? "—"],
    ["Ubicación", vehicle.location ?? "—"]
  ];

  return (
    <Document title={`Cotización ${quoteNo ?? vehicle.stock_no}`} author={dealerName}>
      <Page size="LETTER" style={styles.page}>
        <View style={styles.topRule} />
        <View style={styles.header}>
          <View>
            <Text style={styles.dealer}>{dealerName}</Text>
            {dealer?.legalName && dealer.legalName !== dealerName ? <Text style={styles.small}>{dealer.legalName}</Text> : null}
            {dealer?.rnc ? <Text style={styles.small}>RNC: {dealer.rnc}</Text> : null}
            {dealer?.address ? <Text style={styles.small}>{dealer.address}</Text> : null}
            {dealer?.phone || dealer?.email ? <Text style={styles.small}>{[dealer.phone, dealer.email].filter(Boolean).join(" · ")}</Text> : null}
            <Text style={[styles.eyebrow, { marginTop: 8 }]}>PROPUESTA COMERCIAL</Text>
            <Text style={styles.title}>Cotización de vehículo</Text>
            {quoteNo ? <Text style={styles.quoteNo}>No. {quoteNo}</Text> : null}
          </View>
          <View style={styles.meta}>
            <Text style={styles.label}>PREPARADA PARA</Text>
            <Text>{customerName}</Text>
            {customer?.phone ? <Text>{customer.phone}</Text> : null}
            {customer?.email ? <Text>{customer.email}</Text> : null}
            {sellerName ? <Text style={{ marginTop: 8 }}>Atendido por: {sellerName}</Text> : null}
            <Text style={{ marginTop: sellerName ? 0 : 8 }}>Emitida: {date(createdAt)}</Text>
            <Text>Válida hasta: {date(validUntil)}</Text>
          </View>
        </View>
        <Text style={styles.warning}>COTIZACIÓN NO FISCAL · NO ES FACTURA · NO RESERVA EL VEHÍCULO</Text>
        <View style={styles.section} wrap={false}>
          <Text style={styles.sectionTitle}>Vehículo propuesto</Text>
          <Text style={styles.vehicleTitle}>{vehicle.year ?? ""} {vehicle.make} {vehicle.model}</Text>
          <View style={styles.specs}>
            {specs.map(([label, value]) => (
              <View key={label} style={styles.spec}>
                <Text style={styles.label}>{label.toUpperCase()}</Text>
                <Text style={styles.specValue}>{value}</Text>
              </View>
            ))}
          </View>
          {vehicle.description ? <Text style={{ marginTop: 8, lineHeight: 1.4 }}>{vehicle.description}</Text> : null}
          <View style={styles.priceRow}>
            <View><Text style={styles.label}>PRECIO COTIZADO</Text><Text>Moneda: {currency}</Text></View>
            <Text style={styles.price}>{money}</Text>
          </View>
        </View>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Cargos estimados</Text>
          {charges.length ? (
            <View>
              {charges.map((charge, index) => (
                <View key={`${charge.concept}-${index}`} style={styles.chargeRow}>
                  <Text>{charge.concept}</Text>
                  <Text>{format(charge.amount, charge.currency)}</Text>
                </View>
              ))}
              {chargeTotals.map(({ currency: code, total }) => (
                <View key={code} style={styles.chargeTotal}>
                  <Text>Total estimado de cargos ({code})</Text>
                  <Text>{format(total, code)}</Text>
                </View>
              ))}
              {estimatedTotal !== null ? (
                <View style={styles.chargeTotal}>
                  <Text>Precio más cargos estimados</Text>
                  <Text>{format(estimatedTotal, currency)}</Text>
                </View>
              ) : null}
            </View>
          ) : <Text>Sin cargos adicionales estimados.</Text>}
          <Text style={styles.note}>Los cargos son estimados: pueden variar y se confirman al formalizar la venta en el ERP.</Text>
        </View>
        <View style={styles.twoColumns}>
          <View style={styles.column}>
            <Text style={styles.sectionTitle}>Forma de pago</Text>
            <Text style={{ fontFamily: "Helvetica-Bold" }}>{paymentForm ? QUOTE_PAYMENT_FORMS[paymentForm] : "No especificada"}</Text>
            {paymentDetails ? <Text style={{ marginTop: 4, lineHeight: 1.4 }}>{paymentDetails}</Text> : null}
          </View>
          <View style={styles.columnWide}>
            <Text style={styles.sectionTitle}>Condiciones comerciales</Text>
            <Text style={styles.conditions}>{conditions || "Sin condiciones adicionales."}</Text>
          </View>
        </View>
        <Text style={styles.footer} fixed>
          La disponibilidad puede cambiar durante la vigencia. Esta propuesta no genera orden, cobro ni reserva; esas acciones solo se realizan al confirmar la operación en el ERP.
        </Text>
      </Page>
    </Document>
  );
}
