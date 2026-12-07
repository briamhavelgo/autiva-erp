"use client";

import Link from "next/link";
import { Button, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { DataTable, type Column } from "@/components/data-table";
import { RoleGate } from "@/components/role-gate";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate, fmtMoneyDecimal } from "@/lib/format";
import { installmentSettlement } from "@/lib/receivable-installments";
import { receiptRowMethod, type ReceiptRow } from "@/lib/receivable-receipt-lines";
import { ReceiptDialog, VoidReceiptDialog, type BankAccountOption, type CashBoxOption } from "../../finance-forms";

export interface ReceivableDetailData {
  id: string;
  customer: string | null;
  customerPhone: string | null;
  orderNo: string | null;
  orderId: string | null;
  currency: string;
  principal: number;
  interest: number;
  total: number;
  paid: number;
  remaining: number;
  startDate: string;
  termMonths: number;
  nextDueDate: string | null;
  status: string;
}

export interface InstallmentRow {
  id: string;
  dueDate: string;
  amount: number;
  paid: number;
  remaining: number;
  itbisRetained: number;
  status: string;
  paymentId: string;
}

const METHOD_LABELS: Record<string, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  card: "Tarjeta",
  check: "Cheque",
  other: "Otro"
};

const installmentColumns = (role: string, receivableId: string, currency: string, today: string, cashBoxes: CashBoxOption[], bankAccounts: BankAccountOption[]): Column<InstallmentRow>[] => [
  { key: "dueDate", header: "Vence", sortValue: (a) => a.dueDate, cell: (a) => fmtDate(a.dueDate) },
  { key: "amount", header: "Cuota", className: "text-right", sortValue: (a) => a.amount, cell: (a) => fmtMoneyDecimal(a.amount, currency) },
  { key: "paid", header: "Pagado", className: "text-right", sortValue: (a) => a.paid, cell: (a) => <span className="text-success">{fmtMoneyDecimal(a.paid, currency)}</span> },
  { key: "remaining", header: "Pendiente", className: "text-right", sortValue: (a) => a.remaining, cell: (a) => <span className="text-destructive">{fmtMoneyDecimal(a.remaining, currency)}</span> },
  { key: "itbisRetained", header: "ITBIS ret.", className: "text-right", cell: (a) => (a.itbisRetained > 0 ? fmtMoneyDecimal(a.itbisRetained, currency) : "-") },
  {
    key: "status",
    header: "Estado",
    sortValue: (a) => a.status,
    cell: (a) => (
      <StatusBadge
        value={a.status}
        variants={{ paid: "success", pending: "warning", overdue: "destructive", adjusted: "info" }}
        labels={{ paid: "Saldada", pending: "Pendiente", overdue: "Vencida", adjusted: "Ajustada" }}
        fallback="outline"
      />
    )
  },
  {
    key: "action",
    header: "Cobrar",
    cell: (a) => {
      const settlement = installmentSettlement(a.status, a.remaining);
      return settlement === "collectible" ? (
        <RoleGate role={role} module="finance">
          <ReceiptDialog
            receivableId={receivableId}
            amortizationId={a.id}
            receiptId={a.paymentId}
            currency={currency}
            remaining={a.remaining}
            today={today}
            cashBoxes={cashBoxes}
            bankAccounts={bankAccounts}
          />
        </RoleGate>
      ) : <span className="text-xs text-muted-foreground">{settlement === "adjusted" ? "Ajustada" : settlement === "paid" ? "Saldada" : "No cobrable"}</span>;
    }
  }
];

