"use client";

import { Button, Input, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue, Tabs, TabsContent, TabsList, TabsTrigger } from "@autiva/ui/components";
import { Plus } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { RoleGate } from "@/components/role-gate";
import { HelpLabel } from "@/components/help-label";
import { fmtMoney } from "@/lib/format";
import { canEditModule, type Role } from "@/lib/permissions";
import { AssignMechanicForm, RepairActions, RepairItemsForm } from "./workshop-forms";
import { createRepairOrderAction } from "./actions";
import type { WorkshopVehicleRow } from "@/lib/workshop-vehicles";
import { WorkshopVehiclesTab, type WorkshopFilterOption } from "./workshop-vehicles-tab";
import { WorkshopsTab, type BranchOption, type WorkshopRow } from "./workshops-tab";

export interface OrderRow {
  id: string;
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

export function WorkshopClient({
  orders,
  items,
  mechanics,
  vehicleOptions,
  workshops,
  branches,
  workshopVehicles,
  workshopFilterOptions,
  role
}: {
  orders: OrderRow[];
  items: ItemRow[];
  mechanics: { id: string; full_name: string | null }[];
  vehicleOptions: { id: string; label: string }[];
  workshops: WorkshopRow[];
  branches: BranchOption[];
  workshopVehicles: WorkshopVehicleRow[];
  workshopFilterOptions: WorkshopFilterOption[];
  role: string;
}) {
  const canEdit = canEditModule(role as Role, "workshop");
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
    { key: "assign", header: "Mecánico", mobileFullWidth: true, cell: (o) => canEdit ? <AssignMechanicForm orderId={o.id} mechanics={mechanics} /> : readonlyCell },
    { key: "items", header: "Partida", mobileFullWidth: true, cell: (o) => canEdit ? <RepairItemsForm orderId={o.id} /> : readonlyCell },
    { key: "actions", header: "Cambiar estado", mobileFullWidth: true, cell: (o) => canEdit ? <RepairActions orderId={o.id} status={o.status} /> : readonlyCell }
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
            <RoleGate role={role} module="workshop">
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
                   <div className="grid gap-2">
                     <HelpLabel htmlFor="ro-desc" help="Describe el problema reportado o el trabajo inicial que debe realizar el taller.">Descripción</HelpLabel>
                    <Input id="ro-desc" name="description" />
                  </div>
                </div>
              </FormDialog>
            </RoleGate>
          }
        />
      </TabsContent>

      <TabsContent value="in-workshops" className="space-y-4">
        <WorkshopVehiclesTab rows={workshopVehicles} workshops={workshopFilterOptions} mechanics={mechanics} role={role} />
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
        <WorkshopsTab workshops={workshops} branches={branches} role={role} />
      </TabsContent>
    </Tabs>
  );
}
