"use client";

import { useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { NewAccountingAccountDialog } from "@/components/new-accounting-account-dialog";
import { QuickCreateLabel } from "@/components/quick-create-label";
import { Badge, Button, Input, Label } from "@autiva/ui/components";
import { canEditModule } from "@/lib/permissions";
import { useQuickCreate } from "@/lib/use-quick-create";
import { createTransactionConceptAction, updateTransactionConceptAction } from "./actions";

interface TransactionConcept {
  id: string;
  name: string;
  scope: string;
  direction: string;
  account_id: string | null;
  is_active: boolean;
}

interface AccountOption {
  id: string;
  code: string;
  name: string;
}

const SCOPE_LABELS: Record<string, string> = { banco: "Banco", caja: "Caja", gasto: "Gasto" };
const DIRECTION_LABELS: Record<string, string> = { entrada: "Entrada", salida: "Salida" };

function ConceptFields({
  concept,
  accounts
}: {
  concept?: TransactionConcept;
  accounts: AccountOption[];
}) {
  // Alta rápida (`docs/alta-rapida.md`): la cuenta que falta se crea desde el concepto y queda seleccionada.
  const quick = useQuickCreate(accounts);
  const [accountId, setAccountId] = useState(accounts.some((account) => account.id === concept?.account_id) ? concept?.account_id ?? "__none" : "__none");
  return (
    <div className="grid gap-3">
      <div className="grid gap-2">
        <Label htmlFor={`concept-name-${concept?.id ?? "new"}`}>Nombre</Label>
        <Input id={`concept-name-${concept?.id ?? "new"}`} name="name" defaultValue={concept?.name} maxLength={80} required />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`concept-scope-${concept?.id ?? "new"}`}>Ámbito</Label>
        <select id={`concept-scope-${concept?.id ?? "new"}`} name="scope" defaultValue={concept?.scope ?? "banco"} className="h-9 rounded-md border bg-background px-3 text-sm">
          {Object.entries(SCOPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`concept-direction-${concept?.id ?? "new"}`}>Sentido</Label>
        <select id={`concept-direction-${concept?.id ?? "new"}`} name="direction" defaultValue={concept?.direction ?? "entrada"} className="h-9 rounded-md border bg-background px-3 text-sm">
          {Object.entries(DIRECTION_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="grid gap-2">
        <QuickCreateLabel htmlFor={`concept-account-${concept?.id ?? "new"}`} createLabel="Nueva" onCreate={() => quick.setOpen(true)}>Cuenta imputable (opcional)</QuickCreateLabel>
        <select id={`concept-account-${concept?.id ?? "new"}`} name="accountId" value={accountId} onChange={(event) => setAccountId(event.target.value)} className="h-9 rounded-md border bg-background px-3 text-sm">
          <option value="__none">Sin cuenta</option>
          {quick.options.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
        </select>
        <NewAccountingAccountDialog
          open={quick.open}
          onOpenChange={quick.setOpen}
          onCreated={(account) => {
            quick.add(account);
            setAccountId(account.id);
          }}
        />
      </div>
      {concept ? (
        <div className="grid gap-2">
          <Label htmlFor={`concept-active-${concept.id}`}>Estado</Label>
          <select id={`concept-active-${concept.id}`} name="is_active" defaultValue={String(concept.is_active)} className="h-9 rounded-md border bg-background px-3 text-sm">
            <option value="true">Activo</option>
            <option value="false">Inactivo</option>
          </select>
        </div>
      ) : null}
    </div>
  );
}

export function TransactionConceptsClient({
  role,
  concepts,
  accounts
}: {
  role: string;
  concepts: TransactionConcept[];
  accounts: AccountOption[];
}) {
  const canEdit = canEditModule(role, "finance");
  const columns: Column<TransactionConcept>[] = [
    { key: "name", header: "Concepto", cell: (concept) => <span className="font-medium">{concept.name}</span>, sortValue: (concept) => concept.name },
    { key: "scope", header: "Ámbito", cell: (concept) => SCOPE_LABELS[concept.scope] ?? concept.scope, sortValue: (concept) => concept.scope },
    { key: "direction", header: "Sentido", cell: (concept) => DIRECTION_LABELS[concept.direction] ?? concept.direction, sortValue: (concept) => concept.direction },
    {
      key: "account",
      header: "Cuenta",
      cell: (concept) => {
        const account = accounts.find((candidate) => candidate.id === concept.account_id);
        return account ? `${account.code} · ${account.name}` : "—";
      }
    },
    { key: "status", header: "Estado", cell: (concept) => <Badge variant={concept.is_active ? "default" : "secondary"}>{concept.is_active ? "Activo" : "Inactivo"}</Badge> },
    ...(canEdit ? [{
      key: "actions",
      header: "Acciones",
      cell: (concept: TransactionConcept) => (
        <div className="flex flex-wrap gap-2">
          <FormDialog
            title="Editar concepto"
            description="Actualiza su clasificación y cuenta contable opcional."
            action={updateTransactionConceptAction}
            hiddenInputs={[{ name: "concept_id", value: concept.id }]}
            trigger={<Button type="button" size="sm" variant="outline">Editar</Button>}
          >
            <ConceptFields concept={concept} accounts={accounts} />
          </FormDialog>
          {concept.is_active ? (
            <FormDialog
              title="Desactivar concepto"
              description={`“${concept.name}” dejará de estar disponible para nuevos movimientos. Los movimientos existentes no se eliminan.`}
              action={updateTransactionConceptAction}
              submitLabel="Desactivar"
              hiddenInputs={[
                { name: "concept_id", value: concept.id },
                { name: "name", value: concept.name },
                { name: "scope", value: concept.scope },
                { name: "direction", value: concept.direction },
                { name: "accountId", value: concept.account_id ?? "__none" },
                { name: "is_active", value: "false" }
              ]}
              trigger={<Button type="button" size="sm" variant="outline">Desactivar</Button>}
            >
              <p className="text-sm text-muted-foreground">El concepto se conserva para el historial y puede reactivarse editándolo.</p>
            </FormDialog>
          ) : null}
        </div>
      )
    } as Column<TransactionConcept>] : [])
  ];

  return (
    <DataTable
      data={concepts}
      columns={columns}
      searchKeys={["name", "scope", "direction"]}
      searchPlaceholder="Buscar concepto…"
      emptyTitle="Aún no hay conceptos"
      emptyDescription="Crea conceptos para clasificar los movimientos de banco, caja y gastos."
      toolbar={canEdit ? (
        <FormDialog
          title="Nuevo concepto"
          description="Clasifica el movimiento; asignar una cuenta imputable es opcional."
          action={createTransactionConceptAction}
          submitLabel="Crear concepto"
          trigger={<Button>Nuevo concepto</Button>}
        >
          <ConceptFields accounts={accounts} />
        </FormDialog>
      ) : null}
    />
  );
}
