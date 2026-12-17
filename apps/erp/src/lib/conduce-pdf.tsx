import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import {
  CONDUCE_ACCESSORIES,
  CONDUCE_NOTICE,
  CONDUCE_OPERATIONS,
  CONDUCE_RISK_CLAUSE,
  type ConduceControlLine,
  type ConduceOperationKey
} from "@/lib/conduce-pdf-data";

const styles = StyleSheet.create({
  page: { padding: 36, fontFamily: "Helvetica", fontSize: 9, color: "#111827" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "2px solid #111827", paddingBottom: 8 },
  headerInfo: { flex: 1 },
  dealer: { fontSize: 13, fontFamily: "Helvetica-Bold" },
  small: { fontSize: 8, marginTop: 2 },
  logo: { width: 90, height: 45, objectFit: "contain" },
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 10 },
  title: { fontSize: 18, fontFamily: "Helvetica-Bold" },
  number: { fontSize: 10, fontFamily: "Helvetica-Bold", marginTop: 2 },
  dept: { fontSize: 8, fontFamily: "Helvetica-Bold", marginTop: 2 },
  dateBox: { width: 150, border: "1px solid #111827" },
  dateHead: { backgroundColor: "#111827", color: "#ffffff", textAlign: "center", fontSize: 8, fontFamily: "Helvetica-Bold", paddingVertical: 2 },
  dateRow: { flexDirection: "row" },
  dateCell: { flex: 1, textAlign: "center", paddingVertical: 3, fontSize: 8 },
  dateLabel: { flex: 1, textAlign: "center", fontSize: 7, color: "#64748b", paddingBottom: 2 },
  opsRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 10, paddingVertical: 5, borderTop: "1px solid #cbd5e1", borderBottom: "1px solid #cbd5e1" },
  op: { flexDirection: "row", alignItems: "center" },
  box: { width: 11, height: 11, border: "1px solid #111827", marginLeft: 5, alignItems: "center", justifyContent: "center" },
  boxMark: { fontSize: 9, fontFamily: "Helvetica-Bold", marginTop: -1 },
  fieldRow: { flexDirection: "row", marginTop: 6 },
  field: { flex: 1, paddingRight: 8 },
  label: { fontSize: 7, color: "#64748b", fontFamily: "Helvetica-Bold" },
  value: { fontSize: 9, fontFamily: "Helvetica-Bold", marginTop: 1, borderBottom: "1px solid #94a3b8", paddingBottom: 2, minHeight: 13 },
  section: { marginTop: 10, fontFamily: "Helvetica-Bold", fontSize: 9 },
  obs: { marginTop: 4, border: "1px solid #94a3b8", padding: 5, minHeight: 34 },
  controlGrid: { flexDirection: "row", flexWrap: "wrap", marginTop: 4 },
  controlItem: { width: "33.33%", marginBottom: 4, paddingRight: 6 },
  accHead: { flexDirection: "row", marginTop: 4 },
  accRow: { flexDirection: "row", paddingVertical: 3, borderBottom: "1px solid #e2e8f0" },
  accCol: { width: "50%", flexDirection: "row", alignItems: "center", paddingRight: 10 },
  accName: { flex: 1, fontSize: 8 },
  accMark: { width: 34, alignItems: "center" },
  accMarkHead: { width: 34, textAlign: "center", fontSize: 7, fontFamily: "Helvetica-Bold" },
  notice: { marginTop: 8, fontFamily: "Helvetica-Bold", fontSize: 8 },
  clause: { marginTop: 6, fontSize: 7.5, lineHeight: 1.35, textAlign: "justify" },
  signatures: { flexDirection: "row", justifyContent: "space-between", marginTop: 38 },
  signature: { width: "44%", borderTop: "1px solid #111827", paddingTop: 4, textAlign: "center", fontSize: 8 },
  footer: { position: "absolute", bottom: 18, left: 36, right: 36, textAlign: "center", fontSize: 7, color: "#64748b" }
});

export type ConducePdfProps = {
  dealer: { name: string; legalName: string | null; rnc: string | null; address: string | null; phone: string | null; logoUrl: string | null };
  conduceNo: string;
  date: { day: string; month: string; year: string } | null;
  markedOperation: ConduceOperationKey | null;
  customerName: string;
  customerPhone: string;
  /** Cédula o RNC y dirección del cliente; solo cuando el conduce viene de una venta. */
  customerDocument?: string;
  customerAddress?: string;
  /** Quien recibe según la entrega registrada; si falta se imprime el cliente. */
  receivedBy?: string | null;
  vehicle: { type: string; make: string; model: string; vin: string; year: string; color: string; engine: string; plate: string };
  observations: string;
  control: ConduceControlLine[];
  /** Datos del regreso cuando el conduce ya fue devuelto. */
  returnLines?: ConduceControlLine[];
  deliveredBy: string | null;
  voided: boolean;
  /** Taller, pintura o traslado interno: no hay cliente ni comprador, así que no se imprimen sus datos ni la cláusula de riesgos. */
  internalMove?: boolean;
};

function Box({ checked = false }: { checked?: boolean }) {
  return <View style={styles.box}>{checked ? <Text style={styles.boxMark}>X</Text> : null}</View>;
}

function Field({ label, value, flex = 1 }: { label: string; value: string; flex?: number }) {
  return (
    <View style={{ ...styles.field, flex }}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value || " "}</Text>
    </View>
  );
}

