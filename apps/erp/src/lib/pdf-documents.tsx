import { Document, Page, StyleSheet, Text, View, Image } from "@react-pdf/renderer";
import { ecfInvoiceTotalInDop } from "@/lib/ecf";
import { fmtDate, formatCedula, formatCurrencyLabel, formatPhoneList, formatRnc } from "@/lib/format";
import type { InvoiceBlock, PaymentCalendar } from "@/lib/cuadre-sections";

const styles = StyleSheet.create({
  page: { padding: 42, fontFamily: "Helvetica", fontSize: 9, color: "#111827" },
  header: { borderBottom: "2px solid #111827", paddingBottom: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  headerInfo: { flex: 1 },
  logoContainer: { width: 120, alignItems: "flex-end", justifyContent: "center" },
  logo: { width: 100, height: 50, objectFit: "contain" },
  dealer: { fontSize: 16, fontFamily: "Helvetica-Bold" },
  small: { fontSize: 8, marginTop: 3 },
  title: { marginTop: 16, textAlign: "center", fontSize: 13, fontFamily: "Helvetica-Bold" },
  centered: { textAlign: "center", marginTop: 4 },
  grid: { flexDirection: "row", justifyContent: "space-between", marginTop: 20 },
  half: { width: "48%" },
  label: { color: "#64748b", fontFamily: "Helvetica-Bold", marginBottom: 2 },
  table: { marginTop: 18 },
  row: { flexDirection: "row", borderBottom: "1px solid #cbd5e1", paddingVertical: 6 },
  headerRow: { borderBottom: "1px solid #0f172a", fontFamily: "Helvetica-Bold" },
  description: { width: "42%" },
  qty: { width: "10%", textAlign: "center" },
  amount: { width: "16%", textAlign: "right" },
  totals: { marginTop: 18, marginLeft: "52%" },
  totalRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
  grandTotal: { borderTop: "1px solid #64748b", paddingTop: 5, marginTop: 5, fontFamily: "Helvetica-Bold", fontSize: 11 },
  paragraph: { marginTop: 10 },
  sectionTitle: { marginTop: 15, fontFamily: "Helvetica-Bold", fontSize: 10 },
  listItem: { marginTop: 4, marginLeft: 12 },
  signatures: { flexDirection: "row", justifyContent: "space-between", marginTop: 52 },
  signature: { width: "43%", textAlign: "center", borderTop: "1px solid #111827", paddingTop: 6 },
  draftBanner: { borderWidth: 1, borderColor: "#b91c1c", backgroundColor: "#fef2f2", padding: 6, marginTop: 8 },
  draftText: { color: "#b91c1c", textAlign: "center", fontFamily: "Helvetica-Bold", fontSize: 9 },
  modelFooter: { position: "absolute", bottom: 20, left: 42, right: 42, textAlign: "center", fontSize: 7, color: "#64748b" }
});

/** Modelo aprobado con el que se emite el documento; queda impreso en cada página. */
export type DocumentModelInfo = { label: string; versionNo: number; effectiveFrom: string };

function ModelFooter({ model }: { model?: DocumentModelInfo | null }) {
  if (!model) return null;
  return <Text fixed style={styles.modelFooter}>Modelo: {model.label} · versión {model.versionNo} · vigente desde {model.effectiveFrom}</Text>;
}

type Dealer = { name: string; legalName: string | null; rnc: string | null; documentType?: "rnc" | "cedula"; document?: string; address: string | null; phone?: string | null; email?: string | null; logoUrl?: string | null };

function DealerHeader({ dealer }: { dealer: Dealer }) {
  return (
    <View style={styles.header}>
      <View style={styles.headerInfo}>
        <Text style={styles.dealer}>{dealer.name}</Text>
        <Text style={styles.small}>{dealer.legalName ?? ""}{dealer.document ? ` · ${dealer.documentType === "cedula" ? "Cédula" : "RNC"} ${dealer.documentType === "cedula" ? formatCedula(dealer.document) : formatRnc(dealer.document)}` : dealer.rnc ? ` · RNC ${formatRnc(dealer.rnc)}` : ""}</Text>
        <Text style={styles.small}>{dealer.address ?? ""}{dealer.phone ? ` · ${formatPhoneList(dealer.phone)}` : ""}</Text>
        {dealer.email ? <Text style={styles.small}>{dealer.email}</Text> : null}
      </View>
      {dealer.logoUrl ? (
        <View style={styles.logoContainer}>
          <Image src={dealer.logoUrl} style={styles.logo} />
        </View>
      ) : null}
    </View>
  );
}

function DraftBanner({ label }: { label?: string | null }) {
  if (!label) return null;
  return <View style={styles.draftBanner}><Text style={styles.draftText}>{label}</Text></View>;
}

function money(value: number | null | undefined, currency: string): string {
  if (value == null) return "-";
  return new Intl.NumberFormat("es-DO", { style: "currency", currency: currency === "USD" ? "USD" : "DOP", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

export type InvoicePdfProps = {
  dealer: Dealer;
  title: string;
  ncfType: string;
  invoiceNo: string;
  ncf: string;
  issueDate: string;
  customerName: string;
  customerDoc: string | null;
  customerAddress: string | null;
  customerPhone: string | null;
  currency: string;
  exchangeRate: number | null;
  /** Fecha y fuente de la tasa congelada en la factura; nulas en facturas anteriores a esos datos. */
  exchangeRateDate?: string | null;
  exchangeRateSource?: string | null;
  lines: Array<{ description: string; qty: number; unitPrice: number; itbis: number; itbisRate: number; isExempt: boolean; amount: number }>;
  subtotal: number;
  itbis: number;
  total: number;
  order: { downPayment: number | null; financed: number | null; financingInstitution: string | null } | null;
  dueDate: string | null;
  paymentCondition: string | null;
  paymentMethod: string | null;
  bankOriginDestination: string | null;
  salesperson: string | null;
  notes: string | null;
  tradeIn?: { amount: number; vehicleLabel: string | null } | null;
  ecf: { qrDataUrl: string; securityCode: string | null; trackId: string | null; encf: string } | null;
};

export function InvoicePdf({ dealer, title, ncfType, invoiceNo, ncf, issueDate, customerName, customerDoc, customerAddress, customerPhone, currency, exchangeRate, exchangeRateDate, exchangeRateSource, lines, subtotal, itbis, total, order, dueDate, paymentCondition, paymentMethod, bankOriginDestination, salesperson, notes, tradeIn, ecf }: InvoicePdfProps) {
  return (
    <Document title={`${customerName} ${invoiceNo}`} author="Autiva">
      <Page size="LETTER" style={styles.page}>
        <DealerHeader dealer={dealer} />
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.centered}>Tipo: {ncfType} · NCF: {ncf}</Text>
        <Text style={styles.centered}>Moneda: {formatCurrencyLabel(currency)}</Text>
        {currency === "USD" && exchangeRate && exchangeRate > 0 ? (
          <Text style={styles.centered}>Tasa fiscal: {exchangeRate.toFixed(6)} DOP/USD · Total equivalente: {money(ecfInvoiceTotalInDop(lines, currency, exchangeRate), "DOP")}</Text>
        ) : null}
        {currency === "USD" && exchangeRate && exchangeRate > 0 ? (
          <Text style={styles.centered}>Fecha de la tasa: {exchangeRateDate ?? "no registrada"} · Fuente: {exchangeRateSource ?? "no registrada"}</Text>
        ) : null}
        <View style={styles.grid}>
          <View style={styles.half}>
            <Text style={styles.label}>Factura</Text><Text>{invoiceNo}</Text>
            <Text style={[styles.label, { marginTop: 8 }]}>Fecha de emisión</Text><Text>{issueDate}</Text>
          </View>
          <View style={[styles.half, { textAlign: "right" }]}>
            <Text style={styles.label}>Cliente</Text><Text>{customerName}</Text>
            {customerDoc ? <Text>{customerDoc}</Text> : null}
            {customerAddress ? <Text>{customerAddress}</Text> : null}
            {customerPhone ? <Text>{formatPhoneList(customerPhone)}</Text> : null}
            {salesperson ? <Text style={{ marginTop: 4 }}>Vendedor: {salesperson}</Text> : null}
          </View>
        </View>
        <View style={styles.table}>
          <View style={[styles.row, styles.headerRow]}><Text style={styles.description}>Descripción</Text><Text style={styles.qty}>Cant.</Text><Text style={styles.amount}>Precio</Text><Text style={styles.amount}>ITBIS</Text><Text style={styles.amount}>Total</Text></View>
          {lines.map((line, index) => <View key={`${line.description}-${index}`} style={styles.row}><Text style={styles.description}>{line.description}</Text><Text style={styles.qty}>{line.qty}</Text><Text style={styles.amount}>{money(line.unitPrice, currency)}</Text><Text style={styles.amount}>{line.isExempt ? `Exento ${money(line.itbis, currency)}` : `${line.itbisRate}% ${money(line.itbis, currency)}`}</Text><Text style={styles.amount}>{money(line.amount + line.itbis, currency)}</Text></View>)}
        </View>
        <View style={styles.grid}>
          <View style={styles.half}>
            <View style={styles.totalRow}><Text>CONDICIÓN</Text><Text>{paymentCondition === "credit" ? "CRÉDITO" : "CONTADO"}</Text></View>
            <View style={styles.totalRow}><Text>MÉTODO</Text><Text>{paymentMethod ?? "-"}</Text></View>
            {bankOriginDestination ? <View style={styles.totalRow}><Text>BANCO</Text><Text>{bankOriginDestination}</Text></View> : null}
            {paymentCondition === "credit" && order ? <><View style={styles.totalRow}><Text>INICIAL</Text><Text>{money(order.downPayment, currency)}</Text></View><View style={styles.totalRow}><Text>MONTO A FINANCIAR</Text><Text>{money(order.financed, currency)}</Text></View><View style={styles.totalRow}><Text>INSTITUCIÓN</Text><Text>{order.financingInstitution ?? "-"}</Text></View></> : null}
            {tradeIn && tradeIn.amount > 0 ? (
              <>
                <View style={styles.totalRow}><Text>PERMUTA</Text><Text>{money(tradeIn.amount, currency)}</Text></View>
                {tradeIn.vehicleLabel ? <Text style={styles.small}>Unidad recibida: {tradeIn.vehicleLabel}</Text> : null}
              </>
            ) : null}
            <View style={styles.totalRow}><Text>VENCIMIENTO</Text><Text>{dueDate ?? "-"}</Text></View>
          </View>
          <View style={[styles.half, { textAlign: "right" }]}><View style={styles.totalRow}><Text>SubTotal</Text><Text>{money(subtotal, currency)}</Text></View><View style={styles.totalRow}><Text>ITBIS</Text><Text>{money(itbis, currency)}</Text></View><View style={[styles.totalRow, styles.grandTotal]}><Text>Total</Text><Text>{money(total, currency)}</Text></View></View>
        </View>
        {notes ? <Text style={{ marginTop: 16, borderTop: "1px solid #cbd5e1", paddingTop: 6 }}>Notas: {notes}</Text> : null}
        {ecf ? (
          <View style={[styles.grid, { borderTop: "1px solid #cbd5e1", paddingTop: 10 }]}>
            <Image src={ecf.qrDataUrl} style={{ width: 82, height: 82 }} />
            <View style={{ width: "72%" }}>
              <Text style={{ fontFamily: "Helvetica-Bold" }}>COMPROBANTE FISCAL ELECTRÓNICO (e-CF)</Text>
              <Text style={styles.small}>e-NCF: {ecf.encf}</Text>
              {ecf.securityCode ? <Text style={styles.small}>Código de seguridad: {ecf.securityCode}</Text> : null}
              {ecf.trackId ? <Text style={styles.small}>Track ID: {ecf.trackId}</Text> : null}
              <Text style={styles.small}>El código QR y sus importes de consulta se expresan en DOP.</Text>
            </View>
          </View>
        ) : null}
      </Page>
    </Document>
  );
}

export type ContractPdfProps = {
  dealer: Dealer;
  orderNo: string;
  date: string;
  customer: { fullName: string; document: string; address: string | null };
  vehicle: { make: string; model: string; year: number | null; vin: string; stockNo: string; color: string | null; mileage: number };
  price: string;
  currency: string;
  downPayment: string;
  bankFinanced: string;
  term: number;
  rate: number;
  dealerFinanced: string;
  dealerTerm: number;
  dealerRate: number;
  /** Tramos de financiamiento de la venta; si existen, reemplazan las líneas de banco y dealer. */
  financingLegs?: Array<{ label: string; amount: string; term: number; rate: number }>;
  fees: Array<{ label: string; amount: string }>;
  nonChargeableFees?: Array<{ label: string; amount: string; modeLabel: string }>;
  financingInstitution: string | null;
  salesperson: string | null;
  total?: string | null;
  /** Valor de la permuta aplicada, ya formateado; null si la venta no tiene permuta. */
  tradeIn?: string | null;
  /** Gastos de cierre por tramo; van aparte del precio y no suman al total comercial. */
  closingCharges?: Array<{ label: string; amount: string; modeLabel: string }>;
  model?: DocumentModelInfo | null;
  taxNote?: string | null;
  draftLabel?: string | null;
};

export function ContractPdf({ dealer, orderNo, date, customer, vehicle, price, currency, downPayment, bankFinanced, term, rate, dealerFinanced, dealerTerm, dealerRate, financingLegs = [], fees, nonChargeableFees = [], financingInstitution, salesperson, total = null, tradeIn = null, closingCharges = [], model = null, taxNote = "Los importes se expresan en la moneda indicada; el desglose fiscal se emite en la factura.", draftLabel = null }: ContractPdfProps) {
  return (
    <Document title={`${customer.fullName} CONTRATO ${orderNo}`} author="Autiva">
      <Page size="LETTER" style={styles.page}>
        <DealerHeader dealer={dealer} />
        <DraftBanner label={draftLabel} />
        <Text style={styles.title}>CONTRATO DE COMPRAVENTA DE VEHÍCULO</Text>
        <Text style={styles.centered}>Orden No. {orderNo} · {date}</Text>
        <Text style={styles.paragraph}>Entre {dealer.name} ("EL VENDEDOR") y {customer.fullName}, {customer.document} ("EL COMPRADOR"), se celebra este contrato:</Text>
        <Text style={styles.sectionTitle}>PRIMERO — OBJETO</Text>
        <Text style={styles.paragraph}>El VENDEDOR vende al COMPRADOR el siguiente vehículo:</Text>
        <Text style={styles.listItem}>• Marca/Modelo: {vehicle.make} {vehicle.model} {vehicle.year ?? ""}</Text>
        <Text style={styles.listItem}>• VIN: {vehicle.vin} · Stock: {vehicle.stockNo}</Text>
        <Text style={styles.listItem}>• Color: {vehicle.color ?? "-"} · Millaje: {vehicle.mileage.toLocaleString("es-DO")} km</Text>
        <Text style={styles.sectionTitle}>SEGUNDO — PRECIO Y FORMA DE PAGO</Text>
        <Text style={styles.paragraph}>El precio de venta del vehículo es de {price} ({currency}).{fees.length > 0 ? " Adicionalmente, el COMPRADOR asume los siguientes cargos cobrables:" : ""}</Text>
        {fees.map((fee) => <Text key={fee.label} style={styles.listItem}>• {fee.label}: {fee.amount}</Text>)}
        {nonChargeableFees.length > 0 ? <Text style={styles.small}>Conceptos no cobrables (solo informativos; no suman al precio): {nonChargeableFees.map((fee) => `${fee.label} ${fee.amount} (${fee.modeLabel})`).join(" · ")}</Text> : null}
        <Text style={styles.paragraph}>La forma de pago es la siguiente:</Text>
        <Text style={styles.listItem}>• Cuota inicial: {downPayment}</Text>
        {tradeIn ? <Text style={styles.listItem}>• Vehículo recibido en permuta (valor aplicado): {tradeIn}</Text> : null}
        {financingLegs.length > 0 ? financingLegs.map((leg, index) => (
          <Text key={`${index}-${leg.label}`} style={styles.listItem}>• {leg.label}: {leg.amount}{leg.term > 0 ? ` · Plazo: ${leg.term} meses · Tasa anual: ${leg.rate}%` : ""}</Text>
        )) : null}
        {financingLegs.length === 0 && term > 0 ? <Text style={styles.listItem}>• Financiamiento bancario: {bankFinanced}{financingInstitution ? ` · ${financingInstitution}` : ""}</Text> : null}
        {financingLegs.length === 0 && term > 0 ? <Text style={styles.listItem}>• Plazo banco: {term} meses · Tasa anual: {rate}%</Text> : null}
        {financingLegs.length === 0 && dealerTerm > 0 ? <Text style={styles.listItem}>• Financiamiento directo del dealer: {dealerFinanced}</Text> : null}
        {financingLegs.length === 0 && dealerTerm > 0 ? <Text style={styles.listItem}>• Plazo dealer: {dealerTerm} meses · Tasa anual: {dealerRate}%</Text> : null}
        {total ? <Text style={styles.paragraph}>Total comercial: {total}.</Text> : null}
        {closingCharges.length > 0 ? <Text style={styles.paragraph}>Gastos de cierre (aparte del precio; no suman al total comercial):</Text> : null}
        {closingCharges.map((charge, index) => <Text key={`${index}-${charge.label}`} style={styles.listItem}>• {charge.label}: {charge.amount} ({charge.modeLabel})</Text>)}
        <Text style={styles.small}>{taxNote}</Text>
        <Text style={styles.sectionTitle}>TERCERO — ENTREGA</Text>
        <Text style={styles.paragraph}>El VENDEDOR entregará el vehículo libre de gravámenes y en el estado en que se encuentra. El COMPRADOR declara haberlo inspeccionado y acepta su estado.</Text>
        <Text style={styles.sectionTitle}>CUARTO — ACEPTACIÓN</Text>
        <Text style={styles.paragraph}>Las partes aceptan el presente contrato en todas sus partes.</Text>
        <View style={styles.signatures}><View style={styles.signature}><Text>EL VENDEDOR</Text><Text>{salesperson ?? ""}</Text></View><View style={styles.signature}><Text>EL COMPRADOR</Text><Text>{customer.fullName}</Text></View></View>
        <ModelFooter model={model} />
      </Page>
    </Document>
  );
}

export type CuadrePdfProps = {
  dealer: Dealer;
  orderNo: string;
  date: string;
  customer: { fullName: string; document: string };
  vehicle: { make: string; model: string; year: number | null; vin: string; stockNo: string };
  currency: string;
  price: number;
  downPayment: number;
  bankFinanced: number;
  dealerFinanced: number;
  financingLegs?: Array<{ label: string; amount: number }>;
  /** Gastos de cierre por tramo; van aparte del precio y no suman al total comercial. */
  closingCharges?: Array<{ label: string; amount: number; modeLabel: string }>;
  /** Valor de la permuta aplicada; 0 si la venta no tiene permuta. */
  tradeIn?: number;
  model?: DocumentModelInfo | null;
  /** Bloque FACTURA del modelo del negocio: avance a compra, financiamiento y monto de la factura. */
  invoiceBlock?: InvoiceBlock | null;
  /** Calendario de pagos de los financiamientos adicionales (fecha, monto y financiera). */
  paymentCalendars?: PaymentCalendar[];
  fees: Array<{ label: string; amount: string; modeLabel: string }>;
  total: number;
  notes?: string | null;
  taxNote?: string | null;
  draftLabel?: string | null;
};

export function CuadrePdf({ dealer, orderNo, date, customer, vehicle, currency, price, downPayment, bankFinanced, dealerFinanced, financingLegs = [], closingCharges = [], tradeIn = 0, model = null, invoiceBlock = null, paymentCalendars = [], fees, total, notes, taxNote = "Los importes se expresan en la moneda indicada; el desglose fiscal se emite en la factura.", draftLabel = null }: CuadrePdfProps) {
  return (
    <Document title={`${customer.fullName} CUADRE ${orderNo}`} author="Autiva">
      <Page size="LETTER" style={styles.page}>
        <DealerHeader dealer={dealer} />
        <DraftBanner label={draftLabel} />
        <Text style={styles.title}>CUADRE DE OPERACIÓN</Text>
        <Text style={styles.centered}>Orden No. {orderNo} · {date}</Text>
        <View style={styles.grid}>
          <View style={styles.half}>
            <Text style={styles.label}>Cliente</Text><Text>{customer.fullName}</Text>
            {customer.document ? <Text>{customer.document}</Text> : null}
          </View>
          <View style={[styles.half, { textAlign: "right" }]}>
            <Text style={styles.label}>Vehículo</Text><Text>{vehicle.make} {vehicle.model} {vehicle.year ?? ""}</Text>
            <Text>VIN: {vehicle.vin} · Stock: {vehicle.stockNo}</Text>
          </View>
        </View>
        <View style={styles.table}>
          <View style={[styles.row, styles.headerRow]}><Text style={styles.description}>Concepto</Text><Text style={styles.amount}>Importe</Text><Text style={styles.amount}>Modo</Text></View>
          <View style={styles.row}><Text style={styles.description}>Precio de venta</Text><Text style={styles.amount}>{money(price, currency)}</Text><Text style={styles.amount}>Cobrable</Text></View>
          {fees.map((fee) => <View key={`${fee.label}-${fee.modeLabel}`} style={styles.row}><Text style={styles.description}>{fee.label}</Text><Text style={styles.amount}>{fee.amount}</Text><Text style={styles.amount}>{fee.modeLabel}</Text></View>)}
        </View>
        <View style={styles.totals}>
          <View style={styles.totalRow}><Text>Cuota inicial</Text><Text>{money(downPayment, currency)}</Text></View>
          {tradeIn > 0 ? <View style={styles.totalRow}><Text>Permuta (vehículo recibido)</Text><Text>{money(tradeIn, currency)}</Text></View> : null}
          {financingLegs.length > 0
            ? financingLegs.map((leg, index) => <View key={`${index}-${leg.label}`} style={styles.totalRow}><Text>{leg.label}</Text><Text>{money(leg.amount, currency)}</Text></View>)
            : <>
                <View style={styles.totalRow}><Text>Financiamiento bancario</Text><Text>{money(bankFinanced, currency)}</Text></View>
                <View style={styles.totalRow}><Text>Financiamiento dealer</Text><Text>{money(dealerFinanced, currency)}</Text></View>
              </>}
          <View style={[styles.totalRow, styles.grandTotal]}><Text>Total comercial</Text><Text>{money(total, currency)}</Text></View>
        </View>
        {closingCharges.length > 0 ? (
          <View style={styles.totals}>
            <Text style={styles.small}>Gastos de cierre (aparte del precio; no suman al total comercial)</Text>
            {closingCharges.map((charge, index) => (
              <View key={`${index}-${charge.label}`} style={styles.totalRow}><Text>{charge.label} · {charge.modeLabel}</Text><Text>{money(charge.amount, currency)}</Text></View>
            ))}
          </View>
        ) : null}
        {invoiceBlock ? (
          <View style={styles.table} wrap={false}>
            <Text style={styles.sectionTitle}>FACTURA{invoiceBlock.financierLabel ? ` · financiamiento ${invoiceBlock.financierLabel}` : ""}</Text>
            {invoiceBlock.lines.map((line, index) => {
              const isTotal = line.label === "Monto factura";
              return (
                <View key={`${index}-${line.label}`} style={[styles.row, ...(isTotal ? [styles.headerRow] : [])]}>
                  <Text style={{ width: "70%", paddingLeft: line.indent ? 14 : 0 }}>{line.label}</Text>
                  <Text style={{ width: "30%", textAlign: "right" }}>{money(line.amount, currency)}</Text>
                </View>
              );
            })}
            {!invoiceBlock.reconciled ? <Text style={styles.small}>El desglose no cuadra con el total de la orden</Text> : null}
          </View>
        ) : null}
        {paymentCalendars.map((calendar) => (
          <View key={calendar.financierLabel} style={styles.table} wrap={false}>
            <Text style={styles.sectionTitle}>PAGOS A REALIZAR POR EL CLIENTE A {calendar.financierLabel.toUpperCase()}</Text>
            <View style={[styles.row, styles.headerRow]}>
              <Text style={{ width: "12%" }}>Cuota</Text><Text style={{ width: "30%" }}>Fecha de pago</Text><Text style={{ width: "26%", textAlign: "right" }}>Monto</Text><Text style={{ width: "32%", textAlign: "right" }}>Financiera</Text>
            </View>
            {calendar.rows.map((row) => (
              <View key={row.number} style={styles.row}>
                <Text style={{ width: "12%" }}>{row.number}</Text><Text style={{ width: "30%" }}>{fmtDate(row.dueDate)}</Text><Text style={{ width: "26%", textAlign: "right" }}>{money(row.amount, currency)}</Text><Text style={{ width: "32%", textAlign: "right" }}>{calendar.financierLabel}</Text>
              </View>
            ))}
            <View style={[styles.row, styles.headerRow]}>
              <Text style={{ width: "42%" }}>Total</Text><Text style={{ width: "26%", textAlign: "right" }}>{money(calendar.total, currency)}</Text>
            </View>
          </View>
        ))}
        {paymentCalendars.length > 0 ? <Text style={styles.small}>Fechas previstas: el mismo día de cada mes desde la fecha de la venta. Las fechas definitivas de cobro corren desde la emisión de la factura.</Text> : null}
        <Text style={styles.small}>{taxNote} Los conceptos informativos o incluidos no se suman de nuevo.</Text>
        {notes ? <Text style={styles.paragraph}>Observaciones: {notes}</Text> : null}
        <View style={styles.signatures}><View style={styles.signature}><Text>PREPARADO POR</Text></View><View style={styles.signature}><Text>AUTORIZADO POR</Text></View></View>
        <ModelFooter model={model} />
      </Page>
    </Document>
  );
}

export type ReceiptPdfProps = {
  dealer: Dealer;
  orderNo: string;
  date: string;
  customer: { fullName: string; document: string; address: string | null; phone: string | null };
  vehicle: { make: string; model: string; year: number | null; vin: string; stockNo: string; color: string | null; mileage: number };
  salesperson: string | null;
  notes?: string | null;
  model?: DocumentModelInfo | null;
  draftLabel?: string | null;
};

export function ReceiptPdf({ dealer, orderNo, date, customer, vehicle, salesperson, notes, model = null, draftLabel = null }: ReceiptPdfProps) {
  return (
    <Document title={`${customer.fullName} RECEPCION ${orderNo}`} author="Autiva">
      <Page size="LETTER" style={styles.page}>
        <DealerHeader dealer={dealer} />
        <DraftBanner label={draftLabel} />
        <Text style={styles.title}>CONSTANCIA DE RECEPCIÓN DE VEHÍCULO</Text>
        <Text style={styles.centered}>Orden No. {orderNo} · {date}</Text>
        <Text style={styles.paragraph}>Yo, <Text style={{ fontFamily: "Helvetica-Bold" }}>{customer.fullName}</Text>, {customer.document}, declaro haber recibido de {dealer.name} el vehículo descrito en este documento, a mi entera satisfacción.</Text>
        <Text style={styles.sectionTitle}>DATOS DEL VEHÍCULO</Text>
        <Text style={styles.listItem}>• Marca/Modelo: {vehicle.make} {vehicle.model} {vehicle.year ?? ""}</Text>
        <Text style={styles.listItem}>• VIN: {vehicle.vin} · Stock: {vehicle.stockNo}</Text>
        <Text style={styles.listItem}>• Color: {vehicle.color ?? "-"} · Millaje: {vehicle.mileage.toLocaleString("es-DO")} km</Text>
        <Text style={styles.sectionTitle}>DECLARACIONES</Text>
        <Text style={styles.paragraph}>Recibí el vehículo y sus documentos asociados. Declaro haber inspeccionado su estado y aceptar las condiciones informadas por el vendedor. La firma de esta constancia no sustituye los documentos legales del expediente.</Text>
        {notes ? <Text style={styles.paragraph}>Observaciones: {notes}</Text> : null}
        <View style={styles.signatures}><View style={styles.signature}><Text>ENTREGA — VENDEDOR</Text><Text>{salesperson ?? ""}</Text></View><View style={styles.signature}><Text>RECIBE — CLIENTE</Text><Text>{customer.fullName}</Text></View></View>
        <ModelFooter model={model} />
      </Page>
    </Document>
  );
}

function renderBoldInlineText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <Text key={idx} style={{ fontFamily: "Helvetica-Bold" }}>
          {part.slice(2, -2)}
        </Text>
      );
    }
    return <Text key={idx}>{part}</Text>;
  });
}

