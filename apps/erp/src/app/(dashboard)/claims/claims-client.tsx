"use client";

import { useState } from "react";
import { Button, Input, Label, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate } from "@/lib/format";
import { CLAIM_CATEGORIES, CLAIM_CATEGORY_LABELS, CLAIM_STATUSES, CLAIM_STATUS_LABELS, CLAIM_STATUS_VARIANTS } from "@/lib/claims";
import { createClaimAction, updateClaimStatusAction } from "./actions";

export interface ClaimRow {
  id: string;
  claim_date: string;
  category: string;
  status: string;
  description: string;
  resolution: string | null;
  customer_name: string;
  vehicle_label: string | null;
  order_no: string | null;
}

interface Props {
  claims: ClaimRow[];
  customers: { id: string; full_name: string }[];
  vehicles: { id: string; label: string }[];
  saleOrders: { id: string; order_no: string; customer_id: string | null; vehicle_id: string | null }[];
  canEdit: boolean;
  initialCustomerId: string | null;
  openNew: boolean;
  today: string;
}

export function ClaimsClient({ claims, customers, vehicles, saleOrders, canEdit, initialCustomerId, openNew, today }: Props) {
  const [customerId, setCustomerId] = useState(initialCustomerId ?? "");
  const [orderId, setOrderId] = useState("none");
  const [vehicleId, setVehicleId] = useState("none");

  // shortcut: filtra las 200 órdenes más recientes ya cargadas; pasar a búsqueda server-side si un dealer crece.
  const customerOrders = customerId ? saleOrders.filter((order) => order.customer_id === customerId) : [];
  const customerVehicleIds = new Set(
    customerOrders.map((order) => order.vehicle_id).filter((id): id is string => Boolean(id))
  );
  const customerVehicles = vehicles.filter((vehicle) => customerVehicleIds.has(vehicle.id));
  const selectedOrder = customerOrders.find((order) => order.id === orderId) ?? null;
  const lockedVehicleId = selectedOrder?.vehicle_id ?? null;
  const lockedVehicle = lockedVehicleId ? vehicles.find((vehicle) => vehicle.id === lockedVehicleId) ?? null : null;

  const columns: Column<ClaimRow>[] = [
    { key: "claim_date", header: "Fecha", cell: (row) => fmtDate(row.claim_date), sortValue: (row) => row.claim_date },
    { key: "customer_name", header: "Cliente", cell: (row) => row.customer_name, sortValue: (row) => row.customer_name },
    {
      key: "vehicle",
      header: "Vehículo / orden",
      hideOnMobile: true,
      cell: (row) => (
        <div className="space-y-0.5 text-sm">
          {row.vehicle_label ? <p>{row.vehicle_label}</p> : null}
          {row.order_no ? <p className="text-xs text-muted-foreground">Orden {row.order_no}</p> : null}
          {!row.vehicle_label && !row.order_no ? <span className="text-muted-foreground">-</span> : null}
        </div>
      )
    },
    {
      key: "category",
      header: "Categoría",
      hideOnMobile: true,
      cell: (row) => CLAIM_CATEGORY_LABELS[row.category] ?? row.category
    },
    {
      key: "status",
      header: "Estado",
      cell: (row) => (
        <StatusBadge value={row.status} labels={CLAIM_STATUS_LABELS} variants={CLAIM_STATUS_VARIANTS} />
      )
    },
    {
      key: "description",
      header: "Descripción",
      hideOnMobile: true,
      cell: (row) => (
        <span className="line-clamp-2 max-w-[260px]" title={row.description}>
          {row.description}
        </span>
      )
    }
  ];

  if (canEdit) {
    columns.push({
      key: "actions",
      header: "",
      className: "text-right",
      mobileFullWidth: true,
      cell: (row) => (
        <FormDialog
          trigger={<Button variant="outline" size="sm">Editar</Button>}
          title="Actualizar reclamación"
          description={`${row.customer_name} · ${fmtDate(row.claim_date)}`}
          action={updateClaimStatusAction}
          hiddenInputs={[{ name: "claim_id", value: row.id }]}
          submitLabel="Guardar cambios"
        >
          <div className="grid gap-2">
            <Label htmlFor={`claim-status-${row.id}`}>Estado</Label>
            <Select name="status" defaultValue={row.status}>
              <SelectTrigger id={`claim-status-${row.id}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {CLAIM_STATUSES.map((status) => (
                  <SelectItem key={status.value} value={status.value}>{status.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`claim-resolution-${row.id}`}>Resolución</Label>
            <Textarea
              id={`claim-resolution-${row.id}`}
              name="resolution"
              defaultValue={row.resolution ?? ""}
              rows={3}
              maxLength={2000}
              placeholder="Detalle de la resolución o seguimiento"
            />
          </div>
          <p className="text-xs text-muted-foreground">{row.description}</p>
        </FormDialog>
      )
    });
  }

  const createDialog = canEdit ? (
    <FormDialog
      trigger={<Button>Nueva reclamación</Button>}
      title="Nueva reclamación"
      description="Registra el caso para darle seguimiento."
      action={createClaimAction}
      submitLabel="Crear reclamación"
      defaultOpen={openNew}
    >
      <div className="grid gap-2">
        <Label htmlFor="claim-customer">Cliente *</Label>
        <Select
          name="customer_id"
          required
          value={customerId || undefined}
          onValueChange={(value) => {
            setCustomerId(value);
            setOrderId("none");
            setVehicleId("none");
          }}
        >
          <SelectTrigger id="claim-customer"><SelectValue placeholder="Selecciona cliente" /></SelectTrigger>
          <SelectContent>
            {customers.length ? customers.map((customer) => (
              <SelectItem key={customer.id} value={customer.id}>{customer.full_name}</SelectItem>
            )) : <SelectEmpty>No hay clientes registrados.</SelectEmpty>}
          </SelectContent>
        </Select>
        {!customerId ? (
          <p className="text-xs text-muted-foreground">Selecciona un cliente para ver sus órdenes y vehículos.</p>
        ) : null}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="claim-order">Orden de venta (opcional)</Label>
        <Select
          name="sale_order_id"
          value={orderId}
          onValueChange={(value) => {
            setOrderId(value);
            const nextOrder = customerOrders.find((order) => order.id === value) ?? null;
            setVehicleId(nextOrder?.vehicle_id ?? "none");
          }}
          disabled={!customerId}
        >
          <SelectTrigger id="claim-order"><SelectValue placeholder="Sin orden" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Sin orden</SelectItem>
            {customerOrders.map((order) => (
              <SelectItem key={order.id} value={order.id}>{order.order_no}</SelectItem>
            ))}
            {customerId && customerOrders.length === 0 ? (
              <SelectEmpty>El cliente no tiene ventas registradas.</SelectEmpty>
            ) : null}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="claim-vehicle">Vehículo (opcional)</Label>
        {lockedVehicleId ? (
          <>
            <Input id="claim-vehicle" value={lockedVehicle?.label ?? "Vehículo de la orden"} disabled readOnly />
            <input type="hidden" name="vehicle_id" value={lockedVehicleId} />
          </>
        ) : (
          <Select
            name="vehicle_id"
            value={vehicleId}
            onValueChange={setVehicleId}
            disabled={!customerId}
          >
            <SelectTrigger id="claim-vehicle"><SelectValue placeholder="Sin vehículo" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Sin vehículo</SelectItem>
              {customerVehicles.map((vehicle) => (
                <SelectItem key={vehicle.id} value={vehicle.id}>{vehicle.label}</SelectItem>
              ))}
              {customerId && customerVehicles.length === 0 ? (
                <SelectEmpty>El cliente no tiene vehículos vendidos.</SelectEmpty>
              ) : null}
            </SelectContent>
          </Select>
        )}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="claim-date">Fecha *</Label>
        <Input id="claim-date" name="claim_date" type="date" required defaultValue={today} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="claim-category">Categoría *</Label>
        <Select name="category" defaultValue="warranty">
          <SelectTrigger id="claim-category"><SelectValue /></SelectTrigger>
          <SelectContent>
            {CLAIM_CATEGORIES.map((category) => (
              <SelectItem key={category.value} value={category.value}>{category.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="claim-description">Descripción *</Label>
        <Textarea
          id="claim-description"
          name="description"
          required
          rows={3}
          maxLength={2000}
          placeholder="Qué ocurrió y qué espera el cliente"
        />
      </div>
    </FormDialog>
  ) : null;

  return (
    <DataTable
      data={claims}
      columns={columns}
      searchKeys={["customer_name", "vehicle_label", "order_no", "description"]}
      searchPlaceholder="Buscar por cliente, vehículo u orden…"
      toolbar={createDialog}
      emptyTitle="Sin reclamaciones"
      emptyDescription="Registra la primera reclamación con el botón Nueva reclamación."
    />
  );
}
