"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, Input, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue, Tabs, TabsContent, TabsList, TabsTrigger } from "@autiva/ui/components";
import { Plus } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { StatusBadge } from "@/components/status-badge";
import { RoleGate } from "@/components/role-gate";
import { HelpLabel } from "@/components/help-label";
import { fmtMoney, fmtDate } from "@/lib/format";
import { CommissionPayButton, ReceiptForm, RecordPayablePayment, type SupplierTaxDocumentOption } from "./finance-forms";
import { createBankAccountAction, createCashBoxAction, createPayableAction, createTransactionAction } from "./actions";

export interface AccountRow {
  id: string;
  name: string;
  account_type: string | null;
  account_no: string | null;
  currency: string;
}

export interface TxnRow {
  id: string;
  created_at: string;
  account: string | null;
  note: string | null;
  amount: number;
  currency: string;
  type: string;
}

export interface BoxRow {
  id: string;
  name: string;
  balance: number;
  currency: string;
}

export interface ReceivableRow {
  id: string;
  order_no: string | null;
  customer: string | null;
  currency: string;
  total: number;
  paid: number;
  remaining: number;
  next_due_date: string | null;
  status: string;
  payment_id: string;
}

export interface CommissionRow {
  id: string;
  order_no: string | null;
  sale_order_id: string | null;
  salesperson: string | null;
  rate: number;
  amount: number;
  currency: string;
  status: string;
  created_at: string;
}

export interface PayableRow {
  id: string;
  description: string | null;
  supplier: string | null;
  supplier_id: string | null;
  amount: number;
  paid: number;
  remaining: number;
  currency: string;
  due_date: string | null;
  status: string;
  payment_id: string;
  taxDocuments: SupplierTaxDocumentOption[];
  today: string;
}

const accountColumns: Column<AccountRow>[] = [
  { key: "name", header: "Banco", sortValue: (a) => a.name, cell: (a) => <span className="font-medium">{a.name}</span> },
  { key: "account_type", header: "Titular", cell: (a) => a.account_type || "-" },
  { key: "account_no", header: "Número", cell: (a) => <span className="font-mono text-xs">{a.account_no || "-"}</span> },
  { key: "currency", header: "Moneda", cell: (a) => <StatusBadge value={a.currency} variants={{ DOP: "default", USD: "info" }} /> }
];

const txnColumns: Column<TxnRow>[] = [
  { key: "created_at", header: "Fecha", sortValue: (t) => t.created_at, cell: (t) => <span className="whitespace-nowrap text-xs">{fmtDate(t.created_at)}</span> },
  { key: "account", header: "Cuenta", cell: (t) => t.account ?? "-" },
  { key: "note", header: "Concepto", cell: (t) => <span className="max-w-[240px] truncate text-muted-foreground">{t.note || "-"}</span> },
  {
    key: "amount",
    header: "Monto",
    className: "text-right",
    sortValue: (t) => t.amount,
    cell: (t) => (
      <span className={`font-medium ${t.type === "deposit" ? "text-success" : "text-destructive"}`}>
        {t.type === "deposit" ? "+" : "-"}{fmtMoney(t.amount, t.currency)}
      </span>
    )
  },
  {
    key: "type",
    header: "Tipo",
    sortValue: (t) => t.type,
    cell: (t) => (
      <StatusBadge
        value={t.type}
        variants={{ deposit: "success", withdrawal: "destructive" }}
        labels={{ deposit: "Depósito", withdrawal: "Retiro" }}
        fallback="outline"
      />
    )
  }
];

const boxColumns: Column<BoxRow>[] = [
  { key: "name", header: "Nombre", sortValue: (b) => b.name, cell: (b) => <span className="font-medium">{b.name}</span> },
  { key: "balance", header: "Saldo", className: "text-right", sortValue: (b) => b.balance, cell: (b) => fmtMoney(b.balance, b.currency) },
  { key: "currency", header: "Moneda", cell: (b) => <StatusBadge value={b.currency} variants={{ DOP: "default", USD: "info" }} /> }
];

