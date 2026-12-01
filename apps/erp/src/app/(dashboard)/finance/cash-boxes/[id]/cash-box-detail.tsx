"use client";

import { Button, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { DataTable, type Column } from "@/components/data-table";
import { RoleGate } from "@/components/role-gate";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate, fmtMoney } from "@/lib/format";
import {
  CloseCashBoxDialog,
  EditCashBoxDialog,
  OpenCashBoxButton,
  ToggleCashBoxActiveButton,
  VoidTransactionButton,
  VoidTransferButton,
  type AccountingAccountOption,
  type BranchOption
} from "../../finance-forms";

interface MovementRow {
  id: string;
  date: string;
  type: string;
  amount: number;
  currency: string;
  counterparty: string | null;
  note: string | null;
  record_status: string;
  void_reason: string | null;
  origin_type: string;
  transfer_group_id: string | null;
  createdBy: string | null;
}

interface AuditRow {
  id: string;
  openedAt: string;
  closedAt: string;
  openedBy: string | null;
  closedBy: string | null;
  openingBalance: number;
  expectedBalance: number;
  countedBalance: number;
  difference: number;
  notes: string | null;
}

interface BoxDetail {
  id: string;
  name: string;
  branchId: string | null;
  branch: string | null;
  balance: number;
  opening_balance: number;
  currency: string;
  is_active: boolean;
  open_at: string | null;
  closed_at: string | null;
  accounting_account_id: string | null;
  adjustment_account_id: string | null;
}

const movementColumns = (canVoid: boolean, role: string): Column<MovementRow>[] => [
  { key: "date", header: "Fecha", sortValue: (m) => m.date, cell: (m) => <span className="whitespace-nowrap text-xs">{fmtDate(m.date)}</span> },
  {
    key: "type",
    header: "Tipo",
    sortValue: (m) => m.type,
    cell: (m) => (
      <StatusBadge
        value={m.type}
        variants={{ income: "success", expense: "destructive" }}
        labels={{ income: "Ingreso", expense: "Egreso" }}
        fallback="outline"
      />
    )
  },
  {
    key: "amount",
    header: "Monto",
    className: "text-right",
    sortValue: (m) => m.amount,
    cell: (m) => (
      <span className={`font-medium ${m.record_status === "voided" ? "text-muted-foreground line-through" : m.type === "income" ? "text-success" : "text-destructive"}`}>
        {m.type === "income" ? "+" : "-"}{fmtMoney(m.amount, m.currency)}
      </span>
    )
  },
  { key: "counterparty", header: "Beneficiario", hideOnMobile: true, cell: (m) => <span className="text-muted-foreground">{m.counterparty ?? "-"}</span> },
  { key: "note", header: "Concepto", cell: (m) => <span className="max-w-[240px] truncate text-muted-foreground">{m.note ?? "-"}</span> },
  { key: "createdBy", header: "Registrado por", hideOnMobile: true, cell: (m) => <span className="text-muted-foreground">{m.createdBy ?? "-"}</span> },
  {
    key: "status",
    header: "Estado",
    cell: (m) => (
      <StatusBadge
        value={m.record_status}
        variants={{ active: "success", voided: "outline" }}
        labels={{ active: "Activo", voided: "Anulado" }}
        fallback="outline"
      />
    )
  },
  {
    key: "action",
    header: "Acción",
    cell: (m) =>
      m.record_status === "voided" ? (
        <span className="text-xs text-muted-foreground" title={m.void_reason ?? undefined}>Anulado</span>
      ) : m.origin_type === "transfer_leg" && m.transfer_group_id ? (
        m.type === "expense" ? <VoidTransferButton transferGroupId={m.transfer_group_id} /> : <span className="text-xs text-muted-foreground">Anulación desde la otra pata</span>
      ) : m.origin_type === "automatic" ? (
        <Button size="sm" variant="outline" disabled title="Se anula desde su operación de origen">Anular</Button>
      ) : canVoid ? (
        <RoleGate role={role} module="finance">
          <VoidTransactionButton transactionId={m.id} />
        </RoleGate>
      ) : (
        <span className="text-xs text-muted-foreground">Caja cerrada</span>
      )
  }
];

