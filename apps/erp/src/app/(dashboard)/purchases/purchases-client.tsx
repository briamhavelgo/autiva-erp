"use client";

import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Input, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from "@autiva/ui/components";
import { Pencil, Plus } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { RoleGate } from "@/components/role-gate";
import { HelpLabel } from "@/components/help-label";
import { COUNTRIES, countryName } from "@/lib/dgii-609-catalog";
import { AUCTION_STATUS_LABELS, CONSIGNMENT_STATUS_LABELS, fmtMoney, fmtDate, PURCHASE_STATUS_LABELS } from "@/lib/format";
import { REFERENCE_LINKS } from "@/lib/reference-links";
import { createAuctionAction, createConsignmentAction, createPurchaseOrderAction, createPurchaseOrderSupportDownloadUrlAction, createSupplierAction, uploadPurchaseOrderSupportAction, updateAuctionStatusAction, updateConsignmentStatusAction, updateConsignmentTermsAction, updatePurchaseOrderAction, updateSupplierAction, voidPurchaseOrderSupportAction } from "./actions";

const SUPPORT_TYPE_LABELS: Record<string, string> = {
  dealer_invoice: "Factura del dealer",
  purchase_agreement: "Contrato de compra",
  other: "Otro soporte"
};

type PurchaseOrderSupportRow = {
  id: string;
  purchase_order_id: string;
  support_type: string;
  reference: string | null;
  status: "active" | "voided";
  created_at: string;
  void_reason: string | null;
};
import { getOrCreateSettlementPaymentId, resetSettlementPaymentId, SETTLEMENT_PAYMENT_METHOD_LABELS, SETTLEMENT_STATUS_LABELS, settlementBalance, type ConsignmentSettlementSummary } from "@/lib/consignment-settlement";
import { createConsignmentSettlementAction, payConsignmentSettlementAction, voidConsignmentSettlementAction, voidConsignmentSettlementPaymentAction } from "./actions";

export interface OrderRow {
  id: string;
  po_no: string;
  /** Número de la orden de venta cuando la compra la generó una permuta. */
  tradeInOrderNo?: string | null;
  supplier_id: string | null;
  supplier: string | null;
  placed_at: string | null;
  subtotal: number;
  itbis: number;
  total: number;
  currency: string;
  dealer_invoice_no: string | null;
  notes: string | null;
  status: string;
  supportDocuments: PurchaseOrderSupportRow[];
}

export interface AuctionRow {
  id: string;
  venue: string;
  lot_number: string | null;
  auction_date: string | null;
  bid_amount: number | null;
  currency: string;
  status: string;
}

export interface ConsignmentRow {
  id: string;
  vehicle: string;
  owner_name: string;
  owner_phone: string | null;
  received_at: string;
  agreed_amount: number | null;
  agreed_currency: string;
  list_price: number | null;
  contract_ref: string | null;
  sell_by: string | null;
  notes: string | null;
  commission_rate: number;
  status: string;
  settlement: ConsignmentSettlementSummary | null;
}

export interface SupplierRow {
  id: string;
  name: string;
  rnc: string | null;
  phone: string | null;
  email: string | null;
  is_auction: boolean;
  is_dealer: boolean;
  is_foreign: boolean;
  country_code: string | null;
  /** Un proveedor inactivo no se ofrece en órdenes nuevas; el de una orden existente se conserva. */
  is_active: boolean;
}

const supplierType = (s: SupplierRow) => (s.is_dealer ? "Dealer o Concesionario" : s.is_auction ? "Subasta" : "Directo");

function PurchaseOrderFields({ order, suppliers }: { order?: OrderRow; suppliers: SupplierRow[] }) {
  const prefix = order ? `po-${order.id}` : "po-new";
  const offeredSuppliers = suppliers.filter((s) => s.is_active || s.id === order?.supplier_id);
  return (
    <div className="space-y-3">
      <div className="grid gap-2">
        <HelpLabel htmlFor={`${prefix}-supplier`} help="Proveedor al que se le está solicitando o comprando mercancía o servicios.">Proveedor *</HelpLabel>
        <Select name="supplier_id" defaultValue={order?.supplier_id ?? ""} required>
          <SelectTrigger id={`${prefix}-supplier`} aria-label="Proveedor de la orden"><SelectValue placeholder="Selecciona" /></SelectTrigger>
          <SelectContent>
            {offeredSuppliers.length ? offeredSuppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>) : <SelectEmpty>Registra un proveedor antes de crear la orden.</SelectEmpty>}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="grid gap-2">
          <HelpLabel htmlFor={`${prefix}-total`} help="Monto total de la orden de compra en la moneda seleccionada.">Total *</HelpLabel>
          <Input id={`${prefix}-total`} name="total" type="number" min={0.01} step="0.01" defaultValue={order?.total ?? ""} required />
        </div>
        <div className="grid gap-2">
          <HelpLabel htmlFor={`${prefix}-itbis`} help="Monto de ITBIS incluido en la factura.">ITBIS</HelpLabel>
          <Input id={`${prefix}-itbis`} name="itbis" type="number" min={0} step="0.01" defaultValue={order?.itbis ?? 0} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="grid gap-2">
          <HelpLabel htmlFor={`${prefix}-currency`} help="Moneda en la que está expresada la orden y su total.">Moneda</HelpLabel>
          <Select name="currency" defaultValue={order?.currency ?? "USD"}>
            <SelectTrigger id={`${prefix}-currency`} aria-label="Moneda de la orden"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          {order ? (
            <>
              <HelpLabel htmlFor={`${prefix}-status`} help="Estado operativo de la orden de compra.">Estado</HelpLabel>
              <Select name="status" defaultValue={order.status}>
                <SelectTrigger id={`${prefix}-status`} aria-label="Estado de la orden"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Borrador</SelectItem>
                  <SelectItem value="placed">Solicitada</SelectItem>
                  <SelectItem value="received">Recibida</SelectItem>
                  <SelectItem value="cancelled">Cancelada</SelectItem>
                </SelectContent>
              </Select>
            </>
          ) : null}
        </div>
      </div>
      <div className="grid gap-2">
        <HelpLabel htmlFor={`${prefix}-invoice`} help="Número de NCF o factura que respalda la compra al proveedor o dealer.">NCF o factura del dealer</HelpLabel>
        <Input id={`${prefix}-invoice`} name="dealer_invoice_no" defaultValue={order?.dealer_invoice_no ?? ""} placeholder="B0100000001" />
      </div>
      <div className="grid gap-2">
        <HelpLabel htmlFor={`${prefix}-notes`} help="Observaciones operativas de la orden de compra.">Notas</HelpLabel>
        <Textarea id={`${prefix}-notes`} name="notes" defaultValue={order?.notes ?? ""} rows={3} />
      </div>
    </div>
  );
}

