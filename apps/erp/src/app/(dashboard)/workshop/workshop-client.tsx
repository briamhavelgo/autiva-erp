"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Input, Label, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue, Tabs, TabsContent, TabsList, TabsTrigger } from "@autiva/ui/components";
import { Plus } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { Can, useCan } from "@/components/permissions-context";
import { HelpLabel } from "@/components/help-label";
import { fmtMoney } from "@/lib/format";
import { AssignMechanicForm, RepairActions, RepairItemsForm } from "./workshop-forms";
import { ReturnExitDialog } from "@/components/vehicle-exit-dialogs";
import { repairOrderNeedsConduce } from "@/lib/workshop-orders";
import { createRepairOrderAction, returnWorkshopExitAction } from "./actions";
import type { WorkshopVehicleRow } from "@/lib/workshop-vehicles";
import { WorkshopVehiclesTab, type WorkshopFilterOption } from "./workshop-vehicles-tab";
import { workshopKindLabel } from "@/lib/workshops";
import { WorkshopsTab, type BranchOption, type WorkshopRow } from "./workshops-tab";

export interface OrderRow {
  id: string;
  vehicle_id: string;
  /** Conduce de taller o pintura abierto del vehículo, si lo hay. */
  exit_id: string | null;
  conduce_no: string | null;
  exit_out_at: string | null;
  exit_odometer_out: number | null;
  ro_no: string;
  vehicle: string;
  vin: string | null;
  diagnosis: string | null;
  status: string;
}

export interface ItemRow {
  id: string;
  ro_no: string;
  description: string;
  item_type: string;
  amount: number;
  currency: string;
}

const REPAIR_STATUS_LABELS: Record<string, string> = {
  received: "Recibida",
  in_progress: "En curso",
  ready: "Lista",
  delivered: "Entregada",
  cancelled: "Cancelada"
};

function statusBadge(status: string) {
  return `rounded-full border px-2 py-0.5 text-xs font-semibold ${
    status === "delivered"
      ? "border-success/30 bg-success/10 text-success"
      : status === "received"
        ? "border-info/30 bg-info/10 text-info"
        : status === "in_progress"
          ? "border-warning/40 bg-warning/15 text-warning"
          : "border-border bg-muted text-muted-foreground"
  }`;
}

/**
 * Taller y conduce de la orden nueva. Un taller externo siempre lleva conduce de salida; uno propio solo si se marca
 * la casilla; sin taller es una reparación interna. El conduce no bloquea la orden: si no se puede registrar, se avisa.
 */
