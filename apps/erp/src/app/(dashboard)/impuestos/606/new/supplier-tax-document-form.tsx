"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { HelpLabel } from "@/components/help-label";
import { NewSupplierDialog } from "@/components/new-supplier-dialog";
import { useToastAction } from "@/lib/use-toast-action";
import { submitFormInTransition } from "@/lib/form-submit";
import { fmtMoney } from "@/lib/format";
import { PAYMENT_TERMS } from "@/lib/expense-invoices";
import { supplierProposal } from "@/lib/supplier-profile";
import { ISR_RETENTION_TYPES, QUICK_PAYMENT_METHODS } from "@/lib/supplier-payment";
import { DOCUMENT_KIND_LABELS, supplierDocumentKind } from "@/lib/supplier-credit-note";
import type { PendingVehiclePurchase, VehiclePurchasePrefill } from "@/lib/vehicle-purchase-606";
import { createSupplierTaxDocumentAction } from "../actions";

const EXPENSE_TYPES = [
  [1, "Gastos de personal"],
  [2, "Trabajos, suministros y servicios"],
  [3, "Arrendamientos"],
  [4, "Gastos de activos fijos"],
  [5, "Gastos de representación"],
  [6, "Otras deducciones admitidas"],
  [7, "Gastos financieros"],
  [8, "Gastos extraordinarios"],
  [9, "Costo de venta"],
  [10, "Adquisiciones de activos"],
  [11, "Gastos de seguros"]
] as const;

const PAYMENT_FORMS = [
  [1, "Efectivo"],
  [2, "Cheque, transferencia o depósito"],
  [3, "Tarjeta de crédito o débito"],
  [4, "Compra a crédito"],
  [5, "Permuta"],
  [6, "Nota de crédito"],
  [7, "Mixto"]
] as const;

interface SupplierOption {
  id: string;
  name: string;
  rnc: string | null;
  /** Datos de la ficha del proveedor: se proponen en la factura y se pueden cambiar. */
  payment_terms_days?: number | null;
  default_expense_type?: number | null;
  itbis_retention_pct?: number;
  isr_retention_type?: number | null;
}