export type TemplateMarkdownPdfProps = {
  dealer: Dealer;
  title: string;
  orderNo: string;
  date: string;
  markdownContent: string;
  draftLabel?: string | null;
  /** Menos espacio entre líneas: para formularios con muchos campos que se llenan a mano. */
  compact?: boolean;
};

export function TemplateMarkdownPdf({
  dealer,
  title,
  orderNo,
  date,
  markdownContent,
  draftLabel = null,
  compact = false
}: TemplateMarkdownPdfProps) {
  const lines = markdownContent.replace(/\r\n/g, "\n").split("\n");
  const paragraphStyle = compact ? { marginTop: 5, lineHeight: 1.3 } : { lineHeight: 1.45 };
  const sectionStyle = compact ? { marginTop: 9 } : {};
  return (
    <Document title={`${title} ${orderNo}`} author={dealer.name || "Autiva"}>
      <Page size="LETTER" style={styles.page}>
        <DealerHeader dealer={dealer} />
        <DraftBanner label={draftLabel} />
        <Text style={styles.centered}>Orden No. {orderNo} · {date}</Text>
        <View style={{ marginTop: 10 }}>
          {lines.map((rawLine, index) => {
            const line = rawLine.trim();
            if (!line) return <View key={index} style={{ height: compact ? 2 : 5 }} />;
            if (/^[-*_]{3,}$/.test(line)) {
              return <View key={index} style={{ borderBottom: "1px solid #cbd5e1", marginVertical: 8 }} />;
            }
            if (line.startsWith("# ")) {
              return (
                <Text key={index} style={styles.title}>
                  {line.slice(2).trim()}
                </Text>
              );
            }
            if (line.startsWith("## ") || line.startsWith("### ")) {
              return (
                <Text key={index} style={[styles.sectionTitle, sectionStyle]} minPresenceAhead={compact ? 60 : 0}>
                  {line.replace(/^#{2,3}\s+/, "")}
                </Text>
              );
            }
            if (/^[-*]\s+/.test(line)) {
              return (
                <Text key={index} style={styles.listItem}>
                  • {renderBoldInlineText(line.replace(/^[-*]\s+/, ""))}
                </Text>
              );
            }
            return (
              <Text key={index} style={[styles.paragraph, paragraphStyle]}>
                {renderBoldInlineText(line)}
              </Text>
            );
          })}
        </View>
      </Page>
    </Document>
  );
}
