"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, Input, Label, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import { createSupabaseBrowserClient } from "@autiva/database/supabase-browser";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate } from "@/lib/format";
import {
  CLAIM_CATEGORIES, CLAIM_CATEGORY_LABELS, CLAIM_PRIORITIES, CLAIM_PRIORITY_LABELS, CLAIM_PRIORITY_VARIANTS, CLAIM_RESPONSE_HOURS,
  CLAIM_URGENT_REASON_LABELS, CLAIM_URGENT_REASONS,
  CLAIM_STATUSES, CLAIM_STATUS_LABELS, CLAIM_STATUS_VARIANTS, claimResponseState, WARRANTY_DECISION_STATUSES
} from "@/lib/claims";
import {
  completeClaimAttachmentUploadAction, createClaimAction, prepareClaimAttachmentUploadAction, updateClaimStatusAction
} from "./actions";

export interface ClaimRow {
  id: string;
  claim_date: string;
  category: string;
  status: string;
  priority: string;
  urgent_reason: string | null;
  assigned_to: string | null;
  assigned_name: string | null;
  due_at: string | null;
  first_response_at: string | null;
  attachments: { id: string; file_name: string; description: string | null; size_bytes: number }[];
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
  assignees: { id: string; full_name: string }[];
  currentUserId: string;
  /** Solo el dueño y el administrador aprueban o rechazan una garantía. */
  canDecideWarranty: boolean;
  canEdit: boolean;
  initialCustomerId: string | null;
  openNew: boolean;
  today: string;
}

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

