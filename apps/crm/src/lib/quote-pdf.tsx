import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { QuoteSnapshot } from "./lead-vehicle-quotes";

const styles = StyleSheet.create({
  page: { padding: 42, fontFamily: "Helvetica", fontSize: 10, color: "#0f172a" },
  topRule: { height: 5, backgroundColor: "#0ea5e9", marginBottom: 24 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid #cbd5e1", paddingBottom: 16 },
  dealer: { fontSize: 17, fontFamily: "Helvetica-Bold" },
  eyebrow: { color: "#0369a1", fontSize: 9, fontFamily: "Helvetica-Bold", letterSpacing: 1.2 },
  title: { marginTop: 7, fontSize: 20, fontFamily: "Helvetica-Bold" },
  label: { color: "#64748b", fontSize: 8, fontFamily: "Helvetica-Bold", marginBottom: 4 },
  meta: { textAlign: "right", lineHeight: 1.5 },
  warning: { marginTop: 18, padding: 10, backgroundColor: "#f0f9ff", borderLeft: "3px solid #0ea5e9", color: "#075985", fontFamily: "Helvetica-Bold", fontSize: 9 },
  section: { marginTop: 22 },
  sectionTitle: { fontSize: 11, fontFamily: "Helvetica-Bold", borderBottom: "1px solid #cbd5e1", paddingBottom: 6, marginBottom: 10 },
  vehicleTitle: { fontSize: 16, fontFamily: "Helvetica-Bold", marginBottom: 5 },
  specs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  spec: { width: "31%", paddingVertical: 6 },
  specValue: { fontFamily: "Helvetica-Bold" },
  priceRow: { marginTop: 18, borderTop: "1px solid #cbd5e1", paddingTop: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  price: { fontSize: 22, fontFamily: "Helvetica-Bold", color: "#0369a1" },
  conditions: { lineHeight: 1.5 },
  footer: { position: "absolute", bottom: 32, left: 42, right: 42, borderTop: "1px solid #cbd5e1", paddingTop: 8, color: "#64748b", fontSize: 8, lineHeight: 1.4 }
});

export function QuotePdf({
  dealerName,
  customerName,
  vehicle,
  price,
  currency,
  conditions,
  validUntil,
  createdAt
}: {
  dealerName: string;
  customerName: string;
  vehicle: QuoteSnapshot;
  price: number;
  currency: "DOP" | "USD";
  conditions: string | null;
  validUntil: string;
  createdAt: string;
}) {
  const money = new Intl.NumberFormat("es-DO", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(price);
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
    <Document title={`Cotización ${vehicle.stock_no}`} author={dealerName}>
      <Page size="LETTER" style={styles.page}>
        <View style={styles.topRule} />
        <View style={styles.header}>
          <View>
            <Text style={styles.dealer}>{dealerName}</Text>
            <Text style={styles.eyebrow}>PROPUESTA COMERCIAL</Text>
            <Text style={styles.title}>Cotización de vehículo</Text>
          </View>
          <View style={styles.meta}>
            <Text style={styles.label}>PREPARADA PARA</Text>
            <Text>{customerName}</Text>
            <Text style={{ marginTop: 8 }}>Emitida: {date(createdAt)}</Text>
            <Text>Válida hasta: {date(validUntil)}</Text>
          </View>
        </View>
        <Text style={styles.warning}>COTIZACIÓN NO FISCAL · NO ES FACTURA · NO RESERVA EL VEHÍCULO</Text>
        <View style={styles.section}>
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
          <Text style={styles.sectionTitle}>Condiciones comerciales</Text>
          <Text style={styles.conditions}>{conditions || "Sin condiciones adicionales."}</Text>
        </View>
        <Text style={styles.footer}>
          La disponibilidad puede cambiar durante la vigencia. Esta propuesta no genera orden, cobro ni reserva; esas acciones solo se realizan al confirmar la operación en el ERP.
        </Text>
      </Page>
    </Document>
  );
}
