"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Input, Label } from "@autiva/ui/components";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { Can } from "@/components/permissions-context";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate, fmtMoney } from "@/lib/format";
import {
  CREDIT_NOTE_STATUS_LABELS,
  CREDIT_NOTE_STATUS_VARIANTS,
  eligiblePayablesForCreditNote,
  proposedApplicationAmount,
  type CreditNoteStatus
} from "@/lib/supplier-credit-note";
import { applySupplierCreditNoteAction } from "./actions";
import type { AdvancePayableOption } from "./supplier-advances-section";

export interface SupplierCreditNoteRow {
  id: string;
  supplier_id: string;
  supplier: string | null;
  ncf: string;
  modified_ncf: string | null;
  date: string;
  amount: number;
  applied: number;
  available: number;
  currency: string;
  status: CreditNoteStatus;
  /** Llave de idempotencia de la próxima aplicación de esta nota. */
  application_id: string;
}

const selectClass = "h-9 rounded-md border bg-background px-3 text-sm";

function ApplyCreditNoteDialog({ note, payables, today }: { note: SupplierCreditNoteRow; payables: AdvancePayableOption[]; today: string }) {
  const options = eligiblePayablesForCreditNote(note, payables);
  const [payableId, setPayableId] = useState(options[0]?.id ?? "");
  const selected = options.find((option) => option.id === payableId);
  const [amount, setAmount] = useState(() => (options[0] ? proposedApplicationAmount(note.available, options[0].remaining).toFixed(2) : ""));
  const max = selected ? proposedApplicationAmount(note.available, selected.remaining) : note.available;

  return (
    <FormDialog
      title="Aplicar nota de crédito"
      description={`Disponible ${fmtMoney(note.available, note.currency)} de la nota ${note.ncf}. Baja el saldo de la cuenta por pagar; no mueve dinero del banco ni de la caja y no genera otro asiento.`}
      action={applySupplierCreditNoteAction}
      submitLabel="Aplicar nota de crédito"
      hiddenInputs={[{ name: "credit_note_id", value: note.id }, { name: "payment_id", value: note.application_id }]}
      trigger={<Button size="sm" variant="outline">Aplicar</Button>}
    >
      <div className="grid gap-3">
        <div className="grid gap-2">
          <Label htmlFor={`credit-note-payable-${note.id}`}>Cuenta por pagar *</Label>
          <select
            id={`credit-note-payable-${note.id}`}
            name="payable_id"
            required
            value={payableId}
            onChange={(event) => {
              setPayableId(event.target.value);
              const next = options.find((option) => option.id === event.target.value);
              if (next) setAmount(proposedApplicationAmount(note.available, next.remaining).toFixed(2));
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
            <Label htmlFor={`credit-note-amount-${note.id}`}>Monto a aplicar ({note.currency}) *</Label>
            <Input
              id={`credit-note-amount-${note.id}`}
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
            <Label htmlFor={`credit-note-date-${note.id}`}>Fecha *</Label>
            <Input id={`credit-note-date-${note.id}`} name="applied_on" type="date" min={note.date} defaultValue={today < note.date ? note.date : today} required />
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`credit-note-note-${note.id}`}>Nota</Label>
          <Input id={`credit-note-note-${note.id}`} name="note" maxLength={500} />
        </div>
      </div>
    </FormDialog>
  );
}

const creditNoteColumns = (role: string, payables: AdvancePayableOption[], today: string): Column<SupplierCreditNoteRow>[] => [
  { key: "date", header: "Fecha", sortValue: (n) => n.date, cell: (n) => fmtDate(n.date) },
  { key: "supplier", header: "Proveedor", sortValue: (n) => n.supplier ?? "", cell: (n) => <span className="font-medium">{n.supplier ?? "-"}</span> },
  { key: "ncf", header: "NCF", cell: (n) => <span className="font-mono text-xs">{n.ncf}</span> },
  { key: "modified", header: "Factura afectada", hideOnMobile: true, cell: (n) => <span className="font-mono text-xs text-muted-foreground">{n.modified_ncf ?? "-"}</span> },
  { key: "amount", header: "Monto", className: "text-right", sortValue: (n) => n.amount, cell: (n) => fmtMoney(n.amount, n.currency) },
  { key: "applied", header: "Aplicado", className: "text-right", sortValue: (n) => n.applied, cell: (n) => fmtMoney(n.applied, n.currency) },
  { key: "available", header: "Disponible", className: "text-right", sortValue: (n) => n.available, cell: (n) => <span className="font-medium">{fmtMoney(n.available, n.currency)}</span> },
  { key: "status", header: "Estado", sortValue: (n) => n.status, cell: (n) => <StatusBadge value={n.status} variants={CREDIT_NOTE_STATUS_VARIANTS} labels={CREDIT_NOTE_STATUS_LABELS} /> },
  {
    key: "action",
    header: "Acción",
    cell: (n) => (
      <div className="flex flex-wrap items-center gap-1">
        <Button asChild size="sm" variant="ghost"><Link href={`/finance/expenses/${n.id}`}>Ver</Link></Button>
        {n.status !== "voided" && n.available > 0 ? (
          <Can permission="finance.supplier_payments">
            <ApplyCreditNoteDialog key={`${n.id}:${n.applied}`} note={n} payables={payables} today={today} />
          </Can>
        ) : null}
      </div>
    )
  }
];

/** Notas de crédito de proveedores y su aplicación a cuentas por pagar. Se registran en Facturas de gasto. */
export function SupplierCreditNotesSection({
  role,
  notes,
  payables,
  today
}: {
  role: string;
  notes: SupplierCreditNoteRow[];
  payables: AdvancePayableOption[];
  today: string;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold">Notas de crédito de proveedores</h2>
        <p className="text-sm text-muted-foreground">
          Crédito a favor del proveedor (B04 o E34). Se registra en Facturas de gasto y se aplica a las cuentas por pagar del mismo proveedor y moneda.
        </p>
      </div>
      <DataTable
        data={notes}
        columns={creditNoteColumns(role, payables, today)}
        searchKeys={["supplier", "ncf"]}
        emptyTitle="Sin notas de crédito de proveedores"
        pageSize={10}
      />
    </section>
  );
}