function AuctionStatusFields({ auction }: { auction: AuctionRow }) {
  return (
    <div className="grid gap-2">
      <HelpLabel htmlFor={`auction-${auction.id}-status`} help="Estado de la oferta o adjudicación en la plataforma.">Estado</HelpLabel>
      <Select name="status" defaultValue={auction.status}>
        <SelectTrigger id={`auction-${auction.id}-status`} aria-label="Estado de la subasta"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="pending">Pendiente</SelectItem>
          <SelectItem value="bid">Ofertada</SelectItem>
          <SelectItem value="won">Adjudicada</SelectItem>
          <SelectItem value="lost">No adjudicada</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

function ConsignmentTermsFields({ consignment, idPrefix }: { consignment?: ConsignmentRow; idPrefix: string }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <HelpLabel htmlFor={`${idPrefix}-owner`} help="Nombre de la persona o empresa propietaria del vehículo consignado.">Propietario *</HelpLabel>
          <Input id={`${idPrefix}-owner`} name="owner_name" required defaultValue={consignment?.owner_name} />
        </div>
        <div className="grid gap-2">
          <HelpLabel htmlFor={`${idPrefix}-phone`} help="Teléfono de contacto del propietario del vehículo.">Teléfono</HelpLabel>
          <Input id={`${idPrefix}-phone`} name="owner_phone" defaultValue={consignment?.owner_phone ?? ""} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <HelpLabel htmlFor={`${idPrefix}-received`} help="Fecha en que el dealer recibió la unidad del propietario. Si se deja vacía se usa la de hoy.">Fecha de recepción</HelpLabel>
          <Input id={`${idPrefix}-received`} name="received_at" type="date" defaultValue={consignment?.received_at ?? ""} />
        </div>
        <div className="grid gap-2">
          <HelpLabel htmlFor={`${idPrefix}-contract`} help="Número o referencia del contrato de consignación firmado con el propietario.">Referencia del contrato</HelpLabel>
          <Input id={`${idPrefix}-contract`} name="contract_ref" maxLength={120} defaultValue={consignment?.contract_ref ?? ""} />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div className="grid gap-2">
          <HelpLabel htmlFor={`${idPrefix}-agreed`} help="Monto acordado con el propietario por la unidad. Es un dato del tercero: no es costo del dealer.">Monto acordado</HelpLabel>
          <Input id={`${idPrefix}-agreed`} name="agreed_amount" type="number" min={0} step="0.01" defaultValue={consignment?.agreed_amount ?? ""} />
        </div>
        <div className="grid gap-2">
          <HelpLabel htmlFor={`${idPrefix}-price`} help="Precio al que se ofrecerá la unidad consignada.">Precio de venta</HelpLabel>
          <Input id={`${idPrefix}-price`} name="list_price" type="number" min={0} step="0.01" defaultValue={consignment?.list_price ?? ""} />
        </div>
        <div className="grid gap-2">
          <HelpLabel help="Moneda del monto acordado y del precio de venta.">Moneda</HelpLabel>
          <Select name="agreed_currency" defaultValue={consignment?.agreed_currency ?? "DOP"}>
            <SelectTrigger aria-label="Moneda"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="DOP">DOP</SelectItem>
              <SelectItem value="USD">USD</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <HelpLabel htmlFor={`${idPrefix}-rate`} help="Porcentaje de la venta que corresponde al concesionario por gestionar la consignación.">Comisión (%)</HelpLabel>
          <Input id={`${idPrefix}-rate`} name="commission_rate" type="number" min={0} max={100} step="0.01" defaultValue={consignment?.commission_rate ?? 10} />
        </div>
        <div className="grid gap-2">
          <HelpLabel htmlFor={`${idPrefix}-sellby`} help="Fecha objetivo o límite acordada con el propietario para vender el vehículo.">Vender antes de</HelpLabel>
          <Input id={`${idPrefix}-sellby`} name="sell_by" type="date" defaultValue={consignment?.sell_by ?? ""} />
        </div>
      </div>
      <div className="grid gap-2">
        <HelpLabel htmlFor={`${idPrefix}-notes`} help="Condiciones adicionales acordadas con el propietario.">Notas</HelpLabel>
        <Textarea id={`${idPrefix}-notes`} name="notes" rows={2} defaultValue={consignment?.notes ?? ""} />
      </div>
    </div>
  );
}

function ConsignmentStatusFields({ consignment }: { consignment: ConsignmentRow }) {
  return (
    <div className="grid gap-2">
      <HelpLabel htmlFor={`consignment-${consignment.id}-status`} help="Estado operativo del vehículo recibido en consignación.">Estado</HelpLabel>
      <Select name="status" defaultValue={consignment.status === "sold" ? "in" : consignment.status}>
        <SelectTrigger id={`consignment-${consignment.id}-status`} aria-label="Estado de la consignación"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="in">En consignación</SelectItem>
          <SelectItem value="returned">Devuelta</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

function PurchaseOrderSupports({ order }: { order: OrderRow }) {
  const router = useRouter();
  const uploadForm = useRef<HTMLFormElement>(null);
  const [uploadState, uploadAction, uploading] = useActionState(uploadPurchaseOrderSupportAction, {});
  const [voidState, voidAction, voiding] = useActionState(voidPurchaseOrderSupportAction, {});
  const [downloadState, downloadAction, downloading] = useActionState(createPurchaseOrderSupportDownloadUrlAction, {});

  useEffect(() => {
    if (!uploadState.success) return;
    uploadForm.current?.reset();
    router.refresh();
  }, [uploadState, router]);

  useEffect(() => {
    if (voidState.success) router.refresh();
  }, [voidState, router]);

  useEffect(() => {
    if (downloadState.signedUrl) window.location.assign(downloadState.signedUrl);
  }, [downloadState]);

  return (
    <details className="text-left">
      <summary className="cursor-pointer select-none rounded-md border px-2 py-1 text-xs font-medium hover:bg-muted">
        Soportes ({order.supportDocuments.length})
      </summary>
      <div className="mt-2 w-80 max-w-[calc(100vw-2rem)] space-y-3 rounded-md border bg-background p-3 shadow-sm">
        {order.supportDocuments.length ? (
          <ul className="divide-y">
            {order.supportDocuments.map((document) => (
              <li key={document.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                <div>
                  <p className="text-sm font-medium">{SUPPORT_TYPE_LABELS[document.support_type] ?? document.support_type}</p>
                  {document.reference ? <p className="text-xs text-muted-foreground">{document.reference}</p> : null}
                  <p className={document.status === "active" ? "text-xs text-emerald-700" : "text-xs text-muted-foreground"}>
                    {document.status === "active" ? "Activo" : `Anulado${document.void_reason ? ` · ${document.void_reason}` : ""}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <form action={downloadAction}>
                    <input type="hidden" name="support_document_id" value={document.id} />
                    <Button type="submit" size="sm" variant="outline" disabled={downloading}>
                      {downloading ? "Preparando…" : "Descargar"}
                    </Button>
                  </form>
                  {document.status === "active" ? (
                    <form action={voidAction} className="flex min-w-0 flex-1 items-end gap-2">
                      <input type="hidden" name="support_document_id" value={document.id} />
                      <div className="min-w-0 flex-1">
                        <label htmlFor={`support-reason-${document.id}`} className="sr-only">Motivo para anular el soporte</label>
                        <Input id={`support-reason-${document.id}`} name="reason" placeholder="Motivo de anulación" minLength={5} maxLength={1000} required />
                      </div>
                      <Button type="submit" size="sm" variant="ghost" disabled={voiding}>
                        {voiding ? "Anulando…" : "Anular"}
                      </Button>
                    </form>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Todavía no hay soportes adjuntos.</p>}

        {downloadState.error ? <p role="alert" className="text-xs text-destructive">{downloadState.error}</p> : null}
        {voidState.error ? <p role="alert" className="text-xs text-destructive">{voidState.error}</p> : null}
        {voidState.success ? <p role="status" className="text-xs text-emerald-700">{voidState.success}</p> : null}

        <form action={uploadAction} ref={uploadForm} className="space-y-2 border-t pt-3">
          <input type="hidden" name="purchase_order_id" value={order.id} />
          <div className="grid gap-1">
            <label htmlFor={`support-type-${order.id}`} className="text-xs font-medium">Tipo de soporte</label>
            <select id={`support-type-${order.id}`} name="support_type" defaultValue="purchase_agreement" className="h-9 rounded-md border bg-background px-2 text-sm">
              <option value="dealer_invoice">Factura del dealer</option>
              <option value="purchase_agreement">Contrato de compra</option>
              <option value="other">Otro soporte</option>
            </select>
          </div>
          <div className="grid gap-1">
            <label htmlFor={`support-reference-${order.id}`} className="text-xs font-medium">Referencia (opcional)</label>
            <Input id={`support-reference-${order.id}`} name="reference" maxLength={200} placeholder="Número o descripción" />
          </div>
          <div className="grid gap-1">
            <label htmlFor={`support-file-${order.id}`} className="text-xs font-medium">Archivo (PDF, XML, JPG o PNG; máximo 10 MB)</label>
            <input id={`support-file-${order.id}`} name="file" type="file" accept=".pdf,.xml,.jpg,.jpeg,.png" required className="block w-full text-xs file:mr-2 file:rounded-md file:border-0 file:bg-muted file:px-2 file:py-1.5" />
          </div>
          {uploadState.error ? <p role="alert" className="text-xs text-destructive">{uploadState.error}</p> : null}
          {uploadState.success ? <p role="status" className="text-xs text-emerald-700">{uploadState.success}</p> : null}
          <Button type="submit" size="sm" disabled={uploading} className="w-full">
            {uploading ? "Guardando soporte…" : "Adjuntar soporte"}
          </Button>
        </form>
      </div>
    </details>
  );
}

const orderColumns = (role: string, suppliers: SupplierRow[]): Column<OrderRow>[] => [
  { key: "po_no", header: "PO", sortValue: (o) => o.po_no, cell: (o) => (
    <span className="flex flex-wrap items-center gap-2">
      <span className="font-medium">{o.po_no}</span>
      {o.tradeInOrderNo ? <Badge variant="outline">Permuta · orden {o.tradeInOrderNo}</Badge> : null}
    </span>
  ) },
  { key: "supplier", header: "Proveedor", sortValue: (o) => o.supplier ?? "", cell: (o) => o.supplier ?? "-" },
  { key: "placed_at", header: "Fecha", sortValue: (o) => o.placed_at ?? "", cell: (o) => (o.placed_at ? fmtDate(o.placed_at) : "-") },
  { key: "dealer_invoice_no", header: "Factura", cell: (o) => <span className="font-mono text-xs">{o.dealer_invoice_no ?? "-"}</span> },
  { key: "subtotal", header: "Subtotal", className: "text-right", sortValue: (o) => o.subtotal, hideOnMobile: true, cell: (o) => fmtMoney(o.subtotal, o.currency) },
  { key: "itbis", header: "ITBIS", className: "text-right", sortValue: (o) => o.itbis, hideOnMobile: true, cell: (o) => fmtMoney(o.itbis, o.currency) },
  { key: "total", header: "Total", className: "text-right", sortValue: (o) => o.total, cell: (o) => <span className="font-semibold">{fmtMoney(o.total, o.currency)}</span> },
  {
    key: "status",
    header: "Estado",
    sortValue: (o) => o.status,
    cell: (o) => {
      const variant = o.status === "received" ? "success" : o.status === "cancelled" ? "destructive" : "secondary";
      return <Badge variant={variant}>{PURCHASE_STATUS_LABELS[o.status] ?? o.status}</Badge>;
    }
  },
  {
    key: "actions",
    header: "",
    className: "text-right",
    cell: (o) => (
      <RoleGate role={role} module="purchases">
        <div className="flex flex-col items-end gap-2">
          <FormDialog
            title={`Gestionar ${o.po_no}`}
            description="Actualiza los datos y el estado operativo de la orden de compra."
            action={updatePurchaseOrderAction}
            submitLabel="Guardar orden"
            hiddenInputs={[{ name: "purchase_order_id", value: o.id }]}
            trigger={<Button size="sm" variant="outline"><Pencil className="mr-1.5 h-3.5 w-3.5" />Gestionar</Button>}
          >
            <PurchaseOrderFields order={o} suppliers={suppliers} />
          </FormDialog>
          <PurchaseOrderSupports order={o} />
        </div>
      </RoleGate>
    )
  }
];

const auctionColumns = (role: string): Column<AuctionRow>[] => [
  { key: "venue", header: "Plataforma", cell: (a) => a.venue },
  { key: "lot_number", header: "Lote", cell: (a) => <span className="font-mono text-xs">{a.lot_number ?? "-"}</span> },
  { key: "auction_date", header: "Fecha", cell: (a) => (a.auction_date ? fmtDate(a.auction_date) : "-") },
  { key: "bid_amount", header: "Oferta", className: "text-right", sortValue: (a) => a.bid_amount ?? 0, cell: (a) => fmtMoney(a.bid_amount, a.currency) },
  { key: "status", header: "Estado", cell: (a) => <span>{AUCTION_STATUS_LABELS[a.status] ?? a.status}</span> },
  {
    key: "actions",
    header: "",
    className: "text-right",
    cell: (a) => (
      <RoleGate role={role} module="purchases">
        <FormDialog
          title="Gestionar estado de subasta"
          action={updateAuctionStatusAction}
          submitLabel="Guardar estado"
          hiddenInputs={[{ name: "auction_id", value: a.id }]}
          trigger={<Button size="sm" variant="outline">Gestionar</Button>}
        >
          <AuctionStatusFields auction={a} />
        </FormDialog>
      </RoleGate>
    )
  }
];

interface MoneySource {
  id: string;
  name: string;
  currency: string;
}

function SettlementPayFields({ settlement, cashBoxes, bankAccounts, today }: { settlement: ConsignmentSettlementSummary; cashBoxes: MoneySource[]; bankAccounts: MoneySource[]; today: string }) {
  const [method, setMethod] = useState("cash");
  const { pending } = settlementBalance(settlement.owner_amount, settlement.payments);
  const boxes = cashBoxes.filter((b) => b.currency === settlement.currency);
  const banks = bankAccounts.filter((b) => b.currency === settlement.currency);
  const prefix = "pay-" + settlement.id;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Pendiente con el propietario: <span className="font-semibold text-foreground">{fmtMoney(pending, settlement.currency)}</span>
      </p>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <HelpLabel htmlFor={prefix + "-amount"} help="Monto que se entrega ahora. Puede ser un pago parcial.">Monto *</HelpLabel>
          <Input id={prefix + "-amount"} name="amount" type="number" min={0.01} max={pending} step="0.01" defaultValue={pending} required />
        </div>
        <div className="grid gap-2">
          <HelpLabel htmlFor={prefix + "-date"} help="Fecha en que se entregó el dinero.">Fecha *</HelpLabel>
          <Input id={prefix + "-date"} name="payment_date" type="date" max={today} defaultValue={today} required />
        </div>
      </div>
      <div className="grid gap-2">
        <HelpLabel htmlFor={prefix + "-method"} help="Cómo sale el dinero: efectivo desde una caja abierta, o transferencia o cheque desde una cuenta bancaria.">Medio de pago *</HelpLabel>
        <Select name="method" value={method} onValueChange={setMethod}>
          <SelectTrigger id={prefix + "-method"} aria-label="Medio de pago"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="cash">Efectivo (caja)</SelectItem>
            <SelectItem value="transfer">Transferencia (banco)</SelectItem>
            <SelectItem value="check">Cheque (banco)</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {method === "cash" ? (
        <div className="grid gap-2">
          <HelpLabel htmlFor={prefix + "-box"} help="Solo se listan cajas abiertas en la misma moneda de la liquidación.">Caja *</HelpLabel>
          <Select name="cash_box_id">
            <SelectTrigger id={prefix + "-box"} aria-label="Caja"><SelectValue placeholder="Selecciona una caja" /></SelectTrigger>
            <SelectContent>
              {boxes.length ? boxes.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>) : <SelectEmpty>No hay una caja abierta en {settlement.currency}.</SelectEmpty>}
            </SelectContent>
          </Select>
        </div>
      ) : (
        <div className="grid gap-2">
          <HelpLabel htmlFor={prefix + "-bank"} help="Solo se listan cuentas activas en la misma moneda de la liquidación.">Cuenta bancaria *</HelpLabel>
          <Select name="bank_account_id">
            <SelectTrigger id={prefix + "-bank"} aria-label="Cuenta bancaria"><SelectValue placeholder="Selecciona una cuenta" /></SelectTrigger>
            <SelectContent>
              {banks.length ? banks.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>) : <SelectEmpty>No hay una cuenta activa en {settlement.currency}.</SelectEmpty>}
            </SelectContent>
          </Select>
        </div>
      )}
      {settlement.currency === "USD" ? (
        <div className="grid gap-2">
          <HelpLabel htmlFor={prefix + "-rate"} help="Tasa de cambio DOP por USD para registrar el asiento contable en moneda base.">Tasa DOP por USD *</HelpLabel>
          <Input id={prefix + "-rate"} name="exchange_rate" type="number" min="0.000001" step="0.000001" required />
        </div>
      ) : null}
      <div className="grid gap-2">
        <HelpLabel htmlFor={prefix + "-note"} help="Referencia opcional: número de transferencia, cheque o recibo.">Nota</HelpLabel>
        <Textarea id={prefix + "-note"} name="note" rows={2} maxLength={500} />
      </div>
    </div>
  );
}

function SettlementPaymentDialog({ settlement, ownerName, cashBoxes, bankAccounts, today }: { settlement: ConsignmentSettlementSummary; ownerName: string; cashBoxes: MoneySource[]; bankAccounts: MoneySource[]; today: string }) {
  const [paymentId, setPaymentId] = useState("");

  useEffect(() => {
    setPaymentId(getOrCreateSettlementPaymentId(sessionStorage, settlement.id, () => crypto.randomUUID()));
  }, [settlement.id]);

  const rotatePaymentId = useCallback(() => {
    setPaymentId(resetSettlementPaymentId(sessionStorage, settlement.id, () => crypto.randomUUID()));
  }, [settlement.id]);

  useEffect(() => {
    if (paymentId && settlement.payments.some((payment) => payment.id === paymentId)) rotatePaymentId();
  }, [paymentId, rotatePaymentId, settlement.payments]);

  return (
    <FormDialog
      title="Pagar al propietario"
      description={"Registra un pago a " + ownerName + ". Sale de una caja abierta o de una cuenta bancaria y queda en su historial."}
      action={payConsignmentSettlementAction}
      submitLabel="Registrar pago"
      onSuccess={rotatePaymentId}
      hiddenInputs={[
        { name: "settlement_id", value: settlement.id },
        { name: "payment_id", value: paymentId }
      ]}
      trigger={<Button size="sm" className="mr-2">Pagar</Button>}
    >
      <SettlementPayFields settlement={settlement} cashBoxes={cashBoxes} bankAccounts={bankAccounts} today={today} />
    </FormDialog>
  );
}

function SettlementPaymentsPanel({ settlement, cashBoxes }: { settlement: ConsignmentSettlementSummary; cashBoxes: MoneySource[] }) {
  const active = settlement.payments.filter((p) => p.status === "active");
  const prefix = "void-" + settlement.id;
  const { paid, pending } = settlementBalance(settlement.owner_amount, settlement.payments);
  const [selectedPaymentId, setSelectedPaymentId] = useState(active.at(-1)?.id ?? "");
  const selectedPayment = active.find((payment) => payment.id === selectedPaymentId) ?? active.at(-1);
  const reversalCashBoxes = cashBoxes.filter((box) => box.currency === settlement.currency);
  const requiresReversalCashBox = selectedPayment?.method === "cash"
    && !cashBoxes.some((box) => box.id === selectedPayment.cash_box_id);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Pagado {fmtMoney(paid, settlement.currency)} · Pendiente {fmtMoney(pending, settlement.currency)}
      </p>
      <ul className="divide-y rounded-md border text-sm">
        {settlement.payments.map((p) => (
          <li key={p.id} className="flex items-start justify-between gap-3 p-2">
            <span>
              {fmtDate(p.payment_date)} · {SETTLEMENT_PAYMENT_METHOD_LABELS[p.method] ?? p.method}
              {p.note ? <span className="block text-xs text-muted-foreground">{p.note}</span> : null}
              {p.status === "void" ? <span className="block text-xs text-destructive">Anulado: {p.void_reason}</span> : null}
            </span>
            <span className={p.status === "void" ? "font-medium text-muted-foreground line-through" : "font-semibold"}>{fmtMoney(p.amount, settlement.currency)}</span>
          </li>
        ))}
      </ul>
      {active.length ? (
        <>
          <div className="grid gap-2">
            <HelpLabel htmlFor={prefix + "-payment"} help="Anular un pago reversa su movimiento de caja o banco y reabre la liquidación.">Pago a anular</HelpLabel>
            <Select name="payment_id" value={selectedPayment?.id ?? ""} onValueChange={setSelectedPaymentId}>
              <SelectTrigger id={prefix + "-payment"} aria-label="Pago a anular"><SelectValue /></SelectTrigger>
              <SelectContent>
                {active.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{fmtDate(p.payment_date) + " · " + (SETTLEMENT_PAYMENT_METHOD_LABELS[p.method] ?? p.method) + " · " + fmtMoney(p.amount, settlement.currency)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {requiresReversalCashBox ? (
            <div className="grid gap-2">
              <HelpLabel htmlFor={prefix + "-reversal-box"} help="La caja original ya cerró; la reversa se registra como ingreso en una caja abierta y no modifica el arqueo anterior.">Caja abierta para la reversa *</HelpLabel>
              <Select name="reversal_cash_box_id" required>
                <SelectTrigger id={prefix + "-reversal-box"} aria-label="Caja abierta para la reversa"><SelectValue placeholder="Selecciona una caja" /></SelectTrigger>
                <SelectContent>
                  {reversalCashBoxes.length ? reversalCashBoxes.map((box) => (
                    <SelectItem key={box.id} value={box.id}>{box.name}</SelectItem>
                  )) : <SelectEmpty>No hay una caja abierta en {settlement.currency}.</SelectEmpty>}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <div className="grid gap-2">
            <HelpLabel htmlFor={prefix + "-reason"} help="Queda registrado en el pago y en la auditoría.">Motivo *</HelpLabel>
            <Input id={prefix + "-reason"} name="reason" minLength={5} maxLength={200} required />
          </div>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">No hay pagos activos que anular.</p>
      )}
    </div>
  );
}

const consignmentColumns = (role: string, cashBoxes: MoneySource[], bankAccounts: MoneySource[], today: string): Column<ConsignmentRow>[] => [
  { key: "vehicle", header: "Vehículo", cell: (c) => c.vehicle },
  { key: "owner_name", header: "Propietario", cell: (c) => c.owner_name },
  { key: "received_at", header: "Recepción", hideOnMobile: true, sortValue: (c) => c.received_at, cell: (c) => fmtDate(c.received_at) },
  { key: "agreed_amount", header: "Monto acordado", className: "text-right", hideOnMobile: true, sortValue: (c) => c.agreed_amount ?? 0, cell: (c) => (c.agreed_amount == null ? "-" : fmtMoney(c.agreed_amount, c.agreed_currency)) },
  { key: "list_price", header: "Precio", className: "text-right", hideOnMobile: true, sortValue: (c) => c.list_price ?? 0, cell: (c) => (c.list_price == null ? "-" : fmtMoney(c.list_price, c.agreed_currency)) },
  { key: "contract_ref", header: "Contrato", hideOnMobile: true, cell: (c) => <span className="font-mono text-xs">{c.contract_ref ?? "-"}</span> },
  { key: "commission_rate", header: "Comisión", className: "text-right", cell: (c) => `${c.commission_rate}%` },
  { key: "status", header: "Estado", cell: (c) => <span>{CONSIGNMENT_STATUS_LABELS[c.status] ?? c.status}</span> },
  {
    key: "settlement",
    header: "Saldo propietario",
    className: "text-right",
    sortValue: (c) => c.settlement?.owner_amount ?? 0,
    cell: (c) =>
      c.settlement ? (
        <div title={`Venta ${fmtMoney(c.settlement.sale_amount, c.settlement.currency)} − comisión ${fmtMoney(c.settlement.commission_amount, c.settlement.currency)}`}>
          <span className="font-semibold">{fmtMoney(c.settlement.owner_amount, c.settlement.currency)}</span>
          <span className="block text-xs text-muted-foreground">
            {SETTLEMENT_STATUS_LABELS[c.settlement.status] ?? c.settlement.status}
            {c.settlement.payments.length ? " · pendiente " + fmtMoney(settlementBalance(c.settlement.owner_amount, c.settlement.payments).pending, c.settlement.currency) : ""}
          </span>
        </div>
      ) : (
        "-"
      )
  },
  {
    key: "actions",
    header: "",
    className: "text-right",
    cell: (c) => (
      <>
      <RoleGate role={role} module="finance">
        {c.status === "sold" && !c.settlement && (
          <FormDialog
            title="Liquidar al propietario"
            description={`Calcula lo que corresponde a ${c.owner_name} por la venta de ${c.vehicle}.`}
            action={createConsignmentSettlementAction}
            submitLabel="Calcular liquidación"
            hiddenInputs={[{ name: "consignment_id", value: c.id }]}
            trigger={<Button size="sm" className="mr-2">Liquidar</Button>}
          >
            <p className="text-sm text-muted-foreground">
              Saldo del propietario = precio de venta de la orden − comisión ({c.commission_rate}%). El cálculo queda guardado y no incluye deducciones ni el pago al propietario.
            </p>
          </FormDialog>
        )}
        {c.settlement?.status === "open" && (
            <SettlementPaymentDialog settlement={c.settlement} ownerName={c.owner_name} cashBoxes={cashBoxes} bankAccounts={bankAccounts} today={today} />
        )}
        {c.settlement && c.settlement.payments.length > 0 && (
          <FormDialog
            title="Pagos al propietario"
            description="Historial de pagos de esta liquidación. Un pago anulado reversa su movimiento y reabre el saldo."
            action={voidConsignmentSettlementPaymentAction}
            submitLabel="Anular pago seleccionado"
            trigger={<Button size="sm" variant="outline" className="mr-2">Pagos</Button>}
          >
            <SettlementPaymentsPanel settlement={c.settlement} cashBoxes={cashBoxes} />
          </FormDialog>
        )}
        {c.settlement?.status === "open" && !c.settlement.payments.some((p) => p.status === "active") && (
          <FormDialog
            title="Anular liquidación"
            description="Solo se puede anular una liquidación sin pagos activos. Después se puede calcular de nuevo."
            action={voidConsignmentSettlementAction}
            submitLabel="Anular liquidación"
            hiddenInputs={[{ name: "settlement_id", value: c.settlement.id }]}
            trigger={<Button size="sm" variant="outline" className="mr-2">Anular</Button>}
          >
            <div className="grid gap-2">
              <HelpLabel htmlFor={"void-settlement-" + c.settlement.id} help="Queda registrado en la liquidación y en la auditoría.">Motivo *</HelpLabel>
              <Input id={"void-settlement-" + c.settlement.id} name="reason" minLength={5} maxLength={200} required />
            </div>
          </FormDialog>
        )}
      </RoleGate>
      <RoleGate role={role} module="purchases">
        {c.status === "in" && (
          <FormDialog
            title="Condiciones de la consignación"
            description={`Datos acordados con ${c.owner_name} para ${c.vehicle}. Son datos del propietario: no modifican el costo ni el inventario propio.`}
            action={updateConsignmentTermsAction}
            submitLabel="Guardar condiciones"
            hiddenInputs={[{ name: "consignment_id", value: c.id }]}
            trigger={<Button size="sm" variant="outline" className="mr-2"><Pencil className="mr-1.5 h-3.5 w-3.5" />Condiciones</Button>}
          >
            <ConsignmentTermsFields consignment={c} idPrefix={`con-${c.id}`} />
          </FormDialog>
        )}
        {c.status !== "sold" && (
          <FormDialog
            title="Gestionar estado de consignación"
            action={updateConsignmentStatusAction}
            submitLabel="Guardar estado"
            hiddenInputs={[{ name: "consignment_id", value: c.id }]}
            trigger={<Button size="sm" variant="outline">Gestionar</Button>}
          >
            <ConsignmentStatusFields consignment={c} />
          </FormDialog>
        )}
      </RoleGate>
      </>
    )
  }
];

export function PurchasesClient({
  orders,
  auctions,
  consignments,
  suppliers,
  vehicleOptions,
  cashBoxes,
  bankAccounts,
  today,
  role
}: {
  orders: OrderRow[];
  auctions: AuctionRow[];
  consignments: ConsignmentRow[];
  suppliers: SupplierRow[];
  vehicleOptions: { id: string; label: string }[];
  cashBoxes: MoneySource[];
  bankAccounts: MoneySource[];
  today: string;
  role: string;
}) {
  const supplierColumns: Column<SupplierRow>[] = [
    { key: "name", header: "Nombre", sortValue: (s) => s.name, cell: (s) => <span className="font-medium">{s.name}</span> },
    { key: "rnc", header: "RNC", cell: (s) => <span className="font-mono text-xs">{s.rnc ?? "-"}</span> },
    { key: "country", header: "País", sortValue: (s) => (s.is_foreign ? countryName(s.country_code ?? "") : "Local"), cell: (s) => <span className="text-sm">{s.is_foreign ? countryName(s.country_code ?? "") : "Local"}</span> },
    { key: "contact", header: "Contacto", cell: (s) => <span className="text-muted-foreground">{[s.phone, s.email].filter(Boolean).join(" · ") || "-"}</span> },
    { key: "is_auction", header: "Tipo", cell: (s) => supplierType(s) },
    {
      key: "actions",
      header: "",
      cell: (s) => (
        <RoleGate role={role} module="purchases">
          <div className="flex justify-end">
            <FormDialog
              title="Editar proveedor"
              description="Actualiza los datos del proveedor y marca «no residente» para reportar sus pagos en el 609."
              action={updateSupplierAction}
              submitLabel="Guardar proveedor"
              hiddenInputs={[{ name: "supplier_id", value: s.id }]}
              trigger={<Button size="sm" variant="outline">Editar</Button>}
            >
              <SupplierFields supplier={s} />
            </FormDialog>
          </div>
        </RoleGate>
      )
    }
  ];

  return (
    <Tabs defaultValue="orders">
      <TabsList className="h-auto w-full flex-wrap justify-start gap-1">
        <TabsTrigger value="orders">Órdenes</TabsTrigger>
        <TabsTrigger value="auctions">Subastas</TabsTrigger>
        <TabsTrigger value="consignments">Consignaciones</TabsTrigger>
        <TabsTrigger value="suppliers">Proveedores</TabsTrigger>
      </TabsList>

      <TabsContent value="orders" className="space-y-4">
        <DataTable
          data={orders}
          columns={orderColumns(role, suppliers)}
          emptyTitle="Sin órdenes de compra"
          pageSize={10}
          toolbar={
            <RoleGate role={role} module="purchases">
              <FormDialog
                title="Nueva orden de compra"
                description="Registra una orden de compra a proveedor."
                action={createPurchaseOrderAction}
                submitLabel="Crear orden"
                trigger={<Button><Plus /> Nueva orden</Button>}
              >
                <PurchaseOrderFields suppliers={suppliers} />
              </FormDialog>
            </RoleGate>
          }
        />
      </TabsContent>

      <TabsContent value="auctions" className="space-y-4">
        <DataTable
          data={auctions}
          columns={auctionColumns(role)}
          emptyTitle="Sin subastas"
          pageSize={10}
          toolbar={
            <RoleGate role={role} module="purchases">
              <FormDialog
                title="Registrar subasta"
                description="Registra una subasta de Copart / Manheim."
                action={createAuctionAction}
                submitLabel="Registrar subasta"
                trigger={<Button><Plus /> Nueva subasta</Button>}
              >
                <div className="space-y-3">
                  <div className="grid gap-2">
                    <HelpLabel help="Casa o plataforma donde se realizó la subasta del vehículo.">Plataforma</HelpLabel>
                    <Select name="venue" defaultValue="Copart">
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Copart">Copart</SelectItem>
                        <SelectItem value="Manheim">Manheim</SelectItem>
                        <SelectItem value="other">Otra</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                      <HelpLabel htmlFor="auc-ext" help="Identificador de la operación dentro de la plataforma de subasta.">ID externo</HelpLabel>
                      <Input id="auc-ext" name="external_id" />
                    </div>
                    <div className="grid gap-2">
                      <HelpLabel htmlFor="auc-lot" help="Número de lote asignado por la plataforma de subasta.">Lote</HelpLabel>
                      <Input id="auc-lot" name="lot_number" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                      <HelpLabel htmlFor="auc-bid" help="Monto ofertado o adjudicado en la subasta, expresado en la moneda seleccionada.">Oferta (USD)</HelpLabel>
                      <Input id="auc-bid" name="bid_amount" type="number" min={0} step="0.01" />
                    </div>
                    <div className="grid gap-2">
                      <HelpLabel htmlFor="auc-date" help="Fecha en la que se realizó o se adjudicó la subasta.">Fecha subasta</HelpLabel>
                      <Input id="auc-date" name="auction_date" type="date" />
                    </div>
                  </div>
                  <div className="grid gap-2">
                    <HelpLabel help="Moneda en la que la plataforma reporta la oferta o el costo de la subasta.">Moneda</HelpLabel>
                    <Select name="currency" defaultValue="USD">
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="DOP">DOP</SelectItem>
                        <SelectItem value="USD">USD</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </FormDialog>
            </RoleGate>
          }
        />
      </TabsContent>

      <TabsContent value="consignments" className="space-y-4">
        <DataTable
          data={consignments}
          columns={consignmentColumns(role, cashBoxes, bankAccounts, today)}
          emptyTitle="Sin consignaciones"
          pageSize={10}
          toolbar={
            <RoleGate role={role} module="purchases">
              <FormDialog
                title="Nueva consignación"
                description="Registra un vehículo a consignación."
                action={createConsignmentAction}
                submitLabel="Registrar"
                trigger={<Button><Plus /> Nueva consignación</Button>}
              >
                <div className="space-y-3">
                  <div className="grid gap-2">
                    <HelpLabel help="Vehículo del inventario que se recibe o se administra bajo consignación.">Vehículo *</HelpLabel>
                    <Select name="vehicle_id" required>
                      <SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger>
                      <SelectContent>
                        {vehicleOptions.length ? vehicleOptions.map((v) => <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>) : <SelectEmpty>Registra un vehículo antes de crear la consignación.</SelectEmpty>}
                      </SelectContent>
                    </Select>
                  </div>
                  <ConsignmentTermsFields idPrefix="con-new" />
                </div>
              </FormDialog>
            </RoleGate>
          }
        />
      </TabsContent>

      <TabsContent value="suppliers" className="space-y-4">
        <DataTable
          data={suppliers}
          columns={supplierColumns}
          searchKeys={["name", "rnc"]}
          searchPlaceholder="Buscar proveedor…"
          emptyTitle="Sin proveedores"
          pageSize={10}
          toolbar={
            <RoleGate role={role} module="purchases">
              <FormDialog
                title="Nuevo proveedor"
                description="Registra un proveedor o casa de subasta."
                action={createSupplierAction}
                submitLabel="Guardar proveedor"
                trigger={<Button><Plus /> Nuevo proveedor</Button>}
              >
                <SupplierFields />
              </FormDialog>
            </RoleGate>
          }
        />
      </TabsContent>
    </Tabs>
  );
}

function SupplierFields({ supplier }: { supplier?: SupplierRow }) {
  const [isForeign, setIsForeign] = useState(supplier?.is_foreign ?? false);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <HelpLabel htmlFor="sup-name" help="Nombre comercial o razón social del proveedor.">Nombre *</HelpLabel>
          <Input id="sup-name" name="name" defaultValue={supplier?.name ?? ""} required />
        </div>
        <div className="grid gap-2">
          <HelpLabel htmlFor="sup-rnc" help="RNC de 9 dígitos del proveedor empresa." href={REFERENCE_LINKS.rnc} linkLabel="Consultar RNC en DGII">RNC</HelpLabel>
          <Input id="sup-rnc" name="rnc" defaultValue={supplier?.rnc ?? ""} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <HelpLabel htmlFor="sup-phone" help="Teléfono principal del proveedor.">Teléfono</HelpLabel>
          <Input id="sup-phone" name="phone" defaultValue={supplier?.phone ?? ""} />
        </div>
        <div className="grid gap-2">
          <HelpLabel htmlFor="sup-email" help="Correo electrónico principal del proveedor.">Email</HelpLabel>
          <Input id="sup-email" name="email" type="email" defaultValue={supplier?.email ?? ""} />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <input id="sup-auction" name="is_auction" type="checkbox" defaultChecked={supplier?.is_auction ?? false} className="h-4 w-4 rounded border-primary" />
        <HelpLabel htmlFor="sup-auction" help="Marca esta opción si el proveedor es una casa o plataforma de subastas.">Es casa de subasta</HelpLabel>
      </div>
      <div className="flex items-center gap-2">
        <input id="sup-dealer" name="is_dealer" type="checkbox" defaultChecked={supplier?.is_dealer ?? false} className="h-4 w-4 rounded border-primary" />
        <HelpLabel htmlFor="sup-dealer" help="Marca esta opción si el proveedor es otro concesionario de vehículos.">Es otro dealer</HelpLabel>
      </div>
      <div className="flex items-center gap-2">
        <input id="sup-foreign" name="is_foreign" type="checkbox" checked={isForeign} onChange={(event) => setIsForeign(event.target.checked)} className="h-4 w-4 rounded border-primary" />
        <HelpLabel htmlFor="sup-foreign" help="Proveedor no residente (del exterior). Sus pagos se reportan en el formato 609.">Proveedor del exterior (no residente)</HelpLabel>
      </div>
      {isForeign ? (
        <div className="grid gap-2">
          <HelpLabel htmlFor="sup-country" help="País de residencia del proveedor según el catálogo del formato 609.">País *</HelpLabel>
          <select id="sup-country" name="country_code" defaultValue={supplier?.country_code ?? ""} className="h-9 rounded-md border bg-background px-3 text-sm" required>
            <option value="" disabled>Selecciona el país…</option>
            {COUNTRIES.map(([code, name]) => <option key={code + name} value={code}>{name} ({code})</option>)}
          </select>
        </div>
      ) : null}
    </div>
  );
}
