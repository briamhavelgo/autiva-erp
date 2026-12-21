"use client";

import { useState } from "react";
import { Button, Input, Label } from "@autiva/ui/components";
import { Plus } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { Can } from "@/components/permissions-context";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate, fmtMoney } from "@/lib/format";
import {
  ADVANCE_METHODS,
  ADVANCE_STATUS_LABELS,
  ADVANCE_STATUS_VARIANTS,
  eligiblePayablesForAdvance,
  proposedApplicationAmount,
  type AdvanceStatus
} from "@/lib/supplier-advance";
import { applySupplierAdvanceAction, registerSupplierAdvanceAction, voidSupplierAdvanceAction } from "./actions";
import type { BankAccountOption, CashBoxOption } from "./finance-forms";

export interface SupplierAdvanceRow {
  id: string;
  supplier_id: string;
  supplier: string | null;
  date: string;
  amount: number;
  applied: number;
  available: number;
  currency: string;
  method: string;
  reference: string | null;
  source: string | null;
  note: string | null;
  void_reason: string | null;
  status: AdvanceStatus;
  /** Llave de idempotencia de la próxima aplicación de este anticipo. */
  application_id: string;
}

export interface AdvancePayableOption {
  id: string;
  description: string | null;
  supplier_id: string | null;
  currency: string;
  status: string;
  remaining: number;
}

const selectClass = "h-9 rounded-md border bg-background px-3 text-sm";
const METHOD_LABELS = Object.fromEntries(ADVANCE_METHODS.map((method) => [method.value, method.label])) as Record<string, string>;

