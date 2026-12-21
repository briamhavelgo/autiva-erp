"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Badge, Button, Input, Label, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue, Tabs, TabsContent,
  TabsList, TabsTrigger, Textarea
} from "@autiva/ui/components";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { PART_KINDS, PART_KIND_LABELS, normalizeVin, summarizeStockByWarehouse, vinDiffers, type PartKind } from "@/lib/warehouse-parts";
import {
  createWarehouseAction, reassignPartVinAction, registerPartAction, registerPartEntryAction, registerPartExitAction,
  updatePartDetailsAction, updateWarehouseAction
} from "./actions";
import { VinText, WarehouseMovements, type MovementFilterValues, type MovementRow } from "./warehouse-movements";

export interface WarehouseRow {
  id: string;
  name: string;
  location: string | null;
  is_active: boolean;
}

export interface PartRow {
  id: string;
  warehouse_id: string;
  warehouse_name: string;
  kind: string;
  name: string;
  part_number: string | null;
  assigned_vin: string | null;
  assigned_vehicle_id: string | null;
  quantity_on_hand: number;
  notes: string | null;
}

interface Props {
  warehouses: WarehouseRow[];
  parts: PartRow[];
  /** Hay más piezas de las que carga la pantalla. */
  partsTruncated: boolean;
  /** La página del historial que coincide con los filtros de la URL. */
  movements: MovementRow[];
  /** Movimientos que coinciden con los filtros, en todas las páginas. */
  movementCount: number;
  movementFilters: MovementFilterValues;
  /** Usuarios del dealer, para filtrar el historial por quién registró el movimiento. */
  movementUsers: { id: string; name: string }[];
  /** Pieza cuyo historial se está viendo. */
  partFilter: { id: string; name: string } | null;
  initialTab: "stock" | "movements";
  canManageWarehouses: boolean;
  canRegisterPart: boolean;
  canEditPart: boolean;
  canEnter: boolean;
  canExit: boolean;
  canAssignVin: boolean;
  canChangeVin: boolean;
}

const VIN_PATTERN = "[A-Za-z0-9\\- ]{5,40}";

function NewPartFields({ warehouses }: { warehouses: WarehouseRow[] }) {
  const [kind, setKind] = useState<PartKind>("individual");
  const activeWarehouses = warehouses.filter((warehouse) => warehouse.is_active);
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor="part-warehouse">Almacén *</Label>
        <Select name="warehouse_id" required defaultValue={activeWarehouses.length === 1 ? activeWarehouses[0]?.id : undefined}>
          <SelectTrigger id="part-warehouse"><SelectValue placeholder="Selecciona el almacén" /></SelectTrigger>
          <SelectContent>
            {activeWarehouses.length ? activeWarehouses.map((warehouse) => (
              <SelectItem key={warehouse.id} value={warehouse.id}>{warehouse.name}</SelectItem>
            )) : <SelectEmpty>Crea primero un almacén.</SelectEmpty>}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="part-kind">Tipo *</Label>
        <Select name="kind" value={kind} onValueChange={(value) => setKind(value as PartKind)}>
          <SelectTrigger id="part-kind"><SelectValue /></SelectTrigger>
          <SelectContent>
            {PART_KINDS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {kind === "individual"
            ? "Una sola pieza, siempre ligada al chasis de su vehículo."
            : "Varias unidades iguales. Puede quedar sin vehículo asignado."}
        </p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="part-name">Descripción *</Label>
        <Input id="part-name" name="name" required minLength={2} maxLength={160} placeholder="Faro delantero izquierdo" />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="part-number">Código</Label>
          <Input id="part-number" name="part_number" maxLength={80} />
        </div>
        {kind === "group" ? (
          <div className="grid gap-2">
            <Label htmlFor="part-quantity">Cantidad *</Label>
            <Input id="part-quantity" name="quantity" type="number" inputMode="numeric" required min={1} step={1} defaultValue={1} />
          </div>
        ) : null}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="part-vin">Chasis (VIN) del vehículo{kind === "individual" ? " *" : ""}</Label>
        <Input id="part-vin" name="assigned_vin" required={kind === "individual"} pattern={VIN_PATTERN} maxLength={40} autoCapitalize="characters" className="font-mono uppercase" />
        <p className="text-xs text-muted-foreground">
          {kind === "individual"
            ? "Obligatorio: toda pieza individual requiere chasis."
            : "Opcional. Si lo indicas, la salida exigirá digitar el VIN de destino."}
        </p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="part-notes">Notas</Label>
        <Textarea id="part-notes" name="notes" rows={2} maxLength={1000} />
      </div>
    </>
  );
}

