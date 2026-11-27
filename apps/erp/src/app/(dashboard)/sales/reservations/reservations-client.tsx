"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Badge, Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, Input, Label, Select,
  SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue, Tabs, TabsContent, TabsList, TabsTrigger, Textarea
} from "@autiva/ui/components";
import { createSupabaseBrowserClient } from "@autiva/database/supabase-browser";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate } from "@/lib/format";
import {
  RESERVATION_STATUSES, RESERVATION_STATUS_LABELS, RESERVATION_STATUS_VARIANTS, reservationDeadline
} from "@/lib/vehicle-reservations";
import {
  cancelReservationAction, completeDepositProofUploadAction, createAlliedDealerAction, createReservationAction,
  extendReservationAction, prepareDepositProofUploadAction, updateAlliedDealerAction
} from "./actions";

export interface ReservationRow {
  id: string;
  vehicle_id: string;
  vehicle_label: string;
  vin: string;
  allied_dealer_name: string;
  responsible_name: string | null;
  reserved_on: string;
  expires_on: string;
  status: string;
  status_reason: string | null;
  notes: string | null;
  sale_order_id: string | null;
  order_no: string | null;
  attachments: { id: string; file_name: string; description: string | null; size_bytes: number }[];
}

export interface AlliedDealerRow {
  id: string;
  name: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  customer_id: string | null;
  customer_name: string | null;
  notes: string | null;
  is_active: boolean;
}

interface Props {
  reservations: ReservationRow[];
  alliedDealers: AlliedDealerRow[];
  customers: { id: string; full_name: string }[];
  vehicles: { id: string; label: string }[];
  responsibles: { id: string; full_name: string }[];
  currentUserId: string;
  canEdit: boolean;
  today: string;
}

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function DeadlineBadge({ reservation, today }: { reservation: ReservationRow; today: string }) {
  const deadline = reservationDeadline(reservation, today);
  if (deadline.kind === "overdue") {
    return <Badge variant="destructive">{reservation.sale_order_id ? "Plazo vencido · venta en curso" : `Vencida hace ${deadline.days} d`}</Badge>;
  }
  if (deadline.kind === "today") return <Badge variant="warning">Vence hoy</Badge>;
  if (deadline.kind === "days_left" && deadline.days <= 3) return <Badge variant="warning">Vence en {deadline.days} d</Badge>;
  return null;
}