const receivableColumns: Column<ReceivableRow>[] = [
  { key: "customer", header: "Cliente", sortValue: (r) => r.customer ?? "", cell: (r) => <span className="font-medium">{r.customer ?? "Consumidor final"}</span> },
  {
    key: "order_no",
    header: "Orden",
    sortValue: (r) => r.order_no ?? "",
    cell: (r) => (
      <Link href={`/finance/receivables/${r.id}`} className="text-brand hover:underline">
        {r.order_no ?? "Ver cuenta"}
      </Link>
    )
  },
  { key: "total", header: "Total", className: "text-right", sortValue: (r) => r.total, cell: (r) => fmtMoney(r.total, r.currency) },
  { key: "paid", header: "Pagado", className: "text-right", sortValue: (r) => r.paid, cell: (r) => <span className="text-success">{fmtMoney(r.paid, r.currency)}</span> },
  { key: "remaining", header: "Pendiente", className: "text-right", sortValue: (r) => r.remaining, cell: (r) => <span className="text-destructive">{fmtMoney(r.remaining, r.currency)}</span> },
  { key: "next_due_date", header: "Próxima cuota", cell: (r) => (r.next_due_date ? fmtDate(r.next_due_date) : "-") },
  {
    key: "status",
    header: "Estado",
    sortValue: (r) => r.status,
    cell: (r) => (
      <StatusBadge
        value={r.status}
        variants={{ paid: "success", defaulted: "destructive", pending: "warning", cancelled: "outline" }}
        labels={{ active: "Activa", paid: "Pagada", defaulted: "Vencida", pending: "Pendiente", cancelled: "Cerrada" }}
        fallback="outline"
      />
    )
  },
  {
    key: "action",
    header: "Cobrar",
    cell: (r) =>
      r.status !== "paid" && r.status !== "cancelled" && r.remaining > 0 ? (
        <ReceiptForm receivableId={r.id} remaining={r.remaining} paymentId={r.payment_id} />
      ) : (
        <span className="text-xs text-muted-foreground">{r.status === "paid" ? "Liquidado" : r.status === "cancelled" ? "Cerrada" : "No cobrable"}</span>
      )
  }
];

const commissionColumns = (role: string): Column<CommissionRow>[] => [
  {
    key: "order_no",
    header: "Orden",
    sortValue: (c) => c.order_no ?? "",
    cell: (c) =>
      c.sale_order_id ? (
        <Link href={`/sales/${c.sale_order_id}`} className="text-brand hover:underline">
          {c.order_no ?? "Ver orden"}
        </Link>
      ) : (
        <span className="font-medium">{c.order_no ?? "-"}</span>
      )
  },
  { key: "salesperson", header: "Vendedor", sortValue: (c) => c.salesperson ?? "", cell: (c) => c.salesperson ?? "-" },
  { key: "created_at", header: "Fecha", sortValue: (c) => c.created_at, cell: (c) => <span className="whitespace-nowrap text-xs">{fmtDate(c.created_at)}</span> },
  { key: "rate", header: "Tasa", className: "text-right", cell: (c) => `${c.rate}%` },
  { key: "amount", header: "Monto", className: "text-right", sortValue: (c) => c.amount, cell: (c) => fmtMoney(c.amount, c.currency) },
  {
    key: "status",
    header: "Estado",
    sortValue: (c) => c.status,
    cell: (c) => (
      <StatusBadge
        value={c.status}
        variants={{ paid: "success", pending: "warning" }}
        labels={{ paid: "Pagada", pending: "Pendiente" }}
        fallback="outline"
      />
    )
  },
  {
    key: "action",
    header: "Acción",
    cell: (c) =>
      c.status !== "paid" ? (
        <RoleGate role={role} module="finance">
          <CommissionPayButton commissionId={c.id} />
        </RoleGate>
      ) : (
        <span className="text-xs text-muted-foreground">Pagada</span>
      )
  }
];