const receiptColumns = (role: string, receivableId: string, currency: string): Column<ReceiptRow>[] => [
  { key: "date", header: "Fecha del cobro", sortValue: (r) => r.date, cell: (r) => fmtDate(r.date) },
  {
    key: "amount",
    header: "Recibido",
    className: "text-right",
    sortValue: (r) => r.amount,
    cell: (r) => (
      <div className="text-right">
        <span className="text-success">{fmtMoneyDecimal(r.amount, currency)}</span>
        {r.lines.length > 1 ? (
          <ul className="text-xs text-muted-foreground">
            {r.lines.map((line) => <li key={line.id}>{METHOD_LABELS[line.method] ?? line.method} {fmtMoneyDecimal(line.amount, currency)}</li>)}
          </ul>
        ) : null}
      </div>
    )
  },
  { key: "itbisRetained", header: "ITBIS retenido", className: "text-right", cell: (r) => (r.itbisRetained > 0 ? fmtMoneyDecimal(r.itbisRetained, currency) : "-") },
  { key: "method", header: "Método", sortValue: (r) => receiptRowMethod(r, METHOD_LABELS), cell: (r) => receiptRowMethod(r, METHOD_LABELS) },
  {
    key: "destination",
    header: "Entró a",
    cell: (r) => {
      const entries = r.lines.map((line) => [line.destination, line.reference].filter(Boolean).join(" · ")).filter(Boolean);
      return entries.length > 0 ? <ul>{entries.map((entry, index) => <li key={index}>{entry}</li>)}</ul> : "-";
    }
  },
  { key: "note", header: "Nota", cell: (r) => <span className="max-w-[220px] truncate text-muted-foreground">{r.note ?? "-"}</span> },
  { key: "createdBy", header: "Registrado por", cell: (r) => r.createdBy ?? "-" },
  { key: "createdAt", header: "Registrado", sortValue: (r) => r.createdAt, cell: (r) => <span className="whitespace-nowrap text-xs">{fmtDate(r.createdAt)}</span> },
  {
    key: "void",
    header: "Anular",
    cell: (r) =>
      r.canVoid ? (
        <RoleGate role={role} module="finance">
          <VoidReceiptDialog receiptId={r.receiptId} paymentId={r.paymentId} receivableId={receivableId} />
        </RoleGate>
      ) : (
        <span className="text-xs text-muted-foreground">No anulable</span>
      )
  }
];

export function ReceivableDetail({
  role,
  receivable,
  amortizations,
  payments,
  cashBoxes,
  bankAccounts,
  today
}: {
  role: string;
  receivable: ReceivableDetailData;
  amortizations: InstallmentRow[];
  payments: ReceiptRow[];
  cashBoxes: CashBoxOption[];
  bankAccounts: BankAccountOption[];
  today: string;
}) {
  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Button asChild variant="outline" size="sm">
          <Link href="/finance">Volver a finanzas</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Resumen</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
          <p className="flex justify-between"><span className="text-muted-foreground">Cliente</span><span>{receivable.customer ?? "Consumidor final"}</span></p>
          <p className="flex justify-between"><span className="text-muted-foreground">Teléfono</span><span>{receivable.customerPhone ?? "-"}</span></p>
          <p className="flex justify-between">
            <span className="text-muted-foreground">Orden</span>
            {receivable.orderId ? (
              <Link href={`/sales/${receivable.orderId}`} className="text-brand hover:underline">{receivable.orderNo ?? "Ver orden"}</Link>
            ) : (
              <span>-</span>
            )}
          </p>
          <p className="flex justify-between"><span className="text-muted-foreground">Moneda</span><span>{receivable.currency}</span></p>
          <p className="flex justify-between"><span className="text-muted-foreground">Inicio</span><span>{fmtDate(receivable.startDate)} · {receivable.termMonths} meses</span></p>
          <p className="flex justify-between"><span className="text-muted-foreground">Principal</span><span>{fmtMoneyDecimal(receivable.principal, receivable.currency)}</span></p>
          <p className="flex justify-between"><span className="text-muted-foreground">Interés</span><span>{fmtMoneyDecimal(receivable.interest, receivable.currency)}</span></p>
          <p className="flex justify-between"><span className="text-muted-foreground">Total</span><b>{fmtMoneyDecimal(receivable.total, receivable.currency)}</b></p>
          <p className="flex justify-between"><span className="text-muted-foreground">Pagado</span><span className="text-success">{fmtMoneyDecimal(receivable.paid, receivable.currency)}</span></p>
          <p className="flex justify-between"><span className="text-muted-foreground">Pendiente</span><span className="text-destructive">{fmtMoneyDecimal(receivable.remaining, receivable.currency)}</span></p>
          <p className="flex justify-between"><span className="text-muted-foreground">Próxima cuota</span><span>{receivable.nextDueDate ? fmtDate(receivable.nextDueDate) : "-"}</span></p>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Estado</span>
            <StatusBadge
              value={receivable.status}
              variants={{ active: "info", paid: "success", cancelled: "outline", defaulted: "destructive" }}
              labels={{ active: "Activa", paid: "Pagada", cancelled: "Cerrada", defaulted: "Vencida" }}
              fallback="outline"
            />
          </div>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Cuotas</h2>
        <DataTable
          data={amortizations}
          columns={installmentColumns(role, receivable.id, receivable.currency, today, cashBoxes, bankAccounts)}
          emptyTitle="Sin cuotas registradas"
          pageSize={12}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Historial de pagos</h2>
        <DataTable
          data={payments}
          columns={receiptColumns(role, receivable.id, receivable.currency)}
          emptyTitle="Sin cobros registrados"
          pageSize={10}
        />
      </section>
    </div>
  );
}
