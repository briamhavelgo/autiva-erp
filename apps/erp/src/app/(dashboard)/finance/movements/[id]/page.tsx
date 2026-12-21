import Link from "next/link";
import { notFound } from "next/navigation";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { JournalEntryPanel } from "@/components/accounting/journal-entry-panel";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate, fmtMoneyDecimal } from "@/lib/format";
import {
  describeMovementOrigins,
  journalSourcesForMovement,
  summarizeMovementOrigin,
  type MovementOriginRow
} from "@/lib/movement-origin";
import { TransactionAttachmentsPanel } from "@/components/transaction-attachments-panel";

const KIND_LABELS: Record<string, string> = {
  bank_charge: "Cargo bancario",
  bank_credit: "Crédito bancario",
  check: "Cheque",
  transfer: "Transferencia"
};

export default async function FinanceMovementDetailPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("finance.view")) notFound();

  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const { data: movement } = await supabase
    .from("transactions")
    .select(
      "id, date, type, document_kind, amount, currency, document_number, ncf, reference, category, counterparty, beneficiary_bank, beneficiary_account, delivered_at, note, origin_type, transfer_group_id, sale_order_id, record_status, void_reason, bank_accounts(name), cash_boxes(name), transaction_concepts(name)"
    )
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();

  if (!movement) notFound();

  const kindLabel =
    KIND_LABELS[movement.document_kind] ??
    (movement.type === "income" ? "Ingreso" : "Egreso");
  const sourceName = movement.bank_accounts?.name ?? movement.cash_boxes?.name ?? "-";
  const conceptName = movement.transaction_concepts?.name ?? movement.category ?? "-";

  // De dónde salió el movimiento: los documentos que apuntan a él (vista `transaction_origins`).
  const { data: linkedOrigins } = await supabase
    .from("transaction_origins")
    .select("transaction_id, origin_kind, origin_id, payable_id, receivable_id, sale_order_id, vehicle_id")
    .eq("dealer_id", dealerId)
    .eq("transaction_id", movement.id);
  const origins: MovementOriginRow[] = [...(linkedOrigins ?? [])];

  // Un pago en lote mueve el banco una sola vez; sus pagos individuales son los que llevan CxP y asiento.
  const batchIds = origins.filter((origin) => origin.origin_kind === "supplier_payment_batch").map((origin) => origin.origin_id);
  if (batchIds.length) {
    const { data: batchPayments } = await supabase
      .from("payments")
      .select("id, payable_id")
      .eq("dealer_id", dealerId)
      .in("payment_batch_id", batchIds);
    for (const payment of batchPayments ?? []) {
      if (!payment.payable_id) continue;
      origins.push({
        transaction_id: movement.id,
        origin_kind: "supplier_payment",
        origin_id: payment.id,
        payable_id: payment.payable_id,
        receivable_id: null,
        sale_order_id: null,
        vehicle_id: null
      });
    }
  }

  const payableIds = [...new Set(origins.flatMap((origin) => origin.payable_id ? [origin.payable_id] : []))];
  const saleOrderIds = [...new Set([movement.sale_order_id, ...origins.map((origin) => origin.sale_order_id)].filter((value): value is string => Boolean(value)))];
  const requestIds = origins.filter((origin) => origin.origin_kind === "payment_request").map((origin) => origin.origin_id);
  const vehicleIds = [...new Set(origins.flatMap((origin) => origin.vehicle_id ? [origin.vehicle_id] : []))];
  const supplierPaymentIds = origins.filter((origin) => origin.origin_kind === "supplier_payment").map((origin) => origin.origin_id);

  const [{ data: payableRows }, { data: saleOrderRows }, { data: requestRows }, { data: vehicleRows }, { data: fiscalPaymentRows }] = await Promise.all([
    payableIds.length
      ? supabase.from("payables").select("id, description, supplier_tax_document_id, suppliers(name)").eq("dealer_id", dealerId).in("id", payableIds)
      : Promise.resolve({ data: [] }),
    saleOrderIds.length
      ? supabase.from("sale_orders").select("id, order_no").eq("dealer_id", dealerId).in("id", saleOrderIds)
      : Promise.resolve({ data: [] }),
    requestIds.length
      ? supabase.from("payment_requests").select("id, request_no").eq("dealer_id", dealerId).in("id", requestIds)
      : Promise.resolve({ data: [] }),
    vehicleIds.length
      ? supabase.from("vehicles").select("id, stock_no, make, model, year").eq("dealer_id", dealerId).in("id", vehicleIds)
      : Promise.resolve({ data: [] }),
    // Con factura 606, el asiento del pago lo genera el evento fiscal, no la fila del pago.
    supplierPaymentIds.length
      ? supabase.from("supplier_tax_document_payments").select("id, payment_id").eq("dealer_id", dealerId).in("payment_id", supplierPaymentIds)
      : Promise.resolve({ data: [] })
  ]);
  const documentIds = [...new Set((payableRows ?? []).flatMap((payable) => payable.supplier_tax_document_id ? [payable.supplier_tax_document_id] : []))];
  const { data: documentRows } = documentIds.length
    ? await supabase.from("supplier_tax_documents").select("id, ncf").eq("dealer_id", dealerId).in("id", documentIds)
    : { data: [] };
  const ncfByDocument = new Map((documentRows ?? []).map((document) => [document.id, document.ncf]));
  const saleOrderNoById = new Map((saleOrderRows ?? []).map((order) => [order.id, order.order_no]));

  const originDetails = describeMovementOrigins(origins, {
    payables: new Map((payableRows ?? []).map((payable) => [payable.id, {
      description: payable.description,
      supplier: payable.suppliers?.name ?? null,
      documentId: payable.supplier_tax_document_id,
      ncf: payable.supplier_tax_document_id ? ncfByDocument.get(payable.supplier_tax_document_id) ?? null : null
    }])),
    saleOrders: saleOrderNoById,
    paymentRequests: new Map((requestRows ?? []).map((request) => [request.id, String(request.request_no)])),
    vehicles: new Map((vehicleRows ?? []).map((vehicle) => [
      vehicle.id,
      [vehicle.stock_no, [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(" ")].filter(Boolean).join(" · ")
    ]))
  });
  const originSummary = summarizeMovementOrigin({
    originType: movement.origin_type,
    transferGroupId: movement.transfer_group_id,
    saleOrderId: movement.sale_order_id,
    category: movement.category,
    origins
  });
  // La inicial de una venta cuelga de la orden sin documento de pago: el enlace sale del propio movimiento.
  const saleOrderNo = movement.sale_order_id ? saleOrderNoById.get(movement.sale_order_id) ?? null : null;
  const showSaleLink = Boolean(movement.sale_order_id) && !originDetails.some((detail) => detail.links.some((link) => link.href === `/sales/${movement.sale_order_id}`));

  const journalSources = [
    ...journalSourcesForMovement({
      id: movement.id,
      originType: movement.origin_type,
      transferGroupId: movement.transfer_group_id,
      origins
    }),
    ...(fiscalPaymentRows ?? []).map((row) => ({ sourceType: "supplier_tax_payment", sourceId: row.id }))
  ];

  const { data: attachments } = await supabase
    .from("transaction_attachments")
    .select("id, file_name, content_type, size_bytes, description, created_at")
    .eq("dealer_id", dealerId)
    .eq("transaction_id", movement.id)
    .order("created_at", { ascending: false });

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${kindLabel} · ${fmtMoneyDecimal(Number(movement.amount), movement.currency)}`}
        description={`Fecha ${fmtDate(movement.date)} · ${sourceName}`}
        backHref="/finance"
        backLabel="Volver a Finanzas"
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Detalle del movimiento</CardTitle>
          <div className="flex items-center gap-2">
            <StatusBadge
              value={movement.document_kind !== "standard" ? movement.document_kind : movement.type}
              variants={{
                bank_charge: "destructive",
                bank_credit: "success",
                income: "success",
                expense: "destructive",
                check: "destructive",
                transfer: "destructive"
              }}
              labels={{
                bank_charge: "Cargo bancario",
                bank_credit: "Crédito bancario",
                income: "Ingreso",
                expense: "Egreso",
                check: "Cheque",
                transfer: "Transferencia"
              }}
              fallback="outline"
            />
            <StatusBadge
              value={movement.record_status}
              variants={{ active: "success", voided: "outline" }}
              labels={{ active: "Activo", voided: "Anulado" }}
              fallback="outline"
            />
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-sm">
          <div>
            <p className="text-xs text-muted-foreground">Cuenta / Caja</p>
            <p className="font-medium">{sourceName}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Concepto</p>
            <p className="font-medium">{conceptName}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Beneficiario / Contraparte</p>
            <p className="font-medium">{movement.counterparty ?? "-"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">NCF</p>
            <p className="font-medium">{movement.ncf ?? "-"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Referencia</p>
            <p className="font-medium">{movement.reference ?? "-"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Número de documento</p>
            <p className="font-medium">{movement.document_number ?? "-"}</p>
          </div>
          {movement.document_kind === "transfer" ? (
            <>
              <div>
                <p className="text-xs text-muted-foreground">Banco del beneficiario</p>
                <p className="font-medium">{movement.beneficiary_bank ?? "-"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Cuenta del beneficiario</p>
                <p className="font-medium">{movement.beneficiary_account ?? "-"}</p>
              </div>
            </>
          ) : null}
          {movement.document_kind === "check" && movement.delivered_at ? (
            <div>
              <p className="text-xs text-muted-foreground">Entregado</p>
              <p className="font-medium">{fmtDate(movement.delivered_at.slice(0, 10))}</p>
            </div>
          ) : null}
          {movement.note ? (
            <div className="sm:col-span-2 lg:col-span-3">
              <p className="text-xs text-muted-foreground">Nota</p>
              <p className="font-medium">{movement.note}</p>
            </div>
          ) : null}
          {movement.record_status === "voided" && movement.void_reason ? (
            <div className="sm:col-span-2 lg:col-span-3">
              <p className="text-xs text-muted-foreground">Motivo de anulación</p>
              <p className="font-medium text-destructive">{movement.void_reason}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Origen del movimiento</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {originDetails.length === 0 && !showSaleLink ? (
            <p>
              <span className="font-medium">{originSummary.label}.</span>{" "}
              <span className="text-muted-foreground">
                {originSummary.manual
                  ? "Lo registró una persona desde «Nuevo movimiento»; no viene de un pago, una factura ni una orden."
                  : movement.transfer_group_id
                    ? "Es una de las dos patas de una transferencia entre cuentas o cajas propias."
                    : "Lo generó el sistema y no tiene un documento enlazado."}
              </span>
            </p>
          ) : null}
          {originDetails.map((detail, index) => (
            <div key={`${detail.kind}:${index}`} className="flex flex-wrap items-center justify-between gap-2">
              <p>
                <span className="font-medium">{detail.title}</span>
                {detail.description ? <span className="text-muted-foreground"> · {detail.description}</span> : null}
              </p>
              <div className="flex flex-wrap gap-3">
                {detail.links.map((link) => (
                  <Link key={link.href} href={link.href} className="text-xs underline underline-offset-2">{link.label}</Link>
                ))}
              </div>
            </div>
          ))}
          {showSaleLink ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>
                <span className="font-medium">Venta</span>
                {saleOrderNo ? <span className="text-muted-foreground"> · {saleOrderNo}</span> : null}
              </p>
              <Link href={`/sales/${movement.sale_order_id}`} className="text-xs underline underline-offset-2">
                {saleOrderNo ? `Ver venta ${saleOrderNo}` : "Ver venta"}
              </Link>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {journalSources.length ? (
        <JournalEntryPanel
          sources={journalSources}
          journalHref="/accounting?tab=journal"
        />
      ) : (
        <Card>
          <CardHeader><CardTitle>Asiento contable</CardTitle></CardHeader>
          <CardContent className="text-sm">
            <p role="status">Este movimiento no lleva asiento propio: lo genera su documento de origen.</p>
          </CardContent>
        </Card>
      )}

      <TransactionAttachmentsPanel
        transactionId={movement.id}
        attachments={attachments ?? []}
        canEdit={permissions.has("finance.transactions")}
      />
    </div>
  );
}