function NewAdvanceDialog({
  advanceId,
  suppliers,
  cashBoxes,
  bankAccounts,
  today
}: {
  advanceId: string;
  suppliers: { id: string; name: string }[];
  cashBoxes: CashBoxOption[];
  bankAccounts: BankAccountOption[];
  today: string;
}) {
  const [method, setMethod] = useState("transfer");
  const [bankId, setBankId] = useState("");
  const [boxId, setBoxId] = useState("");
  const isCash = method === "cash";
  const currency = isCash ? cashBoxes.find((box) => box.id === boxId)?.currency : bankAccounts.find((bank) => bank.id === bankId)?.currency;

  return (
    <FormDialog
      title="Nuevo anticipo a proveedor"
      description="El dinero sale del banco o de la caja que elijas y queda como saldo a favor del proveedor. Después lo aplicas a sus cuentas por pagar."
      action={registerSupplierAdvanceAction}
      submitLabel="Registrar anticipo"
      hiddenInputs={[{ name: "advance_id", value: advanceId }]}
      onSuccess={() => { setBankId(""); setBoxId(""); }}
      trigger={<Button><Plus /> Nuevo anticipo</Button>}
    >
      <div className="grid gap-3">
        <div className="grid gap-2">
          <Label htmlFor="advance-supplier">Proveedor *</Label>
          <select id="advance-supplier" name="supplier_id" required defaultValue="" className={selectClass}>
            <option value="" disabled>Selecciona el proveedor</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="advance-date">Fecha *</Label>
            <Input id="advance-date" name="advance_date" type="date" defaultValue={today} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="advance-amount">Monto{currency ? ` (${currency})` : ""} *</Label>
            <Input id="advance-amount" name="amount" type="number" min="0.01" step="0.01" required />
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="advance-method">Cómo se entrega *</Label>
          <select
            id="advance-method"
            name="method"
            value={method}
            onChange={(event) => { setMethod(event.target.value); setBankId(""); setBoxId(""); }}
            className={selectClass}
          >
            {ADVANCE_METHODS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </div>
        {isCash ? (
          <div className="grid gap-2">
            <Label htmlFor="advance-cash-box">Caja de efectivo *</Label>
            <select id="advance-cash-box" name="cash_box_id" required value={boxId} onChange={(event) => setBoxId(event.target.value)} className={selectClass}>
              <option value="">Selecciona la caja</option>
              {cashBoxes.map((box) => <option key={box.id} value={box.id}>{box.name} ({box.currency})</option>)}
            </select>
            {cashBoxes.length === 0 ? <p className="text-xs text-destructive">No hay cajas abiertas.</p> : null}
          </div>
        ) : (
          <>
            <div className="grid gap-2">
              <Label htmlFor="advance-bank">Cuenta bancaria *</Label>
              <select id="advance-bank" name="bank_account_id" required value={bankId} onChange={(event) => setBankId(event.target.value)} className={selectClass}>
                <option value="">Selecciona la cuenta</option>
                {bankAccounts.map((bank) => <option key={bank.id} value={bank.id}>{bank.name} ({bank.currency})</option>)}
              </select>
              {bankAccounts.length === 0 ? <p className="text-xs text-destructive">No hay cuentas bancarias activas.</p> : null}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="advance-reference">{method === "check" ? "Nº de cheque" : "Referencia"}</Label>
              <Input id="advance-reference" name="reference" maxLength={80} autoComplete="off" />
            </div>
          </>
        )}
        {currency === "USD" ? (
          <div className="grid gap-2">
            <Label htmlFor="advance-rate">Tasa DOP por dólar *</Label>
            <Input id="advance-rate" name="exchange_rate" type="number" min="0" step="0.000001" required />
            <p className="text-xs text-muted-foreground">El asiento convierte el anticipo a pesos con esta tasa; al aplicarlo se usa la misma.</p>
          </div>
        ) : null}
        <div className="grid gap-2">
          <Label htmlFor="advance-note">Concepto</Label>
          <Input id="advance-note" name="note" maxLength={500} placeholder="Para qué se entrega el anticipo" />
        </div>
      </div>
    </FormDialog>
  );
}

function ApplyAdvanceDialog({ advance, payables, today }: { advance: SupplierAdvanceRow; payables: AdvancePayableOption[]; today: string }) {
  const options = eligiblePayablesForAdvance(advance, payables);
  const [payableId, setPayableId] = useState(options[0]?.id ?? "");
  const selected = options.find((option) => option.id === payableId);
  const [amount, setAmount] = useState(() => (options[0] ? proposedApplicationAmount(advance.available, options[0].remaining).toFixed(2) : ""));
  const max = selected ? proposedApplicationAmount(advance.available, selected.remaining) : advance.available;

  return (
    <FormDialog
      title="Aplicar anticipo"
      description={`Disponible ${fmtMoney(advance.available, advance.currency)} de ${advance.supplier ?? "el proveedor"}. Baja el saldo de la cuenta por pagar; no mueve dinero del banco ni de la caja.`}
      action={applySupplierAdvanceAction}
      submitLabel="Aplicar anticipo"
      hiddenInputs={[{ name: "advance_id", value: advance.id }, { name: "payment_id", value: advance.application_id }]}
      trigger={<Button size="sm" variant="outline">Aplicar</Button>}
    >
      <div className="grid gap-3">
        <div className="grid gap-2">
          <Label htmlFor={`apply-payable-${advance.id}`}>Cuenta por pagar *</Label>
          <select
            id={`apply-payable-${advance.id}`}
            name="payable_id"
            required
            value={payableId}
            onChange={(event) => {
              setPayableId(event.target.value);
              const next = options.find((option) => option.id === event.target.value);
              if (next) setAmount(proposedApplicationAmount(advance.available, next.remaining).toFixed(2));
            }}
            className={selectClass}
          >
            {options.length === 0 ? <option value="">Sin cuentas por pagar elegibles</option> : null}
            {options.map((option) => (
              <option key={option.id} value={option.id}>{(option.description ?? "Cuenta por pagar")} · pendiente {fmtMoney(option.remaining, option.currency)}</option>
            ))}
          </select>
          {options.length === 0 ? <p className="text-xs text-muted-foreground">Solo se aplica a cuentas abiertas del mismo proveedor y moneda.</p> : null}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor={`apply-amount-${advance.id}`}>Monto a aplicar ({advance.currency}) *</Label>
            <Input
              id={`apply-amount-${advance.id}`}
              name="amount"
              type="number"
              min="0.01"
              max={max > 0 ? max : undefined}
              step="0.01"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              required
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`apply-date-${advance.id}`}>Fecha *</Label>
            <Input id={`apply-date-${advance.id}`} name="applied_on" type="date" min={advance.date} defaultValue={today < advance.date ? advance.date : today} required />
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`apply-note-${advance.id}`}>Nota</Label>
          <Input id={`apply-note-${advance.id}`} name="note" maxLength={500} />
        </div>
      </div>
    </FormDialog>
  );
}