// Prioridad y motivo de urgencia van juntos: elegir un caso urgente deja la prioridad en "Urgente".
function PriorityFields({ idSuffix, initialPriority, initialReason, hint }: { idSuffix: string; initialPriority: string; initialReason: string | null; hint?: boolean }) {
  const [priority, setPriority] = useState(initialPriority);
  const [reason, setReason] = useState(initialReason ?? "none");
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor={`claim-priority-${idSuffix}`}>Prioridad{hint ? " *" : ""}</Label>
        <Select name="priority" value={reason !== "none" ? "urgent" : priority} onValueChange={setPriority} disabled={reason !== "none"}>
          <SelectTrigger id={`claim-priority-${idSuffix}`}><SelectValue /></SelectTrigger>
          <SelectContent>
            {CLAIM_PRIORITIES.map((item) => (
              <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`claim-urgent-${idSuffix}`}>Caso urgente (opcional)</Label>
        <Select
          name="urgent_reason"
          value={reason}
          onValueChange={(value) => {
            setReason(value);
            if (value !== "none") setPriority("urgent");
          }}
        >
          <SelectTrigger id={`claim-urgent-${idSuffix}`}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No es un caso urgente</SelectItem>
            {CLAIM_URGENT_REASONS.map((item) => (
              <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hint ? <p className="text-xs text-muted-foreground">Son urgentes: falla mecánica grave, vehículo inmovilizado, falla de frenos o dirección y documentos con error.</p> : null}
      </div>
      {/* El selector de prioridad se deshabilita con un caso urgente; este campo garantiza que viaje el valor. */}
      {reason !== "none" ? <input type="hidden" name="priority" value="urgent" /> : null}
    </>
  );
}

function ResponseBadge({ claim }: { claim: ClaimRow }) {
  const state = claimResponseState(claim, new Date());
  if (state.kind === "overdue") return <Badge variant="destructive">Sin responder · {state.hoursLate} h de atraso</Badge>;
  if (state.kind === "on_time") return <Badge variant="warning">Responder en {state.hoursLeft} h</Badge>;
  return null;
}

// Adjuntos de una reclamación: la carga va directo al almacenamiento con una URL firmada.
function ClaimAttachmentsDialog({ claim, canEdit }: { claim: ClaimRow; canEdit: boolean }) {
  const router = useRouter();
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});
  const [pending, setPending] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      setMessage({ error: "Selecciona un archivo" });
      return;
    }
    const input = { fileName: file.name, contentType: file.type, size: file.size, description: String(formData.get("description") ?? "") };
    setPending(true);
    setMessage({});
    try {
      const prepared = await prepareClaimAttachmentUploadAction(claim.id, input);
      if (prepared.error || !prepared.path || !prepared.token) {
        setMessage({ error: prepared.error ?? "No se pudo preparar la carga del archivo" });
        return;
      }
      const { error: uploadError } = await createSupabaseBrowserClient()
        .storage.from("claim-attachments")
        .uploadToSignedUrl(prepared.path, prepared.token, file, { contentType: file.type });
      if (uploadError) {
        setMessage({ error: "No se pudo guardar el archivo" });
        return;
      }
      const result = await completeClaimAttachmentUploadAction(claim.id, { ...input, path: prepared.path });
      setMessage(result);
      if (result.success) {
        form.reset();
        router.refresh();
      }
    } catch {
      setMessage({ error: "No se pudo guardar el archivo" });
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">Adjuntos ({claim.attachments.length})</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Adjuntos de la reclamación</DialogTitle>
          <DialogDescription>{claim.customer_name} · {fmtDate(claim.claim_date)}</DialogDescription>
        </DialogHeader>
        {claim.attachments.length === 0 ? <p className="text-sm text-muted-foreground">Sin archivos adjuntos.</p> : (
          <ul className="divide-y rounded-md border px-3 text-sm">
            {claim.attachments.map((attachment) => (
              <li key={attachment.id} className="py-1.5">
                <a href={`/api/claims/attachments/${attachment.id}`} className="text-primary underline-offset-2 hover:underline" target="_blank" rel="noopener noreferrer">{attachment.file_name}</a>
                <span className="text-xs text-muted-foreground"> · {formatSize(attachment.size_bytes)}</span>
                {attachment.description ? <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">{attachment.description}</span> : null}
              </li>
            ))}
          </ul>
        )}
        {canEdit ? (
          <form onSubmit={handleSubmit} className="grid gap-2">
            <Label htmlFor={`claim-file-${claim.id}`}>Foto o documento (PDF, JPEG, PNG o WEBP, máx. 10 MB)</Label>
            <Input id={`claim-file-${claim.id}`} name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required />
            <Label htmlFor={`claim-file-desc-${claim.id}`}>Descripción (opcional)</Label>
            <Input id={`claim-file-desc-${claim.id}`} name="description" maxLength={300} />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" size="sm" disabled={pending}>{pending ? "Subiendo…" : "Adjuntar archivo"}</Button>
              {message.error ? <p role="alert" className="text-sm text-destructive">{message.error}</p> : null}
              {message.success ? <p role="status" className="text-sm text-success">{message.success}</p> : null}
            </div>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function ClaimsClient({ claims, customers, vehicles, saleOrders, assignees, currentUserId, canDecideWarranty, canEdit, initialCustomerId, openNew, today }: Props) {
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
        <div className="flex flex-col items-start gap-1">
          <StatusBadge value={row.status} labels={CLAIM_STATUS_LABELS} variants={CLAIM_STATUS_VARIANTS} />
          <ResponseBadge claim={row} />
        </div>
      )
    },
    {
      key: "priority",
      header: "Prioridad",
      hideOnMobile: true,
      cell: (row) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge value={row.priority} labels={CLAIM_PRIORITY_LABELS} variants={CLAIM_PRIORITY_VARIANTS} />
          {row.urgent_reason ? <span className="text-xs text-muted-foreground">{CLAIM_URGENT_REASON_LABELS[row.urgent_reason] ?? row.urgent_reason}</span> : null}
        </div>
      ),
      sortValue: (row) => ["urgent", "normal", "low"].indexOf(row.priority)
    },
    {
      key: "assigned",
      header: "Responsable",
      hideOnMobile: true,
      cell: (row) => row.assigned_name ?? <span className="text-muted-foreground">Sin responsable</span>,
      sortValue: (row) => row.assigned_name ?? ""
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
        <div className="flex flex-wrap justify-end gap-1">
        <ClaimAttachmentsDialog claim={row} canEdit={canEdit} />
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
                  <SelectItem
                    key={status.value}
                    value={status.value}
                    disabled={
                      row.category === "warranty" && !canDecideWarranty && status.value !== row.status &&
                      (WARRANTY_DECISION_STATUSES as readonly string[]).includes(status.value)
                    }
                  >
                    {status.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <PriorityFields idSuffix={row.id} initialPriority={row.priority} initialReason={row.urgent_reason} />
          <div className="grid gap-2">
            <Label htmlFor={`claim-assignee-${row.id}`}>Responsable</Label>
            <Select name="assigned_to" defaultValue={row.assigned_to ?? undefined} required>
              <SelectTrigger id={`claim-assignee-${row.id}`}><SelectValue placeholder="Selecciona" /></SelectTrigger>
              <SelectContent>
                {assignees.map((person) => (
                  <SelectItem key={person.id} value={person.id}>{person.full_name}</SelectItem>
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
          {row.category === "warranty" && !canDecideWarranty ? (
            <p className="text-xs text-muted-foreground">Aprobar o rechazar una garantía lo hace el dueño o el administrador.</p>
          ) : null}
          <p className="text-xs text-muted-foreground">{row.description}</p>
        </FormDialog>
        </div>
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
          value={customerId}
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
      <PriorityFields idSuffix="new" initialPriority="normal" initialReason={null} hint />
      <div className="grid gap-2">
        <Label htmlFor="claim-assignee">Responsable *</Label>
        <Select name="assigned_to" defaultValue={assignees.some((person) => person.id === currentUserId) ? currentUserId : undefined} required>
          <SelectTrigger id="claim-assignee"><SelectValue placeholder="Selecciona el responsable" /></SelectTrigger>
          <SelectContent>
            {assignees.map((person) => (
              <SelectItem key={person.id} value={person.id}>{person.full_name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Debe responder en {CLAIM_RESPONSE_HOURS} horas.</p>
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