const payableColumns = (role: string): Column<PayableRow>[] => [
  { key: "description", header: "Descripción", cell: (p) => <span className="max-w-[260px] truncate">{p.description}</span> },
  { key: "supplier", header: "Proveedor", cell: (p) => <span className="text-muted-foreground">{p.supplier ?? "-"}</span> },
  { key: "amount", header: "Monto", className: "text-right", sortValue: (p) => p.amount, cell: (p) => fmtMoney(p.amount, p.currency) },
  { key: "paid", header: "Aplicado", className: "text-right", sortValue: (p) => p.paid, cell: (p) => fmtMoney(p.paid, p.currency) },
  { key: "remaining", header: "Pendiente", className: "text-right", sortValue: (p) => p.remaining, cell: (p) => fmtMoney(p.remaining, p.currency) },
  { key: "due_date", header: "Vence", cell: (p) => (p.due_date ? fmtDate(p.due_date) : "-") },
  {
    key: "status",
    header: "Estado",
    sortValue: (p) => p.status,
    cell: (p) => (
      <StatusBadge
        value={p.status}
        variants={{ paid: "success", pending: "warning" }}
        labels={{ paid: "Pagada", pending: "Pendiente" }}
        fallback="outline"
      />
    )
  },
  {
    key: "action",
    header: "Acción",
    cell: (p) =>
      p.status !== "paid" && p.remaining > 0 ? (
        <RoleGate role={role} module="finance">
          <RecordPayablePayment payableId={p.id} paymentId={p.payment_id} currency={p.currency} remaining={p.remaining} today={p.today} documents={p.taxDocuments} />
        </RoleGate>
      ) : (
        <span className="text-xs text-muted-foreground">Pagado</span>
      )
  }
];