function VoidAdvanceDialog({ advanceId }: { advanceId: string }) {
  return (
    <FormDialog
      title="Anular anticipo"
      description="El dinero vuelve al banco o a la caja y se reversa el asiento. Si ya se aplicó a una cuenta por pagar, anula primero esa aplicación desde los pagos de la cuenta."
      action={voidSupplierAdvanceAction}
      submitLabel="Anular anticipo"
      hiddenInputs={[{ name: "advance_id", value: advanceId }]}
      trigger={<Button size="sm" variant="ghost">Anular</Button>}
    >
      <div className="grid gap-2">
        <Label htmlFor={`void-advance-${advanceId}`}>Motivo *</Label>
        <Input id={`void-advance-${advanceId}`} name="reason" required minLength={5} maxLength={300} autoComplete="off" />
      </div>
    </FormDialog>
  );
}

const advanceColumns = (role: string, payables: AdvancePayableOption[], today: string): Column<SupplierAdvanceRow>[] => [
  { key: "date", header: "Fecha", sortValue: (a) => a.date, cell: (a) => fmtDate(a.date) },
  { key: "supplier", header: "Proveedor", sortValue: (a) => a.supplier ?? "", cell: (a) => <span className="font-medium">{a.supplier ?? "-"}</span> },
  { key: "amount", header: "Monto", className: "text-right", sortValue: (a) => a.amount, cell: (a) => fmtMoney(a.amount, a.currency) },
  { key: "applied", header: "Aplicado", className: "text-right", sortValue: (a) => a.applied, cell: (a) => fmtMoney(a.applied, a.currency) },
  { key: "available", header: "Disponible", className: "text-right", sortValue: (a) => a.available, cell: (a) => <span className="font-medium">{fmtMoney(a.available, a.currency)}</span> },
  { key: "status", header: "Estado", sortValue: (a) => a.status, cell: (a) => <StatusBadge value={a.status} variants={ADVANCE_STATUS_VARIANTS} labels={ADVANCE_STATUS_LABELS} /> },
  {
    key: "source",
    header: "Entregado por",
    hideOnMobile: true,
    cell: (a) => (
      <span className="text-muted-foreground">
        {METHOD_LABELS[a.method] ?? a.method}{a.source ? ` · ${a.source}` : ""}{a.reference ? ` · ${a.reference}` : ""}
      </span>
    )
  },
  {
    key: "action",
    header: "Acción",
    cell: (a) => a.status === "voided" ? (
      <span className="text-xs text-muted-foreground" title={a.void_reason ?? undefined}>Anulado</span>
    ) : (
      <Can permission="finance.supplier_payments">
        <div className="flex flex-wrap items-center gap-1">
          {a.available > 0 ? <ApplyAdvanceDialog key={`${a.id}:${a.applied}`} advance={a} payables={payables} today={today} /> : null}
          {a.applied === 0 ? <VoidAdvanceDialog advanceId={a.id} /> : null}
        </div>
      </Can>
    )
  }
];

/** Anticipos entregados a proveedores y su aplicación a cuentas por pagar. */
export function SupplierAdvancesSection({
  role,
  advances,
  payables,
  suppliers,
  cashBoxes,
  bankAccounts,
  newAdvanceId,
  today
}: {
  role: string;
  advances: SupplierAdvanceRow[];
  payables: AdvancePayableOption[];
  suppliers: { id: string; name: string }[];
  cashBoxes: CashBoxOption[];
  bankAccounts: BankAccountOption[];
  newAdvanceId: string;
  today: string;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold">Anticipos a proveedores</h2>
        <p className="text-sm text-muted-foreground">Dinero entregado antes de la factura. Se aplica a las cuentas por pagar del mismo proveedor y moneda.</p>
      </div>
      <DataTable
        data={advances}
        columns={advanceColumns(role, payables, today)}
        searchKeys={["supplier", "reference"]}
        emptyTitle="Sin anticipos a proveedores"
        pageSize={10}
        toolbar={
          <Can permission="finance.supplier_payments">
            <NewAdvanceDialog advanceId={newAdvanceId} suppliers={suppliers} cashBoxes={cashBoxes} bankAccounts={bankAccounts} today={today} />
          </Can>
        }
      />
    </section>
  );
}