// Comprobante del depósito que el cliente hizo al dealer aliado: opcional, no registra un cobro propio.
function DepositProofDialog({ reservation, canEdit }: { reservation: ReservationRow; canEdit: boolean }) {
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
      const prepared = await prepareDepositProofUploadAction(reservation.id, input);
      if (prepared.error || !prepared.path || !prepared.token) {
        setMessage({ error: prepared.error ?? "No se pudo preparar la carga del archivo" });
        return;
      }
      const { error: uploadError } = await createSupabaseBrowserClient()
        .storage.from("reservation-deposits")
        .uploadToSignedUrl(prepared.path, prepared.token, file, { contentType: file.type });
      if (uploadError) {
        setMessage({ error: "No se pudo guardar el archivo" });
        return;
      }
      const result = await completeDepositProofUploadAction(reservation.id, { ...input, path: prepared.path });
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
        <Button variant="ghost" size="sm">Comprobantes ({reservation.attachments.length})</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Comprobante del depósito</DialogTitle>
          <DialogDescription>{reservation.vehicle_label} · {reservation.allied_dealer_name}</DialogDescription>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          Es el depósito que el cliente hizo al dealer aliado. Adjuntarlo es opcional: no registra un cobro propio ni cambia el estado de la reserva.
        </p>
        {reservation.attachments.length === 0 ? <p className="text-sm text-muted-foreground">Sin comprobantes adjuntos.</p> : (
          <ul className="divide-y rounded-md border px-3 text-sm">
            {reservation.attachments.map((attachment) => (
              <li key={attachment.id} className="py-1.5">
                <a href={`/api/sales/reservations/attachments/${attachment.id}`} className="text-primary underline-offset-2 hover:underline" target="_blank" rel="noopener noreferrer">{attachment.file_name}</a>
                <span className="text-xs text-muted-foreground"> · {formatSize(attachment.size_bytes)}</span>
                {attachment.description ? <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">{attachment.description}</span> : null}
              </li>
            ))}
          </ul>
        )}
        {canEdit ? (
          <form onSubmit={handleSubmit} className="grid gap-2">
            <Label htmlFor={`deposit-file-${reservation.id}`}>Imagen o PDF (JPEG, PNG, WEBP o PDF, máx. 10 MB)</Label>
            <Input id={`deposit-file-${reservation.id}`} name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required />
            <Label htmlFor={`deposit-desc-${reservation.id}`}>Descripción (opcional)</Label>
            <Input id={`deposit-desc-${reservation.id}`} name="description" maxLength={300} />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" size="sm" disabled={pending}>{pending ? "Subiendo…" : "Adjuntar comprobante"}</Button>
              {message.error ? <p role="alert" className="text-sm text-destructive">{message.error}</p> : null}
              {message.success ? <p role="status" className="text-sm text-success">{message.success}</p> : null}
            </div>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function AlliedDealerFields({ idSuffix, dealer, customers }: { idSuffix: string; dealer?: AlliedDealerRow; customers: Props["customers"] }) {
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor={`allied-name-${idSuffix}`}>Nombre del dealer *</Label>
        <Input id={`allied-name-${idSuffix}`} name="name" required minLength={2} maxLength={160} defaultValue={dealer?.name ?? ""} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor={`allied-contact-${idSuffix}`}>Contacto</Label>
          <Input id={`allied-contact-${idSuffix}`} name="contact_name" maxLength={160} defaultValue={dealer?.contact_name ?? ""} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`allied-phone-${idSuffix}`}>Teléfono</Label>
          <Input id={`allied-phone-${idSuffix}`} name="phone" maxLength={40} defaultValue={dealer?.phone ?? ""} />
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`allied-email-${idSuffix}`}>Correo</Label>
        <Input id={`allied-email-${idSuffix}`} name="email" type="email" maxLength={160} defaultValue={dealer?.email ?? ""} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`allied-customer-${idSuffix}`}>Cliente con el que se le factura</Label>
        <Select name="customer_id" defaultValue={dealer?.customer_id ?? "none"}>
          <SelectTrigger id={`allied-customer-${idSuffix}`}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Sin cliente vinculado</SelectItem>
            {customers.map((customer) => (
              <SelectItem key={customer.id} value={customer.id}>{customer.full_name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Una unidad reservada solo se le vende a este cliente. Sin el vínculo, la venta queda bloqueada.</p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`allied-notes-${idSuffix}`}>Notas</Label>
        <Textarea id={`allied-notes-${idSuffix}`} name="notes" rows={2} maxLength={1000} defaultValue={dealer?.notes ?? ""} />
      </div>
    </>
  );
}

export function ReservationsClient({ reservations, alliedDealers, customers, vehicles, responsibles, currentUserId, canEdit, today }: Props) {
  const [statusFilter, setStatusFilter] = useState("all");
  const activeDealers = alliedDealers.filter((dealer) => dealer.is_active);
  const visibleReservations = statusFilter === "all" ? reservations : reservations.filter((row) => row.status === statusFilter);

  const reservationColumns: Column<ReservationRow>[] = [
    {
      key: "vehicle_label",
      header: "Unidad",
      cell: (row) => (
        <div className="space-y-0.5 text-sm">
          <Link href={`/inventory/${row.vehicle_id}`} className="font-medium underline-offset-2 hover:underline">{row.vehicle_label}</Link>
          <p className="text-xs text-muted-foreground">VIN {row.vin}</p>
        </div>
      ),
      sortValue: (row) => row.vehicle_label
    },
    { key: "allied_dealer_name", header: "Dealer aliado", cell: (row) => row.allied_dealer_name, sortValue: (row) => row.allied_dealer_name },
    {
      key: "responsible_name",
      header: "Responsable",
      hideOnMobile: true,
      cell: (row) => row.responsible_name ?? <span className="text-muted-foreground">Sin responsable</span>,
      sortValue: (row) => row.responsible_name ?? ""
    },
    { key: "reserved_on", header: "Reservada", hideOnMobile: true, cell: (row) => fmtDate(row.reserved_on), sortValue: (row) => row.reserved_on },
    { key: "expires_on", header: "Vence", cell: (row) => fmtDate(row.expires_on), sortValue: (row) => row.expires_on },
    {
      key: "status",
      header: "Estado",
      cell: (row) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge value={row.status} labels={RESERVATION_STATUS_LABELS} variants={RESERVATION_STATUS_VARIANTS} />
          <DeadlineBadge reservation={row} today={today} />
          {row.order_no && row.sale_order_id ? (
            <Link href={`/sales/${row.sale_order_id}`} className="text-xs text-primary underline-offset-2 hover:underline">Venta {row.order_no}</Link>
          ) : null}
          {row.status_reason && row.status !== "expired" ? (
            <span className="max-w-[220px] text-xs text-muted-foreground [overflow-wrap:anywhere]">{row.status_reason}</span>
          ) : null}
        </div>
      ),
      sortValue: (row) => row.status
    },
    {
      key: "notes",
      header: "Notas",
      hideOnMobile: true,
      cell: (row) => row.notes ? <span className="line-clamp-2 max-w-[220px]" title={row.notes}>{row.notes}</span> : <span className="text-muted-foreground">-</span>
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      mobileFullWidth: true,
      cell: (row) => (
        <div className="flex flex-wrap justify-end gap-1">
          <DepositProofDialog reservation={row} canEdit={canEdit} />
          {canEdit && row.status === "active" ? (
            <>
              <FormDialog
                trigger={<Button variant="outline" size="sm">Extender</Button>}
                title="Cambiar el vencimiento"
                description={`${row.vehicle_label} · ${row.allied_dealer_name}`}
                action={extendReservationAction}
                hiddenInputs={[{ name: "reservation_id", value: row.id }]}
                submitLabel="Guardar vencimiento"
              >
                <div className="grid gap-2">
                  <Label htmlFor={`reservation-extend-${row.id}`}>Nuevo vencimiento *</Label>
                  <Input id={`reservation-extend-${row.id}`} name="expires_on" type="date" required min={today} defaultValue={row.expires_on < today ? today : row.expires_on} />
                  <p className="text-xs text-muted-foreground">La reserva vale hasta ese día inclusive.</p>
                </div>
              </FormDialog>
              <FormDialog
                trigger={<Button variant="outline" size="sm">Cancelar</Button>}
                title="Cancelar la reserva"
                description={`${row.vehicle_label} · ${row.allied_dealer_name}`}
                action={cancelReservationAction}
                hiddenInputs={[{ name: "reservation_id", value: row.id }]}
                submitLabel="Cancelar reserva"
              >
                <div className="grid gap-2">
                  <Label htmlFor={`reservation-cancel-${row.id}`}>Motivo *</Label>
                  <Textarea id={`reservation-cancel-${row.id}`} name="reason" required minLength={3} maxLength={500} rows={3} placeholder="Por qué se cancela la reserva" />
                  <p className="text-xs text-muted-foreground">La unidad queda liberada si sigue sin vender.</p>
                </div>
              </FormDialog>
            </>
          ) : null}
        </div>
      )
    }
  ];

  const createReservation = canEdit ? (
    <FormDialog
      trigger={<Button>Nueva reserva</Button>}
      title="Reservar una unidad"
      description="Mientras la reserva esté activa, la unidad no se reserva ni se vende a otro destinatario."
      action={createReservationAction}
      submitLabel="Registrar reserva"
    >
      <div className="grid gap-2">
        <Label htmlFor="reservation-vehicle">Unidad *</Label>
        <Select name="vehicle_id" required>
          <SelectTrigger id="reservation-vehicle"><SelectValue placeholder="Selecciona la unidad" /></SelectTrigger>
          <SelectContent>
            {vehicles.length ? vehicles.map((vehicle) => (
              <SelectItem key={vehicle.id} value={vehicle.id}>{vehicle.label}</SelectItem>
            )) : <SelectEmpty>No hay unidades disponibles para reservar.</SelectEmpty>}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="reservation-dealer">Dealer aliado *</Label>
        <Select name="allied_dealer_id" required>
          <SelectTrigger id="reservation-dealer"><SelectValue placeholder="Selecciona el dealer" /></SelectTrigger>
          <SelectContent>
            {activeDealers.length ? activeDealers.map((dealer) => (
              <SelectItem key={dealer.id} value={dealer.id}>{dealer.name}</SelectItem>
            )) : <SelectEmpty>Registra primero un dealer aliado.</SelectEmpty>}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="reservation-responsible">Responsable *</Label>
        <Select name="responsible_id" required defaultValue={responsibles.some((person) => person.id === currentUserId) ? currentUserId : undefined}>
          <SelectTrigger id="reservation-responsible"><SelectValue placeholder="Selecciona el responsable" /></SelectTrigger>
          <SelectContent>
            {responsibles.map((person) => (
              <SelectItem key={person.id} value={person.id}>{person.full_name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="reservation-expires">Vence el *</Label>
        <Input id="reservation-expires" name="expires_on" type="date" required min={today} />
        <p className="text-xs text-muted-foreground">La reserva vale hasta ese día inclusive; después la unidad se libera sola.</p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="reservation-notes">Notas</Label>
        <Textarea id="reservation-notes" name="notes" rows={2} maxLength={1000} placeholder="Condiciones acordadas con el dealer aliado" />
      </div>
    </FormDialog>
  ) : null;

  const dealerColumns: Column<AlliedDealerRow>[] = [
    { key: "name", header: "Dealer", cell: (row) => row.name, sortValue: (row) => row.name },
    {
      key: "contact_name",
      header: "Contacto",
      hideOnMobile: true,
      cell: (row) => (
        <div className="space-y-0.5 text-sm">
          <p>{row.contact_name ?? <span className="text-muted-foreground">-</span>}</p>
          {row.phone ? <p className="text-xs text-muted-foreground">{row.phone}</p> : null}
          {row.email ? <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{row.email}</p> : null}
        </div>
      )
    },
    {
      key: "customer_name",
      header: "Cliente vinculado",
      cell: (row) => row.customer_name ?? <Badge variant="warning">Sin cliente</Badge>,
      sortValue: (row) => row.customer_name ?? ""
    },
    {
      key: "is_active",
      header: "Estado",
      cell: (row) => <Badge variant={row.is_active ? "success" : "outline"}>{row.is_active ? "Activo" : "Inactivo"}</Badge>,
      sortValue: (row) => (row.is_active ? 0 : 1)
    }
  ];
  if (canEdit) {
    dealerColumns.push({
      key: "actions",
      header: "",
      className: "text-right",
      mobileFullWidth: true,
      cell: (row) => (
        <FormDialog
          trigger={<Button variant="outline" size="sm">Editar</Button>}
          title="Editar dealer aliado"
          action={updateAlliedDealerAction}
          hiddenInputs={[{ name: "allied_dealer_id", value: row.id }]}
          submitLabel="Guardar cambios"
        >
          <AlliedDealerFields idSuffix={row.id} dealer={row} customers={customers} />
          <div className="grid gap-2">
            <Label htmlFor={`allied-active-${row.id}`}>Estado</Label>
            <Select name="is_active" defaultValue={row.is_active ? "true" : "false"}>
              <SelectTrigger id={`allied-active-${row.id}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="true">Activo</SelectItem>
                <SelectItem value="false">Inactivo (no recibe reservas nuevas)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </FormDialog>
      )
    });
  }

  const createDealer = canEdit ? (
    <FormDialog
      trigger={<Button>Nuevo dealer aliado</Button>}
      title="Nuevo dealer aliado"
      description="Dealer para el que se reservan unidades o que refiere clientes."
      action={createAlliedDealerAction}
      submitLabel="Registrar dealer"
    >
      <AlliedDealerFields idSuffix="new" customers={customers} />
    </FormDialog>
  ) : null;

  return (
    <Tabs defaultValue="reservations">
      <TabsList className="h-auto w-full flex-wrap justify-start gap-1">
        <TabsTrigger value="reservations">Reservas ({reservations.length})</TabsTrigger>
        <TabsTrigger value="dealers">Dealers aliados ({alliedDealers.length})</TabsTrigger>
      </TabsList>

      <TabsContent value="reservations" className="space-y-4">
        <DataTable
          data={visibleReservations}
          columns={reservationColumns}
          searchKeys={["vehicle_label", "vin", "allied_dealer_name", "responsible_name", "order_no"]}
          searchPlaceholder="Buscar por unidad, VIN, dealer o responsable…"
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[170px]" aria-label="Filtrar por estado"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los estados</SelectItem>
                  {RESERVATION_STATUSES.map((status) => (
                    <SelectItem key={status.value} value={status.value}>{status.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {createReservation}
            </div>
          }
          emptyTitle="Sin reservas"
          emptyDescription={statusFilter === "all" ? "Registra la primera reserva con el botón Nueva reserva." : "No hay reservas en ese estado."}
        />
      </TabsContent>

      <TabsContent value="dealers" className="space-y-4">
        <DataTable
          data={alliedDealers}
          columns={dealerColumns}
          searchKeys={["name", "contact_name", "phone", "email", "customer_name"]}
          searchPlaceholder="Buscar dealer aliado…"
          toolbar={createDealer}
          emptyTitle="Sin dealers aliados"
          emptyDescription="Registra el primer dealer aliado para poder reservarle unidades."
        />
      </TabsContent>
    </Tabs>
  );
}