export function FinanceClient({
  accounts,
  txns,
  boxes,
  receivables,
  payables,
  commissions,
  accountOptions,
  costCenters,
  supplierOptions,
  role
}: {
  accounts: AccountRow[];
  txns: TxnRow[];
  boxes: BoxRow[];
  receivables: ReceivableRow[];
  payables: PayableRow[];
  commissions: CommissionRow[];
  accountOptions: { id: string; label: string }[];
  costCenters: { id: string; name: string }[];
  supplierOptions: { id: string; name: string }[];
  role: string;
}) {
  const [commissionFilter, setCommissionFilter] = useState<"pending" | "paid" | "all">("pending");
  const visibleCommissions = commissionFilter === "all" ? commissions : commissions.filter((c) => c.status === commissionFilter);

  return (
    <Tabs defaultValue="accounts">
      <TabsList className="h-auto w-full flex-wrap justify-start gap-1">
        <TabsTrigger value="accounts">Bancos</TabsTrigger>
        <TabsTrigger value="transactions">Movimientos</TabsTrigger>
        <TabsTrigger value="cashboxes">Cajas</TabsTrigger>
        <TabsTrigger value="receivables">Por cobrar</TabsTrigger>
        <TabsTrigger value="payables">Por pagar</TabsTrigger>
        <TabsTrigger value="commissions">Comisiones</TabsTrigger>
      </TabsList>

      <TabsContent value="accounts" className="space-y-4">
        <DataTable
          data={accounts}
          columns={accountColumns}
          searchKeys={["name", "account_no"]}
          searchPlaceholder="Buscar cuenta…"
          emptyTitle="Sin cuentas bancarias"
          pageSize={10}
          toolbar={
            <RoleGate role={role} module="finance">
              <FormDialog
                title="Nueva cuenta bancaria"
                action={createBankAccountAction}
                submitLabel="Crear cuenta"
                trigger={<Button><Plus /> Nueva cuenta</Button>}
              >
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                     <HelpLabel htmlFor="ba-bank" help="Nombre de la institución bancaria donde está la cuenta.">Banco *</HelpLabel>
                      <Input id="ba-bank" name="bank_name" required />
                    </div>
                    <div className="grid gap-2">
                     <HelpLabel htmlFor="ba-name" help="Persona o empresa titular de la cuenta bancaria.">Titular</HelpLabel>
                      <Input id="ba-name" name="account_name" />
                    </div>
                  </div>
                  <div className="grid gap-2">
                     <HelpLabel htmlFor="ba-number" help="Número de cuenta que se utilizará para identificar y conciliar los movimientos.">Número de cuenta</HelpLabel>
                    <Input id="ba-number" name="account_number" />
                  </div>
                  <div className="grid gap-2">
                     <HelpLabel help="Moneda en la que se mantiene el saldo de la cuenta bancaria.">Moneda</HelpLabel>
                    <Select name="currency" defaultValue="DOP">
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

      <TabsContent value="transactions" className="space-y-4">
        <DataTable
          data={txns}
          columns={txnColumns}
          searchKeys={["account", "note", "type"]}
          emptyTitle="Sin movimientos"
          pageSize={10}
          toolbar={
            <RoleGate role={role} module="finance">
              <FormDialog
                title="Nuevo movimiento"
                description="Registra un depósito o retiro bancario."
                action={createTransactionAction}
                submitLabel="Registrar movimiento"
                trigger={<Button><Plus /> Nuevo movimiento</Button>}
              >
                <div className="space-y-3">
                  <div className="grid gap-2">
                     <HelpLabel help="Cuenta bancaria afectada por el depósito o retiro.">Cuenta *</HelpLabel>
                    <Select name="account_id" required>
                      <SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger>
                      <SelectContent>
                        {accountOptions.length ? accountOptions.map((a) => <SelectItem key={a.id} value={a.id}>{a.label}</SelectItem>) : <SelectEmpty>Crea una cuenta bancaria antes de registrar movimientos.</SelectEmpty>}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                       <HelpLabel help="Define si el movimiento aumenta el saldo (depósito) o lo reduce (retiro).">Tipo</HelpLabel>
                      <Select name="kind" defaultValue="deposit">
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="deposit">Depósito (entrada)</SelectItem>
                          <SelectItem value="withdrawal">Retiro (salida)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2">
                       <HelpLabel htmlFor="tx-amount" help="Valor del depósito o retiro en la moneda seleccionada.">Monto *</HelpLabel>
                      <Input id="tx-amount" name="amount" type="number" min={1} step="0.01" required />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                       <HelpLabel help="Moneda en la que se registra el movimiento bancario.">Moneda</HelpLabel>
                      <Select name="currency" defaultValue="DOP">
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="DOP">DOP</SelectItem>
                          <SelectItem value="USD">USD</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2">
                       <HelpLabel help="Categoría o centro al que se imputa el movimiento para fines de control y análisis.">Centro de costo</HelpLabel>
                      <Select name="cost_center_id">
                        <SelectTrigger><SelectValue placeholder="Ninguno" /></SelectTrigger>
                        <SelectContent>
                          {costCenters.length ? costCenters.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>) : <SelectEmpty>No hay centros de costo configurados.</SelectEmpty>}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="grid gap-2">
                     <HelpLabel htmlFor="tx-concept" help="Descripción breve que permite identificar el motivo del movimiento.">Concepto</HelpLabel>
                    <Input id="tx-concept" name="concept" />
                  </div>
                </div>
              </FormDialog>
            </RoleGate>
          }
        />
      </TabsContent>

      <TabsContent value="cashboxes" className="space-y-4">
        <DataTable
          data={boxes}
          columns={boxColumns}
          searchKeys={["name"]}
          emptyTitle="Sin cajas"
          pageSize={10}
          toolbar={
            <RoleGate role={role} module="finance">
              <FormDialog
                title="Nueva caja"
                action={createCashBoxAction}
                submitLabel="Crear caja"
                trigger={<Button><Plus /> Nueva caja</Button>}
              >
                <div className="space-y-3">
                  <div className="grid gap-2">
                     <HelpLabel htmlFor="cb-name" help="Nombre para identificar la caja, por ejemplo Caja principal o Caja de recepción.">Nombre</HelpLabel>
                    <Input id="cb-name" name="name" defaultValue="Caja principal" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                       <HelpLabel htmlFor="cb-balance" help="Saldo con el que inicia la caja antes de registrar nuevos movimientos.">Saldo inicial</HelpLabel>
                      <Input id="cb-balance" name="balance" type="number" min={0} step="0.01" defaultValue={0} />
                    </div>
                    <div className="grid gap-2">
                       <HelpLabel help="Moneda en la que se administra el saldo de la caja.">Moneda</HelpLabel>
                      <Select name="currency" defaultValue="DOP">
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="DOP">DOP</SelectItem>
                          <SelectItem value="USD">USD</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              </FormDialog>
            </RoleGate>
          }
        />
      </TabsContent>

      <TabsContent value="receivables" className="space-y-4">
        <DataTable
          data={receivables}
          columns={receivableColumns}
          emptyTitle="Sin cuentas por cobrar"
          pageSize={10}
        />
      </TabsContent>

      <TabsContent value="payables" className="space-y-4">
        <DataTable
          data={payables}
          columns={payableColumns(role)}
          searchKeys={["description", "supplier"]}
          emptyTitle="Sin cuentas por pagar"
          pageSize={10}
          toolbar={
            <RoleGate role={role} module="finance">
              <FormDialog
                title="Nueva cuenta por pagar"
                action={createPayableAction}
                submitLabel="Registrar cuenta"
                trigger={<Button><Plus /> Nueva cuenta por pagar</Button>}
              >
                <div className="space-y-3">
                  <div className="grid gap-2">
                     <HelpLabel htmlFor="pa-desc" help="Detalle de la deuda, factura o compromiso que queda pendiente de pago.">Descripción *</HelpLabel>
                    <Input id="pa-desc" name="description" required />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                       <HelpLabel htmlFor="pa-amount" help="Monto total pendiente de pago en la moneda seleccionada.">Monto *</HelpLabel>
                      <Input id="pa-amount" name="amount" type="number" min={1} step="0.01" required />
                    </div>
                    <div className="grid gap-2">
                       <HelpLabel help="Moneda en la que se debe pagar la cuenta.">Moneda</HelpLabel>
                      <Select name="currency" defaultValue="DOP">
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="DOP">DOP</SelectItem>
                          <SelectItem value="USD">USD</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="grid gap-2">
                     <HelpLabel htmlFor="pa-due" help="Fecha en que vence el compromiso de pago.">Vence</HelpLabel>
                    <Input id="pa-due" name="due_date" type="date" />
                  </div>
                  <div className="grid gap-2">
                     <HelpLabel help="Proveedor al que se le debe el monto. Es opcional para gastos sin proveedor asociado.">Proveedor</HelpLabel>
                    <Select name="supplier_id">
                      <SelectTrigger><SelectValue placeholder="Ninguno" /></SelectTrigger>
                      <SelectContent>
                        {supplierOptions.length ? supplierOptions.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>) : <SelectEmpty>No hay proveedores registrados.</SelectEmpty>}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-start gap-2 rounded-md border p-3">
                    <input id="pa-609" name="is_609_reportable" type="checkbox" className="mt-0.5 h-4 w-4 rounded border-primary" />
                    <HelpLabel htmlFor="pa-609" help="Marca únicamente pagos por servicios prestados por proveedores no residentes. Las compras de mercancías del exterior no pertenecen al 609.">
                      Servicio del exterior sujeto al 609
                    </HelpLabel>
                  </div>
                </div>
              </FormDialog>
            </RoleGate>
          }
        />
      </TabsContent>

      <TabsContent value="commissions" className="space-y-4">
        <DataTable
          data={visibleCommissions}
          columns={commissionColumns(role)}
          searchKeys={["salesperson", "order_no"]}
          searchPlaceholder="Buscar vendedor u orden…"
          emptyTitle={commissionFilter === "pending" ? "Sin comisiones pendientes" : "Sin comisiones"}
          pageSize={10}
          toolbar={
            <Select value={commissionFilter} onValueChange={(value) => setCommissionFilter(value as "pending" | "paid" | "all")}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="pending">Pendientes</SelectItem>
                <SelectItem value="paid">Pagadas</SelectItem>
                <SelectItem value="all">Todas</SelectItem>
              </SelectContent>
            </Select>
          }
        />
      </TabsContent>
    </Tabs>
  );
}