export function SupplierTaxDocumentForm({
  suppliers,
  purchaseOrders,
  prefill = null,
  pendingPurchases = [],
  expense = null
}: {
  suppliers: SupplierOption[];
  purchaseOrders: { id: string; po_no: string }[];
  prefill?: VehiclePurchasePrefill | null;
  pendingPurchases?: PendingVehiclePurchase[];
  /** Modo «factura de gasto» (Finanzas): pide la cuenta de gasto y la condición de pago, y la base crea la cuenta por pagar. */
  expense?: {
    accounts: { id: string; code: string; name: string }[];
    bankAccounts: { id: string; name: string; currency: string }[];
    cashBoxes: { id: string; name: string; currency: string }[];
    postingRules: { eventType: string; role: string; side: string; account: string | null }[];
  } | null;
}) {
  const router = useRouter();
  const { state, submit, pending } = useToastAction(createSupplierTaxDocumentAction);
  const [, startTransition] = useTransition();
  const [currency, setCurrency] = useState(prefill?.currency ?? "DOP");
  const [amounts, setAmounts] = useState({ subtotal: prefill?.amountGoods ?? 0, itbis: prefill?.itbis ?? 0, taxes: 0, tip: 0, itbisToCost: 0 });
  const [expenseAccountId, setExpenseAccountId] = useState("");
  const [retentions, setRetentions] = useState({ itbis: 0, isr: 0 });
  // Se envía con onSubmit y no con <form action>: React 19 reinicia los campos no controlados al completar la acción
  // y el usuario perdía proveedor, cuenta, fecha y montos cuando el servidor rechazaba el envío (H-05 QA 2026-12-16).
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const formData = new FormData(event.currentTarget, submitter instanceof HTMLElement ? submitter : null);
    submitFormInTransition(event, formData, submit, startTransition);
  };
  // Proveedor y sus datos fiscales son controlados para poder rellenarlos al crear un proveedor nuevo desde el diálogo.
  const [supplierId, setSupplierId] = useState(prefill?.supplierId ?? (expense ? "" : "__none"));
  const [supplierName, setSupplierName] = useState(prefill?.supplierName ?? "");
  const [supplierDocumentType, setSupplierDocumentType] = useState("1");
  const [supplierDocument, setSupplierDocument] = useState(prefill?.supplierDocument ?? "");
  const [supplierDialogOpen, setSupplierDialogOpen] = useState(false);
  const [createdSuppliers, setCreatedSuppliers] = useState<SupplierOption[]>([]);
  const selectableSuppliers = [...suppliers, ...createdSuppliers.filter((created) => !suppliers.some((supplier) => supplier.id === created.id))];

  // Al elegir un proveedor, su ficha llena nombre y documento y propone el tipo de gasto y la condición de pago.
  // Todo se puede cambiar en la factura.
  const selectSupplier = (id: string) => {
    setSupplierId(id);
    const supplier = selectableSuppliers.find((item) => item.id === id);
    if (!supplier) {
      setProposalNote(null);
      return;
    }
    setSupplierName(supplier.name);
    const digits = (supplier.rnc ?? "").replace(/\D/g, "");
    if (digits) {
      setSupplierDocument(digits);
      setSupplierDocumentType(digits.length === 11 ? "2" : "1");
    }
    const proposal = supplierProposal({
      paymentTermsDays: supplier.payment_terms_days ?? null,
      defaultExpenseType: supplier.default_expense_type ?? null,
      itbisRetentionPct: supplier.itbis_retention_pct ?? 0,
      isrRetentionType: supplier.isr_retention_type ?? null
    });
    const applied: string[] = [];
    if (proposal.expenseType) {
      setExpenseType(proposal.expenseType);
      applied.push("el tipo de gasto");
    }
    if (expense && proposal.paymentTerms) {
      setPaymentTerms(proposal.paymentTerms);
      applied.push("la condición de pago");
    }
    setProposalNote(applied.length ? `Se propuso ${applied.join(" y ")} de la ficha del proveedor; puedes cambiarlo.` : null);
  };
  const [paymentTerms, setPaymentTerms] = useState("30");
  const [expenseType, setExpenseType] = useState(String(prefill?.expenseType ?? 2));
  const [proposalNote, setProposalNote] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState("transfer");
  // El NCF decide si es factura o nota: la base lo clasifica igual al guardar.
  const [ncf, setNcf] = useState(prefill?.ncf ?? "");
  const documentKind = supplierDocumentKind(ncf);
  const isNote = documentKind !== "invoice";
  const isCreditNote = documentKind === "credit_note";
  const total = amounts.subtotal + amounts.itbis + amounts.taxes + amounts.tip;
  const previewAmounts: Record<string, number> = {
    inventory: amounts.subtotal + amounts.itbisToCost + amounts.taxes + amounts.tip,
    tax_receivable: Math.max(amounts.itbis - amounts.itbisToCost, 0),
    accounts_payable: total - retentions.itbis - retentions.isr
  };
  const expenseAccount = expense?.accounts.find((account) => account.id === expenseAccountId);
  const preview = expense?.postingRules
    .filter((rule) => rule.eventType === (isCreditNote ? "supplier_credit_note" : "purchase_credit"))
    .map((rule) => ({
      ...rule,
      account: rule.role === "inventory" ? (expenseAccount ? `${expenseAccount.code} · ${expenseAccount.name}` : null) : rule.account,
      amount: previewAmounts[rule.role] ?? 0
    }))
    .filter((line) => line.amount > 0) ?? [];
  if (expense && documentKind === "invoice") {
    const liability = expense.postingRules.find((rule) => rule.eventType === "supplier_payment_withholding" && rule.role === "withholding_payable")?.account ?? null;
    if (retentions.itbis > 0) preview.push({ eventType: "purchase_credit", role: "invoice_itbis_retained", side: "credit", account: liability ? `${liability} · ITBIS` : null, amount: retentions.itbis });
    if (retentions.isr > 0) preview.push({ eventType: "purchase_credit", role: "invoice_isr_retained", side: "credit", account: liability ? `${liability} · ISR` : null, amount: retentions.isr });
  }

  useEffect(() => {
    if (state.success) router.replace(expense ? "/finance/expenses" : "/impuestos/606");
  }, [router, state.success, expense]);

  return (
    <>
      {pendingPurchases.length ? (
        <section className="rounded-lg border border-warning/30 bg-warning/5 p-4">
          <h2 className="text-sm font-semibold">Compras de vehículos sin comprobante 606</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Estas compras del inventario tienen proveedor y nº de factura pero ningún 606 activo que las cubra. Ábrelas para precargar el formulario.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {pendingPurchases.map((purchase) => (
              <Button key={purchase.id} asChild size="sm" variant="outline">
                <Link href={`/impuestos/606/new?purchase_order=${purchase.id}`}>
                  {purchase.po_no} · {purchase.vehicleLabel} · {fmtMoney(purchase.total, purchase.currency)}
                </Link>
              </Button>
            ))}
          </div>
        </section>
      ) : null}
      {prefill ? (
        <section className="rounded-lg border border-info/30 bg-info/5 p-4 text-sm">
          Precargado desde <b>{prefill.poNo}</b> · {prefill.vehicleLabel}. Revisa los importes contra la factura y adjunta el soporte del proveedor antes de guardar.
        </section>
      ) : null}
      <form onSubmit={handleSubmit} onChange={(event) => {
        const fields = new FormData(event.currentTarget);
        const money = (name: string) => Number(fields.get(name)) || 0;
        setRetentions({ itbis: money("invoice_itbis_retained"), isr: money("invoice_isr_retained") });
        setAmounts({
          subtotal: money("amount_goods") + money("amount_services"),
          itbis: money("itbis_facturado"),
          taxes: money("isc") + money("other_taxes"),
          tip: money("legal_tip"),
          itbisToCost: money("itbis_to_cost")
        });
      }} className="space-y-8">
      {expense ? <input type="hidden" name="expense_mode" value="1" /> : null}
      {state.error ? <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{state.error}</p> : null}
      <section className="space-y-4 rounded-lg border p-4 sm:p-5">
        <div>
          <h2 className="font-semibold">Proveedor y comprobante</h2>
          <p className="text-sm text-muted-foreground">El documento y los datos fiscales se conservan como snapshot del período.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <HelpLabel help={expense ? "Proveedor al que se le debe la factura. Sin proveedor no se puede registrar el pago." : "Vincula la factura con un proveedor ya registrado. El nombre fiscal se guarda como snapshot."}>
              {expense ? "Proveedor *" : "Proveedor (opcional)"}
            </HelpLabel>
            <Select name="supplier_id" value={supplierId} onValueChange={selectSupplier}>
              <SelectTrigger><SelectValue placeholder={expense ? "Elige el proveedor" : "Sin proveedor vinculado"} /></SelectTrigger>
              <SelectContent>
                {expense ? null : <SelectItem value="__none">Sin proveedor vinculado</SelectItem>}
                {selectableSuppliers.map((supplier) => <SelectItem key={supplier.id} value={supplier.id}>{supplier.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button type="button" variant="link" size="sm" className="h-auto justify-start p-0" onClick={() => setSupplierDialogOpen(true)}>
              ¿No está en la lista? Crear un proveedor
            </Button>
            {proposalNote ? <p className="text-xs text-muted-foreground">{proposalNote}</p> : null}
          </div>
          <div className="grid gap-2">
            <HelpLabel htmlFor="supplier-name" help="Nombre o razón social exactamente como aparece en la factura.">Nombre del proveedor *</HelpLabel>
            <Input id="supplier-name" name="supplier_name" autoComplete="organization" value={supplierName} onChange={(event) => setSupplierName(event.target.value)} required />
          </div>
          <div className="grid gap-2">
            <HelpLabel help="Usa 1 para RNC y 2 para cédula, según el documento fiscal del proveedor.">Tipo de identificación del proveedor *</HelpLabel>
            <Select name="supplier_document_type" value={supplierDocumentType} onValueChange={setSupplierDocumentType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1">RNC</SelectItem>
                <SelectItem value="2">Cédula</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <HelpLabel htmlFor="supplier-document" help="Se cifra al guardarse. El B17 no se registra aquí: se emite desde el expediente 609.">RNC o cédula del proveedor</HelpLabel>
            <Input id="supplier-document" name="supplier_document" inputMode="numeric" placeholder="Sin guiones" value={supplierDocument} onChange={(event) => setSupplierDocument(event.target.value)} />
          </div>
          <div className="grid gap-2">
            <HelpLabel htmlFor="invoice-ncf" help="Escribe la secuencia completa del comprobante recibido.">NCF o e-NCF *</HelpLabel>
            <Input id="invoice-ncf" name="ncf" placeholder="B0100000001 o E3100000000001" value={ncf} onChange={(event) => setNcf(event.target.value.toUpperCase())} required />
          </div>
          <div className="grid gap-2">
            <HelpLabel htmlFor="modified-ncf" help="Obligatorio en una nota de crédito (B04, E34) o de débito (B03, E33): es la factura que modifica.">{isNote ? "NCF modificado *" : "NCF modificado (si es nota)"}</HelpLabel>
            <Input id="modified-ncf" name="modified_ncf" placeholder="Factura afectada" required={isNote} />
          </div>
          {isNote ? (
            <p className="rounded-md border border-info/30 bg-info/5 p-3 text-sm md:col-span-2">
              <b>{DOCUMENT_KIND_LABELS[documentKind]}.</b>{" "}
              {isCreditNote
                ? "No crea cuenta por pagar: reversa la compra y queda como crédito a favor del proveedor, que aplicas a sus cuentas por pagar desde Finanzas → Por pagar. Registra los importes en positivo."
                : "Se registra como una compra más: crea su propia cuenta por pagar y su asiento. Registra los importes en positivo."}
            </p>
          ) : null}
          <div className="grid gap-2">
            <HelpLabel htmlFor="issue-date" help="Fecha de emisión que aparece en la factura del proveedor.">Fecha del comprobante *</HelpLabel>
            <Input id="issue-date" name="issue_date" type="date" defaultValue={prefill?.issueDate ?? ""} required />
          </div>
          <div className="grid gap-2">
            <HelpLabel help="Clasifica la compra según las categorías oficiales del formato 606.">Tipo de bienes y servicios *</HelpLabel>
            <Select name="expense_type" value={expenseType} onValueChange={setExpenseType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {EXPENSE_TYPES.map(([value, label]) => <SelectItem key={value} value={String(value)}>{String(value).padStart(2, "0")} · {label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {expense ? null : (
            <div className="grid gap-2">
              <HelpLabel htmlFor="purchase-order" help="Relaciona este soporte fiscal con una orden interna de Autiva.">Orden de compra (opcional)</HelpLabel>
              <Select name="purchase_order_id" defaultValue={prefill?.purchaseOrderId ?? "__none"}>
                <SelectTrigger><SelectValue placeholder="Sin orden vinculada" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">Sin orden vinculada</SelectItem>
                  {purchaseOrders.map((order) => <SelectItem key={order.id} value={order.id}>{order.po_no}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="grid gap-2">
            <HelpLabel help="Verifica la aceptación del comprobante en DGII antes de incluirlo en un 606.">Estado de e-CF</HelpLabel>
            <Select name="ecf_status" defaultValue="pending_review">
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="pending_review">Pendiente de verificar</SelectItem>
                <SelectItem value="accepted">Aceptado en DGII</SelectItem>
                <SelectItem value="rejected">Rechazado por DGII</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Para NCF serie B este estado no aplica. Los e-CF sin aceptación verificada no se exportan.</p>
          </div>
          <div className="grid gap-2">
            <HelpLabel htmlFor="ecf-track-id" help="Número de seguimiento que DGII devuelve al recibir el e-CF.">TrackID (e-CF, si está disponible)</HelpLabel>
            <Input id="ecf-track-id" name="ecf_track_id" />
          </div>
          <div className="grid gap-2">
            <HelpLabel help="Adjunta PDF, imagen del comprobante o XML original de un e-CF. El archivo queda en almacenamiento privado.">Factura soporte *</HelpLabel>
            <Input name="source_file" type="file" accept=".pdf,.xml,.jpg,.jpeg,.png,application/pdf,application/xml,text/xml,image/jpeg,image/png" required />
            <p className="text-xs text-muted-foreground">Máximo 10 MB. Para e-CF, adjunta el XML original.</p>
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-lg border p-4 sm:p-5">
        <div>
          <h2 className="font-semibold">Importes para el 606</h2>
          <p className="text-sm text-muted-foreground">Registra los valores de la factura. No se estiman retenciones automáticamente.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="grid gap-2">
            <HelpLabel help="Selecciona la moneda que figura en el comprobante.">Moneda</HelpLabel>
            <Select name="currency" value={currency} onValueChange={(value) => setCurrency(value === "USD" ? "USD" : "DOP")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <HelpLabel htmlFor="exchange-rate" help="Para USD, registra la tasa aplicada al comprobante según la documentación contable del dealer.">Tasa DOP por unidad de moneda *</HelpLabel>
            <Input id="exchange-rate" name="exchange_rate" type="number" min="0.000001" step="0.000001" defaultValue="1" required />
          </div>
          <div className="grid gap-2">
            <HelpLabel help="Para pagos reales usa el botón Pago en la lista; esta opción sirve para el comprobante a crédito o sin evento de pago cargado.">Forma de pago de la factura</HelpLabel>
            <Select name="default_payment_form" defaultValue="4">
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {PAYMENT_FORMS.map(([value, label]) => <SelectItem key={value} value={String(value)}>{String(value).padStart(2, "0")} · {label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <MoneyInput id="amount-services" name="amount_services" label="Monto facturado en servicios" />
          <MoneyInput id="amount-goods" name="amount_goods" label="Monto facturado en bienes" defaultValue={prefill ? String(prefill.amountGoods) : "0"} />
          <MoneyInput id="itbis-invoiced" name="itbis_facturado" label="ITBIS facturado" defaultValue={prefill ? String(prefill.itbis) : "0"} />
          <MoneyInput id="itbis-proportionality" name="itbis_proportionality" label="ITBIS sujeto a proporcionalidad" />
          <MoneyInput id="itbis-cost" name="itbis_to_cost" label="ITBIS llevado al costo" />
          <MoneyInput id="isc" name="isc" label="Impuesto selectivo al consumo" />
          <MoneyInput id="other-taxes" name="other_taxes" label="Otros impuestos o tasas" />
          <MoneyInput id="legal-tip" name="legal_tip" label="Propina legal" />
        </div>
        <dl className="grid gap-3 rounded-md border p-3 text-sm sm:grid-cols-5">
          <div><dt>Subtotal</dt><dd>{fmtMoney(amounts.subtotal, currency)}</dd></div>
          <div><dt>ITBIS</dt><dd>{fmtMoney(amounts.itbis, currency)}</dd></div>
          <div><dt>ISC y otros impuestos</dt><dd>{fmtMoney(amounts.taxes, currency)}</dd></div>
          <div><dt>Propina legal</dt><dd>{fmtMoney(amounts.tip, currency)}</dd></div>
          <div className="font-semibold"><dt>Total</dt><dd>{fmtMoney(total, currency)}</dd></div>
        </dl>
        <p className="text-xs text-muted-foreground">DGII mantiene inactivos los campos de percepción de ITBIS e ISR hasta que una norma establezca ese régimen; por eso el 606 los reporta en cero.</p>
      </section>

      {expense ? (
        <section className="space-y-4 rounded-lg border p-4 sm:p-5">
          <label className="grid gap-1 text-sm">
            Nota o descripción
            <textarea name="note" maxLength={1000} rows={2} className="rounded-md border bg-background p-2" />
          </label>
          {documentKind === "invoice" ? (
            <fieldset className="grid gap-3 rounded-md border p-3 sm:grid-cols-3">
              <legend className="px-1 font-medium">Retenciones aplicadas al registrar</legend>
              <MoneyInput id="invoice-itbis-retained" name="invoice_itbis_retained" label="ITBIS retenido" />
              <MoneyInput id="invoice-isr-retained" name="invoice_isr_retained" label="ISR retenido" />
              <label className="grid gap-1 text-sm">
                Tipo de retención ISR
                <select name="invoice_isr_retention_type" required={retentions.isr > 0} className="h-9 rounded-md border bg-background px-2">
                  <option value="">Selecciona un tipo</option>
                  {ISR_RETENTION_TYPES.map(({ value, label }) => <option value={value} key={value}>{label}</option>)}
                </select>
              </label>
              <p className="text-sm sm:col-span-3">Neto por pagar: <strong>{fmtMoney(total - retentions.itbis - retentions.isr, currency)}</strong></p>
            </fieldset>
          ) : null}
          <div>
            <h2 className="font-semibold">Cuenta de gasto y pago</h2>
            <p className="text-sm text-muted-foreground">
              {isCreditNote
                ? "Al guardar se registra el asiento inverso de la compra: cuentas por pagar contra la cuenta de gasto y el ITBIS adelantado. No se crea cuenta por pagar ni condición de pago."
                : "Al guardar se registra el asiento de la factura y se crea la cuenta por pagar. Si indicas retenciones al registrar, la cuenta por pagar queda por el importe neto."}
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <HelpLabel help="Cuenta contable del gasto. El ITBIS llevado al costo, el ISC, los otros impuestos y la propina se suman a este gasto.">Cuenta de gasto *</HelpLabel>
              <Select name="expense_account_id" value={expenseAccountId} onValueChange={setExpenseAccountId}>
                <SelectTrigger><SelectValue placeholder="Elige la cuenta de gasto" /></SelectTrigger>
                <SelectContent>
                  {expense.accounts.length
                    ? expense.accounts.map((account) => <SelectItem key={account.id} value={account.id}>{account.code} · {account.name}</SelectItem>)
                    : <SelectItem value="__none" disabled>No hay cuentas de gasto activas</SelectItem>}
                </SelectContent>
              </Select>
            </div>
            {isCreditNote ? null : (
              <div className="grid gap-2">
                <HelpLabel help="De contado vence el día de la factura. A crédito, cuenta los días desde la fecha del comprobante.">Condición de pago *</HelpLabel>
                <Select name="payment_terms" value={paymentTerms} onValueChange={setPaymentTerms}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PAYMENT_TERMS.map((term) => <SelectItem key={term.value} value={term.value}>{term.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
            {!isCreditNote && paymentTerms === "cash" ? (
              <div className="grid gap-3 rounded-md border bg-muted/30 p-3 md:col-span-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input type="checkbox" name="pay_now" value="1" defaultChecked className="h-4 w-4 rounded border-primary" />
                  Pagarla ahora (queda pagada al registrarla)
                </label>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="grid gap-2">
                    <HelpLabel help="De dónde sale el dinero. El pago baja el saldo del banco o de la caja y deja un solo asiento.">Cómo se paga *</HelpLabel>
                    <Select name="pay_method" value={payMethod} onValueChange={setPayMethod}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {QUICK_PAYMENT_METHODS.map((method) => <SelectItem key={method.value} value={method.value}>{method.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  {payMethod === "cash" ? (
                    <div className="grid gap-2">
                      <HelpLabel help="Solo aparecen las cajas abiertas.">Caja *</HelpLabel>
                      <Select name="pay_cash_box_id">
                        <SelectTrigger><SelectValue placeholder="Elige la caja" /></SelectTrigger>
                        <SelectContent>
                          {expense.cashBoxes.length
                            ? expense.cashBoxes.map((box) => <SelectItem key={box.id} value={box.id}>{box.name} ({box.currency})</SelectItem>)
                            : <SelectItem value="__none" disabled>No hay cajas abiertas</SelectItem>}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : (
                    <>
                      <div className="grid gap-2">
                        <HelpLabel help="La cuenta debe estar en la misma moneda de la factura.">Cuenta bancaria *</HelpLabel>
                        <Select name="pay_bank_account_id">
                          <SelectTrigger><SelectValue placeholder="Elige la cuenta" /></SelectTrigger>
                          <SelectContent>
                            {expense.bankAccounts.length
                              ? expense.bankAccounts.map((bank) => <SelectItem key={bank.id} value={bank.id}>{bank.name} ({bank.currency})</SelectItem>)
                              : <SelectItem value="__none" disabled>No hay cuentas bancarias activas</SelectItem>}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid gap-2 md:col-span-2">
                        <HelpLabel htmlFor="pay-reference" help={payMethod === "check" ? "Número del cheque: obligatorio y único por cuenta bancaria." : "Número de la operación (opcional)."}>{payMethod === "check" ? "N.º de cheque *" : "Referencia"}</HelpLabel>
                        <Input id="pay-reference" name="pay_reference" maxLength={80} autoComplete="off" required={payMethod === "check"} />
                      </div>
                    </>
                  )}
                </div>
                 <p className="text-xs text-muted-foreground">El pago inmediato se registra por el total neto de las retenciones indicadas.</p>
              </div>
            ) : null}
            {!isCreditNote && paymentTerms === "custom" ? (
              <div className="grid gap-2">
                <HelpLabel htmlFor="due-date" help="Fecha límite para pagar la factura.">Vence *</HelpLabel>
                <Input id="due-date" name="due_date" type="date" required />
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

       {expense ? (
         <section className="space-y-2 rounded-lg border p-4">
           <h2 className="font-semibold">Vista previa del asiento</h2>
           <p className="text-sm text-muted-foreground">Estimación del asiento de la factura. Un pago de contado genera un asiento separado.</p>
           {preview.length ? (
             <table className="w-full text-sm">
               <thead><tr className="border-b text-left"><th>Cuenta</th><th className="text-right">Débito</th><th className="text-right">Crédito</th></tr></thead>
               <tbody>{preview.map((line) => (
                 <tr key={line.role}>
                   <td>{line.account ?? (line.role === "inventory" ? "Selecciona la cuenta de gasto" : "Cuenta contable sin configurar")}</td>
                   <td className="text-right">{line.side === "debit" ? fmtMoney(line.amount, currency) : "—"}</td>
                   <td className="text-right">{line.side === "credit" ? fmtMoney(line.amount, currency) : "—"}</td>
                 </tr>
               ))}</tbody>
             </table>
           ) : <p className="text-sm text-muted-foreground">{total > 0 ? "No hay reglas contables disponibles para este comprobante." : "Introduce los importes del comprobante."}</p>}
         </section>
       ) : null}
       <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Guardando…" : isNote ? `Registrar ${DOCUMENT_KIND_LABELS[documentKind].toLowerCase()}` : expense ? "Registrar factura de gasto" : "Guardar factura de proveedor"}</Button>
        <Button type="button" variant="outline" onClick={() => router.back()}>Volver</Button>
      </div>
    </form>
    {/* Fuera del <form>: un envío dentro de él subiría hasta este formulario y guardaría la factura. */}
    <NewSupplierDialog
      open={supplierDialogOpen}
      onOpenChange={setSupplierDialogOpen}
      onSelected={(supplier) => {
        setCreatedSuppliers((current) => (current.some((c) => c.id === supplier.id) ? current : [...current, { id: supplier.id, name: supplier.name, rnc: supplier.document }]));
        setSupplierId(supplier.id);
        setSupplierName(supplier.name);
        setSupplierDocumentType(supplier.documentType === "cedula" ? "2" : "1");
        setSupplierDocument(supplier.document);
      }}
    />
    </>
  );
}

function MoneyInput({ id, name, label, defaultValue = "0" }: { id: string; name: string; label: string; defaultValue?: string }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={name} type="number" min="0" step="0.01" defaultValue={defaultValue} required />
    </div>
  );
}
