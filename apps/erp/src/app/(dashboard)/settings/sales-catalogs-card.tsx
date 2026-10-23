"use client";

import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input } from "@autiva/ui/components";
import { Pencil, Plus, Power, PowerOff, Trash2 } from "lucide-react";
import { cn } from "@autiva/ui/lib/utils";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormDialog } from "@/components/form-dialog";
import { useToastAction } from "@/lib/use-toast-action";
import {
  createFinancialEntityAction,
  deleteFinancialEntityAction,
  renameFinancialEntityAction,
  toggleFinancialEntityAction
} from "./actions";

export interface FinancialEntity {
  id: string;
  kind: "financing" | "bank";
  name: string;
  is_active: boolean;
}

function EntityList({
  title,
  description,
  placeholder,
  kind,
  entities
}: {
  title: string;
  description: string;
  placeholder: string;
  kind: "financing" | "bank";
  entities: FinancialEntity[];
}) {
  const create = useToastAction(createFinancialEntityAction);
  const toggle = useToastAction(toggleFinancialEntityAction);
  const remove = useToastAction(deleteFinancialEntityAction);

  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>

      <form action={create.submit} className="flex gap-2">
        <input type="hidden" name="kind" value={kind} />
        <Input name="name" placeholder={placeholder} required minLength={2} maxLength={80} />
        <Button type="submit" size="sm" disabled={create.pending}>
          <Plus className="h-4 w-4" />
          Agregar
        </Button>
      </form>

      <ul className="divide-y rounded-lg border">
        {entities.map((entity) => (
          <li key={entity.id} className="flex items-center justify-between gap-2 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className={cn("truncate text-sm", !entity.is_active && "text-muted-foreground line-through")}>
                {entity.name}
              </span>
              <Badge variant={entity.is_active ? "success" : "secondary"} className="shrink-0 text-[10px]">
                {entity.is_active ? "Activo" : "Inactivo"}
              </Badge>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <FormDialog
                title="Renombrar"
                description="El nuevo nombre se usará en las próximas ventas; las órdenes existentes conservan el nombre guardado."
                action={renameFinancialEntityAction}
                submitLabel="Guardar"
                hiddenInputs={[{ name: "id", value: entity.id }]}
                trigger={
                  <Button type="button" variant="ghost" size="sm" title="Renombrar">
                    <Pencil className="h-4 w-4" />
                  </Button>
                }
              >
                <Input name="name" defaultValue={entity.name} required minLength={2} maxLength={80} />
              </FormDialog>

              <form action={toggle.submit}>
                <input type="hidden" name="id" value={entity.id} />
                <input type="hidden" name="is_active" value={String(!entity.is_active)} />
                <Button
                  type="submit"
                  variant="ghost"
                  size="sm"
                  title={entity.is_active ? "Desactivar" : "Activar"}
                  disabled={toggle.pending}
                >
                  {entity.is_active ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
                </Button>
              </form>

              <ConfirmDialog
                title="Eliminar registro"
                description="Las órdenes existentes conservan el nombre guardado. Esta acción no se puede deshacer."
                confirmLabel="Eliminar"
                destructive
                action={remove.submit}
                hiddenInputs={[{ name: "id", value: entity.id }]}
                trigger={
                  <Button type="button" variant="ghost" size="sm" title="Eliminar">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                }
              />
            </div>
          </li>
        ))}
        {!entities.length ? (
          <li className="px-3 py-4 text-center text-xs text-muted-foreground">Sin registros todavía.</li>
        ) : null}
      </ul>
    </section>
  );
}

export function SalesCatalogsCard({ entities }: { entities: FinancialEntity[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Catálogos de venta</CardTitle>
        <p className="text-sm text-muted-foreground">
          Instituciones financieras y bancos que aparecen al crear una orden de venta. Solo los registros activos se ofrecen en el formulario.
        </p>
      </CardHeader>
      <CardContent className="grid gap-6 md:grid-cols-2">
        <EntityList
          title="Instituciones financieras"
          description="Bancos o financieras que otorgan el crédito al cliente."
          placeholder="Ej. Banco Popular"
          kind="financing"
          entities={entities.filter((entity) => entity.kind === "financing")}
        />
        <EntityList
          title="Bancos"
          description="Bancos del cliente para el origen o destino de transferencias y cheques."
          placeholder="Ej. Banreservas"
          kind="bank"
          entities={entities.filter((entity) => entity.kind === "bank")}
        />
      </CardContent>
    </Card>
  );
}