const auditColumns = (currency: string): Column<AuditRow>[] => [
  { key: "closedAt", header: "Cierre", sortValue: (a) => a.closedAt, cell: (a) => <span className="whitespace-nowrap text-xs">{fmtDate(a.closedAt)}</span> },
  { key: "closedBy", header: "Cerrado por", hideOnMobile: true, cell: (a) => a.closedBy ?? "-" },
  { key: "openingBalance", header: "Apertura", className: "text-right", cell: (a) => fmtMoney(a.openingBalance, currency) },
  { key: "expectedBalance", header: "Esperado", className: "text-right", cell: (a) => fmtMoney(a.expectedBalance, currency) },
  { key: "countedBalance", header: "Contado", className: "text-right", cell: (a) => fmtMoney(a.countedBalance, currency) },
  {
    key: "difference",
    header: "Diferencia",
    className: "text-right",
    cell: (a) => (
      <span className={a.difference === 0 ? "text-success" : "text-destructive"}>
        {a.difference > 0 ? "+" : ""}{fmtMoney(a.difference, currency)}
      </span>
    )
  },
  { key: "notes", header: "Notas", hideOnMobile: true, cell: (a) => <span className="max-w-[220px] truncate text-muted-foreground">{a.notes ?? "-"}</span> }
];

export function CashBoxDetail({
  role,
  box,
  branches,
  accountingAccounts,
  movements,
  audits
}: {
  role: string;
  box: BoxDetail;
  branches: BranchOption[];
  accountingAccounts: AccountingAccountOption[];
  movements: MovementRow[];
  audits: AuditRow[];
}) {
  const isOpen = Boolean(box.open_at && !box.closed_at);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Resumen y arqueo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            <p className="flex justify-between"><span className="text-muted-foreground">Sucursal</span><span>{box.branch ?? "-"}</span></p>
            <p className="flex justify-between"><span className="text-muted-foreground">Moneda</span><span>{box.currency}</span></p>
            <p className="flex justify-between"><span className="text-muted-foreground">Saldo</span><b>{fmtMoney(box.balance, box.currency)}</b></p>
            <p className="flex justify-between"><span className="text-muted-foreground">Apertura</span><span>{box.open_at ? fmtDate(box.open_at) : "-"}</span></p>
            <p className="flex justify-between"><span className="text-muted-foreground">Saldo inicial de la sesión</span><span>{fmtMoney(box.opening_balance, box.currency)}</span></p>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Estado</span>
              <StatusBadge
                value={!box.is_active ? "inactive" : isOpen ? "open" : "closed"}
                variants={{ open: "success", closed: "warning", inactive: "outline" }}
                labels={{ open: "Abierta", closed: "Cerrada", inactive: "Inactiva" }}
                fallback="outline"
              />
            </div>
          </div>

          <RoleGate role={role} module="finance">
            <div className="flex flex-wrap gap-2">
              {!box.is_active ? <ToggleCashBoxActiveButton cashBoxId={box.id} isActive={false} /> : null}
              {box.is_active && !isOpen ? <OpenCashBoxButton cashBoxId={box.id} name={box.name} /> : null}
              {box.is_active && isOpen ? (
                <CloseCashBoxDialog
                  cashBoxId={box.id}
                  name={box.name}
                  currency={box.currency}
                  expected={box.balance}
                  trigger={<Button size="sm" variant="outline">Cerrar y arquear</Button>}
                />
              ) : null}
              <EditCashBoxDialog
                cashBoxId={box.id}
                name={box.name}
                branchId={box.branchId}
                branches={branches}
                accountingAccounts={accountingAccounts}
                accountingAccountId={box.accounting_account_id}
                adjustmentAccountId={box.adjustment_account_id}
              />
              {box.is_active && !isOpen ? <ToggleCashBoxActiveButton cashBoxId={box.id} isActive /> : null}
            </div>
          </RoleGate>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Movimientos</h2>
        <DataTable
          data={movements}
          columns={movementColumns(isOpen, role)}
          searchKeys={["counterparty", "note", "type"]}
          emptyTitle="Sin movimientos"
          pageSize={12}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Arqueos</h2>
        <DataTable
          data={audits}
          columns={auditColumns(box.currency)}
          emptyTitle="Sin arqueos registrados"
          pageSize={10}
        />
      </section>
    </div>
  );
}
