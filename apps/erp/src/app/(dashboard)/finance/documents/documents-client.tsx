"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { Download, Plus } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { RoleGate } from "@/components/role-gate";
import { StatusBadge } from "@/components/status-badge";
import { BANK_DOCUMENT_KIND_LABELS, BANK_DOCUMENT_STATUS_LABELS, type BankDocumentKind, type BankDocumentStatus } from "@/lib/bank-documents";
import type { BankDocumentRow } from "@/lib/bank-documents-server";
import type { SupplierOpenPayables } from "@/lib/supplier-open-payables";
import { fmtDate, fmtMoney } from "@/lib/format";
import { deliverCheckAction } from "../actions";
import { VoidTransactionButton, type AccountingAccountOption, type BankAccountOption } from "../finance-forms";
import type { TransactionConceptOption } from "../transaction-concepts";
import { BankDocumentDialog } from "./bank-document-dialog";

const ALL = "__all";

export interface DocumentFilters {
  account: string;
  kind: string;
  status: string;
  from: string;
  to: string;
}

function DeliverCheckButton({ transactionId, number }: { transactionId: string; number: string | null }) {
  return (
    <FormDialog
      title="Marcar cheque como entregado"
      description={`Confirma que el cheque${number ? ` N.º ${number}` : ""} ya se entregó al beneficiario. No cambia el saldo ni la contabilidad.`}
      action={deliverCheckAction}
      submitLabel="Marcar entregado"
      hiddenInputs={[{ name: "transaction_id", value: transactionId }]}
      trigger={<Button size="sm" variant="outline">Entregar</Button>}
    >
      <p className="text-sm text-muted-foreground">Un cheque entregado pasa a «Conciliado» cuando aparece en el extracto del banco.</p>
    </FormDialog>
  );
}