function ExitFields({ part }: { part: PartRow }) {
  const [vin, setVin] = useState("");
  const differs = vinDiffers(part.assigned_vin, vin);
  const assigned = part.assigned_vin !== null;
  return (
    <>
      <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
        En existencia: <span className="font-medium text-foreground">{part.quantity_on_hand}</span> · {part.warehouse_name}.{" "}
        {assigned
          ? "Está asignada a un vehículo: digita el VIN del vehículo al que va."
          : "No tiene vehículo asignado: puede salir sin chasis."}
      </p>
      {part.kind === "group" ? (
        <div className="grid gap-2">
          <Label htmlFor={`exit-quantity-${part.id}`}>Cantidad *</Label>
          <Input id={`exit-quantity-${part.id}`} name="quantity" type="number" inputMode="numeric" required min={1} max={part.quantity_on_hand} step={1} defaultValue={1} />
        </div>
      ) : <input type="hidden" name="quantity" value="1" />}
      <div className="grid gap-2">
        <Label htmlFor={`exit-vin-${part.id}`}>VIN del vehículo de destino{assigned ? " *" : ""}</Label>
        <Input
          id={`exit-vin-${part.id}`} name="destination_vin" required={assigned} pattern={VIN_PATTERN} maxLength={40}
          autoCapitalize="characters" autoComplete="off" className="font-mono uppercase" value={vin} onChange={(event) => setVin(event.target.value)}
        />
      </div>
      {differs ? (
        <p role="alert" className="rounded-md bg-warning/15 px-3 py-2 text-xs text-foreground">
          El VIN digitado ({normalizeVin(vin)}) no coincide con el asignado ({part.assigned_vin}). Para continuar indica el motivo.
        </p>
      ) : null}
      {assigned ? (
        <div className="grid gap-2">
          <Label htmlFor={`exit-reason-${part.id}`}>Motivo{differs ? " *" : " (solo si el VIN difiere)"}</Label>
          <Textarea id={`exit-reason-${part.id}`} name="reason" rows={2} maxLength={500} required={differs} minLength={differs ? 5 : undefined} placeholder="Por qué la pieza va a un vehículo distinto del asignado" />
        </div>
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor={`exit-notes-${part.id}`}>Notas</Label>
        <Input id={`exit-notes-${part.id}`} name="notes" maxLength={500} placeholder="Quién la retira, orden de taller…" />
      </div>
    </>
  );
}

export function WarehouseClient({
  warehouses, parts, partsTruncated, movements, movementCount, movementFilters, movementUsers, partFilter, initialTab,
  canManageWarehouses, canRegisterPart, canEditPart, canEnter: mayEnter, canExit, canAssignVin, canChangeVin
}: Props) {
  // La pestaña es estado local: los filtros del historial cambian la URL y la página se vuelve a cargar sin perderla.
  const [tab, setTab] = useState<string>(initialTab);
  // Filtros de Existencias, en el navegador. Los de Movimientos viven en la URL y se aplican en el servidor.
  const [warehouseFilter, setWarehouseFilter] = useState("all");
  const [stockFilter, setStockFilter] = useState("in_stock");

  const stockByWarehouse = new Map(summarizeStockByWarehouse(parts).map((summary) => [summary.warehouseId, summary]));
  const visibleParts = parts.filter((part) =>
    (warehouseFilter === "all" || part.warehouse_id === warehouseFilter) &&
    (stockFilter === "all" || (stockFilter === "in_stock" ? part.quantity_on_hand > 0 : part.quantity_on_hand === 0))
  );

  const partColumns: Column<PartRow>[] = [
    {
      key: "name",
      header: "Pieza",
      cell: (row) => (
        <div className="space-y-0.5 text-sm">
          <p className="font-medium">{row.name}</p>
          <p className="text-xs text-muted-foreground">
            {PART_KIND_LABELS[row.kind] ?? row.kind}{row.part_number ? ` · ${row.part_number}` : ""}
          </p>
        </div>
      ),
      sortValue: (row) => row.name
    },
    { key: "warehouse_name", header: "Almacén", hideOnMobile: true, cell: (row) => row.warehouse_name, sortValue: (row) => row.warehouse_name },
    {
      key: "assigned_vin",
      header: "Chasis asignado",
      cell: (row) => <VinText vin={row.assigned_vin} vehicleId={row.assigned_vehicle_id} />,
      sortValue: (row) => row.assigned_vin ?? ""
    },
    {
      key: "quantity_on_hand",
      header: "Existencia",
      className: "text-right",
      cell: (row) => row.quantity_on_hand > 0
        ? <span className="font-medium tabular-nums">{row.quantity_on_hand}</span>
        : <Badge variant="outline">Sin existencia</Badge>,
      sortValue: (row) => row.quantity_on_hand
    },
    {
      key: "notes",
      header: "Notas",
      hideOnMobile: true,
      cell: (row) => row.notes ? <span className="line-clamp-2 max-w-[200px]" title={row.notes}>{row.notes}</span> : <span className="text-muted-foreground">-</span>
    },
    {
      key: "history",
      header: "",
      className: "text-right",
      cell: (row) => (
        <Button asChild variant="ghost" size="sm">
          <Link href={`/warehouse?part=${row.id}`} scroll={false} onClick={() => setTab("movements")}>Historial</Link>
        </Button>
      )
    }
  ];

  if (mayEnter || canExit || canEditPart || canAssignVin || canChangeVin) {
    partColumns.push({
      key: "actions",
      header: "",
      className: "text-right",
      mobileFullWidth: true,
      cell: (row) => {
        const canReassign = row.assigned_vin === null ? canAssignVin : canChangeVin;
        const canEnter = mayEnter && (row.kind === "group" || row.quantity_on_hand === 0);
        return (
          <div className="flex flex-wrap justify-end gap-1">
            {canExit && row.quantity_on_hand > 0 ? (
              <FormDialog
                trigger={<Button size="sm">Salida</Button>}
                title="Registrar salida"
                description={row.name}
                action={registerPartExitAction}
                hiddenInputs={[{ name: "part_id", value: row.id }]}
                submitLabel="Registrar salida"
              >
                <ExitFields part={row} />
              </FormDialog>
            ) : null}
            {canEnter ? (
              <FormDialog
                trigger={<Button variant="outline" size="sm">Entrada</Button>}
                title="Registrar entrada"
                description={row.name}
                action={registerPartEntryAction}
                hiddenInputs={[{ name: "part_id", value: row.id }]}
                submitLabel="Registrar entrada"
              >
                {row.kind === "group" ? (
                  <div className="grid gap-2">
                    <Label htmlFor={`entry-quantity-${row.id}`}>Cantidad *</Label>
                    <Input id={`entry-quantity-${row.id}`} name="quantity" type="number" inputMode="numeric" required min={1} step={1} defaultValue={1} />
                  </div>
                ) : (
                  <>
                    <input type="hidden" name="quantity" value="1" />
                    <p className="text-sm text-muted-foreground">La pieza vuelve al almacén con una unidad.</p>
                  </>
                )}
                <div className="grid gap-2">
                  <Label htmlFor={`entry-notes-${row.id}`}>Notas</Label>
                  <Input id={`entry-notes-${row.id}`} name="notes" maxLength={500} placeholder="Origen de la entrada" />
                </div>
              </FormDialog>
            ) : null}
            {canReassign ? (
              <FormDialog
                trigger={<Button variant="outline" size="sm">{row.assigned_vin ? "Cambiar chasis" : "Asignar chasis"}</Button>}
                title={row.assigned_vin ? "Cambiar el chasis asignado" : "Asignar a un vehículo"}
                description={row.assigned_vin ? `${row.name} · asignada a ${row.assigned_vin}` : row.name}
                action={reassignPartVinAction}
                hiddenInputs={[{ name: "part_id", value: row.id }]}
                submitLabel="Guardar chasis"
              >
                <div className="grid gap-2">
                  <Label htmlFor={`reassign-vin-${row.id}`}>Chasis (VIN){row.kind === "individual" || !row.assigned_vin ? " *" : ""}</Label>
                  <Input id={`reassign-vin-${row.id}`} name="vin" required={row.kind === "individual" || !row.assigned_vin} pattern={VIN_PATTERN} maxLength={40} autoCapitalize="characters" className="font-mono uppercase" />
                  {row.kind === "group" && row.assigned_vin ? (
                    <p className="text-xs text-muted-foreground">Déjalo vacío para dejar el grupo sin vehículo asignado.</p>
                  ) : null}
                </div>
                {row.assigned_vin ? (
                  <div className="grid gap-2">
                    <Label htmlFor={`reassign-reason-${row.id}`}>Motivo *</Label>
                    <Textarea id={`reassign-reason-${row.id}`} name="reason" required minLength={5} maxLength={500} rows={2} />
                    <p className="text-xs text-muted-foreground">El cambio queda en el historial con el VIN anterior y el nuevo.</p>
                  </div>
                ) : null}
              </FormDialog>
            ) : null}
            {canEditPart ? (
              <FormDialog
                trigger={<Button variant="ghost" size="sm">Editar</Button>}
                title="Editar la pieza"
                description="La existencia y el chasis solo cambian con movimientos."
                action={updatePartDetailsAction}
                hiddenInputs={[{ name: "part_id", value: row.id }]}
                submitLabel="Guardar cambios"
              >
                <div className="grid gap-2">
                  <Label htmlFor={`edit-name-${row.id}`}>Descripción *</Label>
                  <Input id={`edit-name-${row.id}`} name="name" required minLength={2} maxLength={160} defaultValue={row.name} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor={`edit-number-${row.id}`}>Código</Label>
                  <Input id={`edit-number-${row.id}`} name="part_number" maxLength={80} defaultValue={row.part_number ?? ""} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor={`edit-notes-${row.id}`}>Notas</Label>
                  <Textarea id={`edit-notes-${row.id}`} name="notes" rows={2} maxLength={1000} defaultValue={row.notes ?? ""} />
                </div>
              </FormDialog>
            ) : null}
          </div>
        );
      }
    });
  }

  const warehouseColumns: Column<WarehouseRow>[] = [
    { key: "name", header: "Almacén", cell: (row) => row.name, sortValue: (row) => row.name },
    { key: "location", header: "Ubicación", hideOnMobile: true, cell: (row) => row.location ?? <span className="text-muted-foreground">-</span> },
    {
      key: "items",
      header: "Piezas con existencia",
      className: "text-right",
      cell: (row) => <span className="tabular-nums">{stockByWarehouse.get(row.id)?.items ?? 0}</span>,
      sortValue: (row) => stockByWarehouse.get(row.id)?.items ?? 0
    },
    {
      key: "units",
      header: "Unidades",
      className: "text-right",
      cell: (row) => <span className="tabular-nums">{stockByWarehouse.get(row.id)?.units ?? 0}</span>,
      sortValue: (row) => stockByWarehouse.get(row.id)?.units ?? 0
    },
    {
      key: "is_active",
      header: "Estado",
      cell: (row) => <Badge variant={row.is_active ? "success" : "outline"}>{row.is_active ? "Activo" : "Inactivo"}</Badge>,
      sortValue: (row) => (row.is_active ? 0 : 1)
    }
  ];
  if (canManageWarehouses) {
    warehouseColumns.push({
      key: "actions",
      header: "",
      className: "text-right",
      mobileFullWidth: true,
      cell: (row) => (
        <FormDialog
          trigger={<Button variant="outline" size="sm">Editar</Button>}
          title="Editar almacén"
          action={updateWarehouseAction}
          hiddenInputs={[{ name: "warehouse_id", value: row.id }]}
          submitLabel="Guardar cambios"
        >
          <div className="grid gap-2">
            <Label htmlFor={`warehouse-name-${row.id}`}>Nombre *</Label>
            <Input id={`warehouse-name-${row.id}`} name="name" required minLength={2} maxLength={120} defaultValue={row.name} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`warehouse-location-${row.id}`}>Ubicación</Label>
            <Input id={`warehouse-location-${row.id}`} name="location" maxLength={200} defaultValue={row.location ?? ""} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`warehouse-active-${row.id}`}>Estado</Label>
            <Select name="is_active" defaultValue={row.is_active ? "true" : "false"}>
              <SelectTrigger id={`warehouse-active-${row.id}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="true">Activo</SelectItem>
                <SelectItem value="false">Inactivo (no recibe piezas nuevas)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </FormDialog>
      )
    });
  }

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList className="h-auto w-full flex-wrap justify-start gap-1">
        <TabsTrigger value="stock">Existencias ({parts.filter((part) => part.quantity_on_hand > 0).length})</TabsTrigger>
        <TabsTrigger value="movements">Movimientos</TabsTrigger>
        <TabsTrigger value="warehouses">Almacenes ({warehouses.length})</TabsTrigger>
      </TabsList>

      <TabsContent value="stock" className="space-y-4">
        <DataTable
          data={visibleParts}
          columns={partColumns}
          searchKeys={["name", "part_number", "assigned_vin", "warehouse_name"]}
          searchPlaceholder="Buscar por pieza, código o chasis…"
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <Select value={warehouseFilter} onValueChange={setWarehouseFilter}>
                <SelectTrigger className="w-[200px]" aria-label="Filtrar por almacén"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los almacenes</SelectItem>
                  {warehouses.map((warehouse) => <SelectItem key={warehouse.id} value={warehouse.id}>{warehouse.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={stockFilter} onValueChange={setStockFilter}>
                <SelectTrigger className="w-[170px]" aria-label="Filtrar por existencia"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="in_stock">Con existencia</SelectItem>
                  <SelectItem value="out">Sin existencia</SelectItem>
                  <SelectItem value="all">Todas</SelectItem>
                </SelectContent>
              </Select>
              {canRegisterPart ? (
                <FormDialog
                  trigger={<Button>Nueva pieza</Button>}
                  title="Registrar una pieza"
                  description="El alta deja registrada la entrada inicial al almacén."
                  action={registerPartAction}
                  submitLabel="Registrar pieza"
                >
                  <NewPartFields warehouses={warehouses} />
                </FormDialog>
              ) : null}
            </div>
          }
          emptyTitle="Sin piezas"
          emptyDescription={warehouses.length === 0
            ? "Crea primero un almacén en la pestaña Almacenes."
            : "No hay piezas con esos filtros. Registra una con el botón Nueva pieza."}
        />
        {partsTruncated ? (
          <p role="status" className="rounded-md bg-warning/15 px-3 py-2 text-xs text-foreground">
            El almacén tiene más piezas de las que esta pantalla carga: se muestran las primeras {parts.length.toLocaleString("es-DO")} por orden alfabético.
          </p>
        ) : null}
      </TabsContent>

      <TabsContent value="movements" className="space-y-4">
        <WarehouseMovements
          movements={movements}
          totalCount={movementCount}
          filters={movementFilters}
          warehouses={warehouses}
          users={movementUsers}
          partFilter={partFilter}
        />
      </TabsContent>

      <TabsContent value="warehouses" className="space-y-4">
        <DataTable
          data={warehouses}
          columns={warehouseColumns}
          searchKeys={["name", "location"]}
          searchPlaceholder="Buscar almacén…"
          toolbar={canManageWarehouses ? (
            <FormDialog
              trigger={<Button>Nuevo almacén</Button>}
              title="Nuevo almacén"
              action={createWarehouseAction}
              submitLabel="Crear almacén"
            >
              <div className="grid gap-2">
                <Label htmlFor="warehouse-name-new">Nombre *</Label>
                <Input id="warehouse-name-new" name="name" required minLength={2} maxLength={120} placeholder="Almacén principal" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="warehouse-location-new">Ubicación</Label>
                <Input id="warehouse-location-new" name="location" maxLength={200} />
              </div>
            </FormDialog>
          ) : undefined}
          emptyTitle="Sin almacenes"
          emptyDescription={canManageWarehouses ? "Crea el primer almacén para registrar piezas." : "Gerencia todavía no ha creado almacenes."}
        />
      </TabsContent>
    </Tabs>
  );
}