function RepairOrderWorkshopFields({ workshops }: { workshops: WorkshopFilterOption[] }) {
  const [selected, setSelected] = useState("none");
  const [register, setRegister] = useState(false);
  const workshop = workshops.find((item) => item.id === selected) ?? null;
  const needsConduce = repairOrderNeedsConduce(workshop?.kind, register);
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor="ro-workshop">Taller</Label>
        <Select name="workshop_id" value={selected} onValueChange={setSelected}>
          <SelectTrigger id="ro-workshop"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Sin taller (reparación interna)</SelectItem>
            {workshops.map((item) => (
              <SelectItem key={item.id} value={item.id}>{item.name} · {workshopKindLabel(item.kind)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {workshops.length === 0 ? <p className="text-xs text-muted-foreground">Aún no hay talleres activos. Créalos en la pestaña Talleres.</p> : null}
      </div>
      {workshop?.kind === "own" ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="register_conduce" checked={register} onChange={(event) => setRegister(event.target.checked)} className="h-4 w-4" />
          Registrar conduce de salida hacia este taller
        </label>
      ) : null}
      {workshop?.kind === "external" ? (
        <p className="text-xs text-muted-foreground">Un taller externo lleva conduce: se registrará la salida del vehículo al abrir la orden.</p>
      ) : null}
      {needsConduce ? (
        <div className="grid gap-2">
          <Label htmlFor="ro-expected">Regreso esperado</Label>
          <Input id="ro-expected" name="expected_return_at" type="datetime-local" />
          <p className="text-xs text-muted-foreground">Opcional. Pasada esa fecha el vehículo aparece como atrasado.</p>
        </div>
      ) : null}
    </>
  );
}

export function WorkshopClient({
  orders,
  items,
  mechanics,
  vehicleOptions,
  workshops,
  branches,
  workshopVehicles,
  workshopFilterOptions
}: {
  orders: OrderRow[];
  items: ItemRow[];
  mechanics: { id: string; full_name: string | null }[];
  vehicleOptions: { id: string; label: string }[];
  workshops: WorkshopRow[];
  branches: BranchOption[];
  workshopVehicles: WorkshopVehicleRow[];
  workshopFilterOptions: WorkshopFilterOption[];
}) {
  const canAssign = useCan("workshop.assign_mechanic");
  const canItems = useCan("workshop.items");
  const canStatus = useCan("workshop.status");
  const readonlyCell = <span className="text-xs text-muted-foreground">—</span>;

  const orderColumns: Column<OrderRow>[] = [
    { key: "ro_no", header: "RO", sortValue: (o) => o.ro_no, cell: (o) => <span className="font-medium">{o.ro_no}</span> },
    {
      key: "vehicle",
      header: "Vehículo",
      sortValue: (o) => o.vehicle,
      cell: (o) => (
        <div>
          <span>{o.vehicle}</span>
          {o.vin ? <span className="block font-mono text-[11px] text-muted-foreground">{o.vin}</span> : null}
        </div>
      )
    },
    { key: "diagnosis", header: "Descripción", cell: (o) => <span className="block max-w-[220px] truncate text-muted-foreground">{o.diagnosis || "-"}</span> },
    {
      key: "status",
      header: "Estado",
      sortValue: (o) => o.status,
      hideOnMobile: true,
      cell: (o) => <span className={statusBadge(o.status)}>{REPAIR_STATUS_LABELS[o.status] ?? o.status}</span>
    },
    {
      key: "conduce",
      header: "Conduce",
      hideOnMobile: true,
      cell: (o) => o.exit_id && o.conduce_no ? (
        <div className="space-y-1">
          <Link href={`/conduces/${o.exit_id}`} className="whitespace-nowrap font-medium text-primary hover:underline">{o.conduce_no}</Link>
          {canStatus && ["ready", "delivered", "cancelled"].includes(o.status) && o.exit_out_at ? (
            <ReturnExitDialog
              exit={{ id: o.exit_id, conduce_no: o.conduce_no, out_at: o.exit_out_at, odometer_out: o.exit_odometer_out }}
              vehicleId={o.vehicle_id}
              action={returnWorkshopExitAction}
            />
          ) : null}
        </div>
      ) : <Badge variant="outline">Sin conduce</Badge>
    },
    { key: "assign", header: "Mecánico", mobileFullWidth: true, cell: (o) => canAssign ? <AssignMechanicForm orderId={o.id} mechanics={mechanics} /> : readonlyCell },
    { key: "items", header: "Partida", mobileFullWidth: true, cell: (o) => canItems ? <RepairItemsForm orderId={o.id} /> : readonlyCell },
    { key: "actions", header: "Cambiar estado", mobileFullWidth: true, cell: (o) => canStatus ? <RepairActions orderId={o.id} status={o.status} /> : readonlyCell }
  ];

  const itemColumns: Column<ItemRow>[] = [
    { key: "ro_no", header: "RO", sortValue: (i) => i.ro_no, cell: (i) => <span className="font-medium">{i.ro_no}</span> },
    { key: "description", header: "Descripción", cell: (i) => i.description },
    { key: "item_type", header: "Tipo", sortValue: (i) => i.item_type, cell: (i) => <span className="capitalize text-muted-foreground">{i.item_type}</span> },
    { key: "amount", header: "Monto", className: "text-right", sortValue: (i) => i.amount, cell: (i) => fmtMoney(i.amount, i.currency) }
  ];

  return (
    <Tabs defaultValue="orders">
      <TabsList>
        <TabsTrigger value="orders">Órdenes</TabsTrigger>
        <TabsTrigger value="in-workshops">En talleres</TabsTrigger>
        <TabsTrigger value="items">Partidas</TabsTrigger>
        <TabsTrigger value="workshops">Talleres</TabsTrigger>
      </TabsList>

      <TabsContent value="orders" className="space-y-4">
        <DataTable
          data={orders}
          columns={orderColumns}
          searchKeys={["ro_no", "vehicle", "vin", "status"]}
          searchPlaceholder="Buscar por RO, vehículo, VIN o estado…"
          emptyTitle="Sin órdenes de reparación"
          pageSize={10}
          toolbar={
            <Can permission="workshop.create_order">
              <FormDialog
                title="Abrir orden de reparación"
                description="Registra una nueva orden en el taller."
                action={createRepairOrderAction}
                submitLabel="Abrir orden"
                trigger={<Button><Plus /> Nueva orden</Button>}
              >
                <div className="space-y-3">
                   <div className="grid gap-2">
                     <HelpLabel help="Vehículo que ingresa al taller para diagnóstico, mantenimiento o reparación.">Vehículo *</HelpLabel>
                    <Select name="vehicle_id" required>
                      <SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger>
                      <SelectContent>
                        {vehicleOptions.length ? vehicleOptions.map((v) => <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>) : <SelectEmpty>Registra un vehículo disponible antes de abrir una orden.</SelectEmpty>}
                      </SelectContent>
                    </Select>
                  </div>
                   <RepairOrderWorkshopFields workshops={workshopFilterOptions.filter((item) => item.is_active)} />
                  <div className="grid gap-2">
                     <HelpLabel htmlFor="ro-desc" help="Describe el problema reportado o el trabajo inicial que debe realizar el taller.">Descripción</HelpLabel>
                    <Input id="ro-desc" name="description" />
                  </div>
                </div>
              </FormDialog>
            </Can>
          }
        />
      </TabsContent>

      <TabsContent value="in-workshops" className="space-y-4">
        <WorkshopVehiclesTab rows={workshopVehicles} workshops={workshopFilterOptions} mechanics={mechanics} canMove={canStatus} />
      </TabsContent>

      <TabsContent value="items" className="space-y-4">
        <DataTable
          data={items}
          columns={itemColumns}
          searchKeys={["ro_no", "description", "item_type"]}
          emptyTitle="Sin partidas"
          pageSize={10}
        />
      </TabsContent>

      <TabsContent value="workshops" className="space-y-4">
        <WorkshopsTab workshops={workshops} branches={branches} />
      </TabsContent>
    </Tabs>
  );
}