export function ConducePdf({ dealer, conduceNo, date, markedOperation, customerName, customerPhone, customerDocument = "", customerAddress = "", receivedBy = null, vehicle, observations, control, returnLines = [], deliveredBy, voided, internalMove = false }: ConducePdfProps) {
  return (
    <Document title={`Conduce ${conduceNo}`} author="Autiva">
      <Page size="LETTER" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.headerInfo}>
            <Text style={styles.dealer}>{dealer.legalName ?? dealer.name}</Text>
            <Text style={styles.small}>{dealer.rnc ? `RNC: ${dealer.rnc}` : ""}</Text>
            <Text style={styles.small}>{dealer.address ?? ""}</Text>
            <Text style={styles.small}>{dealer.phone ? `Teléfono: ${dealer.phone}` : ""}</Text>
          </View>
          {dealer.logoUrl ? <Image src={dealer.logoUrl} style={styles.logo} /> : null}
        </View>

        <View style={styles.titleRow}>
          <View>
            <Text style={styles.title}>CONDUCE</Text>
            <Text style={styles.number}>No. {conduceNo}</Text>
            <Text style={styles.dept}>DEPTO. VENTAS DE VEHÍCULOS</Text>
          </View>
          <View style={styles.dateBox}>
            <Text style={styles.dateHead}>FECHA</Text>
            <View style={styles.dateRow}>
              <Text style={styles.dateCell}>{date?.day ?? ""}</Text>
              <Text style={styles.dateCell}>{date?.month ?? ""}</Text>
              <Text style={styles.dateCell}>{date?.year ?? ""}</Text>
            </View>
            <View style={styles.dateRow}>
              <Text style={styles.dateLabel}>DÍA</Text>
              <Text style={styles.dateLabel}>MES</Text>
              <Text style={styles.dateLabel}>AÑO</Text>
            </View>
          </View>
        </View>

        <View style={styles.opsRow}>
          {CONDUCE_OPERATIONS.map((operation) => (
            <View key={operation.key} style={styles.op}>
              <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 8 }}>{operation.label}</Text>
              <Box checked={markedOperation === operation.key} />
            </View>
          ))}
        </View>

        {internalMove ? null : (
          <View style={styles.fieldRow}>
            <Field label="CLIENTE" value={customerName} flex={2} />
            <Field label="TELÉFONO" value={customerPhone} />
          </View>
        )}
        {!internalMove && (customerDocument || customerAddress) ? (
          <View style={styles.fieldRow}>
            <Field label="CÉDULA / RNC" value={customerDocument} />
            <Field label="DIRECCIÓN" value={customerAddress} flex={2} />
          </View>
        ) : null}

        <View style={styles.fieldRow}>
          <Field label="VEHÍCULO" value={vehicle.type} />
          <Field label="MARCA" value={vehicle.make} />
          <Field label="MODELO" value={vehicle.model} />
          <Field label="CHASIS" value={vehicle.vin} flex={1.6} />
        </View>
        <View style={styles.fieldRow}>
          <Field label="AÑO" value={vehicle.year} />
          <Field label="COLOR" value={vehicle.color} />
          <Field label="MOTOR" value={vehicle.engine} />
          <Field label="PLACA" value={vehicle.plate} />
        </View>

        <Text style={styles.section}>OBSERVACIONES</Text>
        <View style={styles.obs}><Text>{observations}</Text></View>

        <Text style={styles.section}>CONTROL DE SALIDA</Text>
        <View style={styles.controlGrid}>
          {control.map((line) => (
            <View key={line.label} style={styles.controlItem}>
              <Text style={styles.label}>{line.label.toUpperCase()}</Text>
              <Text style={{ fontSize: 9, marginTop: 1 }}>{line.value}</Text>
            </View>
          ))}
        </View>

        {returnLines.length > 0 ? (
          <>
            <Text style={styles.section}>REGRESO</Text>
            <View style={styles.controlGrid}>
              {returnLines.map((line) => (
                <View key={line.label} style={styles.controlItem}>
                  <Text style={styles.label}>{line.label.toUpperCase()}</Text>
                  <Text style={{ fontSize: 9, marginTop: 1 }}>{line.value}</Text>
                </View>
              ))}
            </View>
          </>
        ) : null}

        <Text style={styles.section}>ACCESORIOS</Text>
        <View style={styles.accHead}>
          {[0, 1].map((side) => (
            <View key={side} style={styles.accCol}>
              <Text style={{ flex: 1 }}> </Text>
              <Text style={styles.accMarkHead}>SÍ</Text>
              <Text style={styles.accMarkHead}>NO</Text>
            </View>
          ))}
        </View>
        {CONDUCE_ACCESSORIES.map(([left, right]) => (
          <View key={left} style={styles.accRow}>
            {[left, right].map((name) => (
              <View key={name} style={styles.accCol}>
                <Text style={styles.accName}>{name.toUpperCase()}</Text>
                <View style={styles.accMark}><Box /></View>
                <View style={styles.accMark}><Box /></View>
              </View>
            ))}
          </View>
        ))}

        {CONDUCE_NOTICE.map((line) => (
          <Text key={line} style={styles.notice}>{line}</Text>
        ))}
        {internalMove ? null : <Text style={styles.clause}>{CONDUCE_RISK_CLAUSE}</Text>}

        <View style={styles.signatures}>
          <View style={styles.signature}>
            <Text>Entregado por</Text>
            {deliveredBy ? <Text style={{ marginTop: 2 }}>{deliveredBy}</Text> : null}
          </View>
          <View style={styles.signature}>
            <Text>Recibido conforme por</Text>
            {receivedBy || customerName ? <Text style={{ marginTop: 2 }}>{receivedBy || customerName}</Text> : null}
          </View>
        </View>

        {voided ? <Text style={{ ...styles.footer, color: "#b91c1c", fontFamily: "Helvetica-Bold", fontSize: 9 }}>CONDUCE ANULADO — sin validez</Text> : <Text style={styles.footer}>Conduce No. {conduceNo}</Text>}
      </Page>
    </Document>
  );
}