export function DocumentsClient({
  role,
  rows,
  truncated,
  accounts,
  nextNumbers,
  concepts,
  accountingAccounts,
  today,
  suppliers = [],
  filters,
  exportHref
}: {
  role: string;
  rows: BankDocumentRow[];
  truncated: boolean;
  accounts: BankAccountOption[];
  nextNumbers: Record<string, string>;
  concepts: TransactionConceptOption[];
  accountingAccounts: AccountingAccountOption[];
  today: string;
  /** Proveedores con sus cuentas por pagar abiertas (aviso al emitir un pago a un proveedor). */
  suppliers?: SupplierOpenPayables[];
  filters: DocumentFilters;
  exportHref: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const setFilter = (key: keyof DocumentFilters, value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value && value !== ALL) params.set(key, value);
    else params.delete(key);
    params.delete("page");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  };

  const columns: Column<BankDocumentRow>[] = [
    { key: "date", header: "Fecha", sortValue: (d) => d.date, cell: (d) => fmtDate(d.date) },
    {
      key: "kind",
      header: "Tipo",
      sortValue: (d) => d.kind,
      cell: (d) => <StatusBadge value={d.kind} labels={BANK_DOCUMENT_KIND_LABELS} variants={{ check: "outline", transfer: "outline" }} />
    },
    { key: "number", header: "Número", sortValue: (d) => d.number ?? "", cell: (d) => <span className="font-mono text-xs">{d.number ?? "-"}</span> },
    { key: "account", header: "Cuenta", sortValue: (d) => d.bankAccountName, cell: (d) => d.bankAccountName },
    {
      key: "beneficiary",
      header: "Beneficiario",
      sortValue: (d) => d.beneficiary ?? "",
      cell: (d) => (
        <div>
          <p>{d.beneficiary ?? "-"}</p>
          {d.kind === "transfer" && (d.beneficiaryBank || d.beneficiaryAccount) ? (
            <p className="text-xs text-muted-foreground">{[d.beneficiaryBank, d.beneficiaryAccount].filter(Boolean).join(" · ")}</p>
          ) : null}
        </div>
      )
    },
    {
      key: "amount",
      header: "Monto",
      className: "text-right",
      sortValue: (d) => d.amount,
      cell: (d) => (
        <span className={d.status === "voided" ? "text-muted-foreground line-through" : "font-medium text-destructive"}>
          {fmtMoney(d.amount, d.currency)}
        </span>
      )
    },
    {
      key: "status",
      header: "Estado",
      sortValue: (d) => d.status,
      cell: (d) => (
        <span title={d.status === "voided" ? (d.voidReason ?? undefined) : undefined}>
          <StatusBadge
            value={d.status}
            labels={BANK_DOCUMENT_STATUS_LABELS}
            variants={{ issued: "warning", delivered: "default", reconciled: "success", voided: "outline" } as Record<BankDocumentStatus, never>}
          />
        </span>
      )
    },
    {
      key: "actions",
      header: "Acción",
      cell: (d) => (
        <div className="flex flex-wrap items-center gap-1">
          <Button asChild size="sm" variant="ghost">
            <Link href={`/finance/movements/${d.id}`}>Ver</Link>
          </Button>
          <RoleGate role={role} module="finance">
            <BankDocumentDialog
              kind={d.kind}
              title={`Clonar ${BANK_DOCUMENT_KIND_LABELS[d.kind].toLowerCase()}`}
              trigger={<Button size="sm" variant="ghost">Clonar</Button>}
              accounts={accounts}
              nextNumbers={nextNumbers}
              concepts={concepts}
              accountingAccounts={accountingAccounts}
              today={today}
              suppliers={suppliers}
              initial={{
                accountId: d.bankAccountId,
                amount: d.amount,
                beneficiary: d.beneficiary,
                beneficiaryBank: d.beneficiaryBank,
                beneficiaryAccount: d.beneficiaryAccount,
                conceptId: d.conceptId,
                reference: d.reference,
                note: d.note
              }}
            />
            {d.kind === "check" && d.status === "issued" ? <DeliverCheckButton transactionId={d.id} number={d.number} /> : null}
            {d.status !== "voided" ? (
              d.originType === "automatic"
                ? <span className="text-xs text-muted-foreground" title="Este documento nació de un pago a proveedor: anula el pago desde la cuenta por pagar.">Se anula desde el pago</span>
                : <VoidTransactionButton transactionId={d.id} />
            ) : null}
          </RoleGate>
        </div>
      )
    }
  ];

  const toolbar = (
    <div className="flex flex-wrap items-end gap-2">
      <div className="grid gap-1">
        <Label className="text-xs">Cuenta</Label>
        <Select value={filters.account || ALL} onValueChange={(value) => setFilter("account", value)}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas las cuentas</SelectItem>
            {accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1">
        <Label className="text-xs">Tipo</Label>
        <Select value={filters.kind || ALL} onValueChange={(value) => setFilter("kind", value)}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos</SelectItem>
            {(Object.keys(BANK_DOCUMENT_KIND_LABELS) as BankDocumentKind[]).map((k) => <SelectItem key={k} value={k}>{BANK_DOCUMENT_KIND_LABELS[k]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1">
        <Label className="text-xs">Estado</Label>
        <Select value={filters.status || ALL} onValueChange={(value) => setFilter("status", value)}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos</SelectItem>
            {(Object.keys(BANK_DOCUMENT_STATUS_LABELS) as BankDocumentStatus[]).map((s) => <SelectItem key={s} value={s}>{BANK_DOCUMENT_STATUS_LABELS[s]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1">
        <Label className="text-xs" htmlFor="docs-from">Desde</Label>
        <Input id="docs-from" type="date" className="w-40" value={filters.from} onChange={(event) => setFilter("from", event.target.value)} />
      </div>
      <div className="grid gap-1">
        <Label className="text-xs" htmlFor="docs-to">Hasta</Label>
        <Input id="docs-to" type="date" className="w-40" value={filters.to} onChange={(event) => setFilter("to", event.target.value)} />
      </div>
      <Button asChild variant="outline" size="sm">
        <a href={exportHref} download><Download /> Exportar CSV</a>
      </Button>
    </div>
  );

  return (
    <div className="space-y-4">
      <RoleGate role={role} module="finance">
        <div className="flex flex-wrap gap-2">
          <BankDocumentDialog
            kind="check"
            title="Nuevo cheque"
            trigger={<Button size="sm"><Plus /> Nuevo cheque</Button>}
            accounts={accounts}
            nextNumbers={nextNumbers}
            concepts={concepts}
            accountingAccounts={accountingAccounts}
            today={today}
            suppliers={suppliers}
          />
          <BankDocumentDialog
            kind="transfer"
            title="Nueva transferencia"
            trigger={<Button size="sm" variant="outline"><Plus /> Nueva transferencia</Button>}
            accounts={accounts}
            nextNumbers={nextNumbers}
            concepts={concepts}
            accountingAccounts={accountingAccounts}
            today={today}
            suppliers={suppliers}
          />
        </div>
      </RoleGate>
      {truncated ? (
        <p className="text-sm text-warning">Se muestran los primeros resultados. Acota con los filtros para ver el resto.</p>
      ) : null}
      <DataTable
        data={rows}
        columns={columns}
        searchKeys={["number", "beneficiary", "bankAccountName", "reference"]}
        searchPlaceholder="Buscar por número, beneficiario o cuenta…"
        toolbar={toolbar}
        emptyTitle="No hay cheques ni transferencias"
        emptyDescription="Registra un cheque o una transferencia, o paga una factura de proveedor por cheque o transferencia."
      />
    </div>
  );
}
