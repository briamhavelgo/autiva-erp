"use client";

import { Button } from "@autiva/ui/components";
import Link from "next/link";
import { Plus } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { Can } from "@/components/permissions-context";
import { ExportDropdown } from "@/components/templates/export-dropdown";
import { ImportWizardDialog } from "@/components/templates/import-wizard-dialog";
import { formatCedula, formatPhone, formatRnc } from "@/lib/format";
import { importCustomersAction } from "./actions";

export interface CustomerRow {
  id: string;
  full_name: string;
  is_company: boolean;
  email: string | null;
  phone: string | null;
  cedula: string | null;
  cedula_verified: boolean;
  rnc: string | null;
  rnc_hash: string | null;
  rnc_verified: boolean;
  address?: string | null;
  notes?: string | null;
}

const columns: Column<CustomerRow>[] = [
  {
    key: "full_name",
    header: "Cliente",
    sortValue: (c) => c.full_name,
    cell: (c) => (
      <Link href={`/customers/${c.id}`} className="font-medium text-brand hover:underline">
        {c.full_name}
      </Link>
    )
  },
  {
    key: "is_company",
    header: "Tipo",
    sortValue: (c) => String(c.is_company),
    cell: (c) => <StatusBadge value={c.is_company ? "Empresa" : "Persona"} variants={{ Empresa: "info", Persona: "secondary" }} />
  },
  {
    key: "contact",
    header: "Contacto",
    cell: (c) => (
      <span className="text-muted-foreground">
        {[c.email, c.phone ? formatPhone(c.phone) : null].filter(Boolean).join(" · ") || "-"}
      </span>
    )
  },
  {
    key: "document",
    header: "Documento",
    cell: (c) => (
      <span className="font-mono text-xs">
        {(c.is_company ? formatRnc(c.rnc) : formatCedula(c.cedula)) || "-"}
      </span>
    )
  },
  {
    key: "cedula_verified",
    header: "Cédula",
    sortValue: (c) => String(c.cedula_verified),
    hideOnMobile: true,
    cell: (c) =>
      c.cedula ? (
        <StatusBadge value={c.cedula_verified ? "Verificada" : "Pendiente"} variants={{ Verificada: "success", Pendiente: "warning" }} />
      ) : (
        "-"
      )
  },
  {
    key: "rnc_verified",
    header: "RNC",
    sortValue: (c) => String(c.rnc_verified),
    hideOnMobile: true,
    cell: (c) =>
      c.rnc_hash ? (
        <StatusBadge value={c.rnc_verified ? "Verificado" : "Pendiente"} variants={{ Verificado: "success", Pendiente: "warning" }} />
      ) : (
        "-"
      )
  }
];

export function CustomersTable({ data }: { data: CustomerRow[] }) {
  return (
    <DataTable
      data={data}
      columns={columns}
      searchKeys={["full_name", "email", "phone"]}
      searchPlaceholder="Buscar por nombre, email o teléfono…"
      emptyTitle="Sin clientes"
      emptyDescription="Registra tu primer cliente."
      pageSize={10}
      toolbar={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <ExportDropdown type="customers" data={data as never} />
          <Can permission="customers.import">
            <ImportWizardDialog
              type="customers"
              importAction={async (fd) => importCustomersAction(undefined as never, fd)}
            />
          </Can>
          <Can permission="customers.create">
            <Button asChild>
              <Link href="/customers/new">
                <Plus />
                Nuevo cliente
              </Link>
            </Button>
          </Can>
        </div>
      }
    />
  );
}
