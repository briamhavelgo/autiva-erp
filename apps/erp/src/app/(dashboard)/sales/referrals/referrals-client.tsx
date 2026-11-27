"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Button, Input, Label, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue, Textarea
} from "@autiva/ui/components";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate } from "@/lib/format";
import {
  REFERRAL_STATUSES, REFERRAL_STATUS_LABELS, REFERRAL_STATUS_VARIANTS, REFERRED_KINDS, REFERRED_KIND_LABELS,
  REFERRER_KINDS, REFERRER_KIND_LABELS, type ReferralManualStatus, type ReferredKind, type ReferrerKind
} from "@/lib/referrals";
import { createReferralAction, linkReferralOperationAction, updateReferralAction } from "./actions";

export interface ReferralRow {
  id: string;
  referral_date: string;
  referrer_kind: string;
  referrer_customer_id: string | null;
  referrer_allied_dealer_id: string | null;
  referrer_name: string;
  referrer_phone: string | null;
  referred_kind: string;
  referred_name: string;
  referred_phone: string | null;
  referred_customer_id: string | null;
  referred_allied_dealer_id: string | null;
  responsible_id: string | null;
  responsible_name: string | null;
  status: string;
  status_reason: string | null;
  notes: string | null;
  reservation_id: string | null;
  reservation_label: string | null;
  sale_order_id: string | null;
  order_label: string | null;
}

interface Option {
  id: string;
  label: string;
}

interface Props {
  referrals: ReferralRow[];
  customers: Option[];
  alliedDealers: Option[];
  responsibles: Option[];
  /** Reservas y ventas que se pueden relacionar; `referralId` indica la que ya pertenece a un referido. */
  reservations: (Option & { referralId: string | null })[];
  orders: (Option & { referralId: string | null })[];
  currentUserId: string;
  canEdit: boolean;
  today: string;
}

function ReferralFields({
  idSuffix, referral, customers, alliedDealers, responsibles, currentUserId, today
}: {
  idSuffix: string;
  referral?: ReferralRow;
  customers: Option[];
  alliedDealers: Option[];
  responsibles: Option[];
  currentUserId: string;
  today: string;
}) {
  const linked = Boolean(referral?.reservation_id || referral?.sale_order_id);
  const [referrerKind, setReferrerKind] = useState<ReferrerKind>((referral?.referrer_kind as ReferrerKind | undefined) ?? "customer");
  const [referredKind, setReferredKind] = useState<ReferredKind>((referral?.referred_kind as ReferredKind | undefined) ?? "person");
  const [referredName, setReferredName] = useState(referral?.referred_name ?? "");
  const initialStatus: ReferralManualStatus =
    referral?.status === "new" || referral?.status === "discarded" ? referral.status : referral ? "contacted" : "new";
  const [status, setStatus] = useState<ReferralManualStatus>(initialStatus);
  const defaultResponsible = referral?.responsible_id && responsibles.some((person) => person.id === referral.responsible_id)
    ? referral.responsible_id
    : responsibles.some((person) => person.id === currentUserId) ? currentUserId : undefined;

  // Al elegir un cliente o dealer ya registrado como referido, propone su nombre si el campo está vacío.
  const suggestName = (options: Option[], id: string) => {
    if (id === "none" || referredName.trim()) return;
    const match = options.find((option) => option.id === id);
    if (match) setReferredName(match.label);
  };

  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor={`referral-date-${idSuffix}`}>Fecha *</Label>
        <Input id={`referral-date-${idSuffix}`} name="referral_date" type="date" required max={today} defaultValue={referral?.referral_date ?? today} />
      </div>

      <fieldset className="grid gap-3 rounded-md border p-3">
        <legend className="px-1 text-sm font-medium">Quién refiere</legend>
        <div className="grid gap-2">
          <Label htmlFor={`referrer-kind-${idSuffix}`}>Tipo *</Label>
          <Select name="referrer_kind" value={referrerKind} onValueChange={(value) => setReferrerKind(value as ReferrerKind)}>
            <SelectTrigger id={`referrer-kind-${idSuffix}`}><SelectValue /></SelectTrigger>
            <SelectContent>
              {REFERRER_KINDS.map((kind) => <SelectItem key={kind.value} value={kind.value}>{kind.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {referrerKind === "customer" ? (
          <div className="grid gap-2">
            <Label htmlFor={`referrer-customer-${idSuffix}`}>Cliente *</Label>
            <Select name="referrer_customer_id" required defaultValue={referral?.referrer_customer_id ?? undefined}>
              <SelectTrigger id={`referrer-customer-${idSuffix}`}><SelectValue placeholder="Selecciona el cliente" /></SelectTrigger>
              <SelectContent>
                {customers.length ? customers.map((customer) => (
                  <SelectItem key={customer.id} value={customer.id}>{customer.label}</SelectItem>
                )) : <SelectEmpty>No hay clientes registrados.</SelectEmpty>}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        {referrerKind === "allied_dealer" ? (
          <div className="grid gap-2">
            <Label htmlFor={`referrer-dealer-${idSuffix}`}>Dealer aliado *</Label>
            <Select name="referrer_allied_dealer_id" required defaultValue={referral?.referrer_allied_dealer_id ?? undefined}>
              <SelectTrigger id={`referrer-dealer-${idSuffix}`}><SelectValue placeholder="Selecciona el dealer" /></SelectTrigger>
              <SelectContent>
                {alliedDealers.length ? alliedDealers.map((dealer) => (
                  <SelectItem key={dealer.id} value={dealer.id}>{dealer.label}</SelectItem>
                )) : <SelectEmpty>Registra primero un dealer aliado en Reservas.</SelectEmpty>}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        {referrerKind === "other" ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`referrer-name-${idSuffix}`}>Nombre *</Label>
              <Input id={`referrer-name-${idSuffix}`} name="referrer_name" required minLength={2} maxLength={160} defaultValue={referral?.referrer_kind === "other" ? referral.referrer_name : ""} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`referrer-phone-${idSuffix}`}>Teléfono</Label>
              <Input id={`referrer-phone-${idSuffix}`} name="referrer_phone" maxLength={40} defaultValue={referral?.referrer_phone ?? ""} />
            </div>
          </div>
        ) : null}
      </fieldset>

      <fieldset className="grid gap-3 rounded-md border p-3">
        <legend className="px-1 text-sm font-medium">A quién refiere</legend>
        <div className="grid gap-2">
          <Label htmlFor={`referred-kind-${idSuffix}`}>Tipo *</Label>
          <Select name="referred_kind" value={referredKind} onValueChange={(value) => setReferredKind(value as ReferredKind)}>
            <SelectTrigger id={`referred-kind-${idSuffix}`}><SelectValue /></SelectTrigger>
            <SelectContent>
              {REFERRED_KINDS.map((kind) => <SelectItem key={kind.value} value={kind.value}>{kind.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor={`referred-name-${idSuffix}`}>Nombre *</Label>
            <Input id={`referred-name-${idSuffix}`} name="referred_name" required minLength={2} maxLength={160} value={referredName} onChange={(event) => setReferredName(event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`referred-phone-${idSuffix}`}>Teléfono</Label>
            <Input id={`referred-phone-${idSuffix}`} name="referred_phone" maxLength={40} defaultValue={referral?.referred_phone ?? ""} />
          </div>
        </div>
        {referredKind === "dealer" ? (
          <div className="grid gap-2">
            <Label htmlFor={`referred-dealer-${idSuffix}`}>Dealer aliado registrado</Label>
            <Select name="referred_allied_dealer_id" defaultValue={referral?.referred_allied_dealer_id ?? "none"} onValueChange={(value) => suggestName(alliedDealers, value)}>
              <SelectTrigger id={`referred-dealer-${idSuffix}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Todavía no está registrado</SelectItem>
                {alliedDealers.map((dealer) => <SelectItem key={dealer.id} value={dealer.id}>{dealer.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <div className="grid gap-2">
          <Label htmlFor={`referred-customer-${idSuffix}`}>Cliente registrado</Label>
          <Select name="referred_customer_id" defaultValue={referral?.referred_customer_id ?? "none"} onValueChange={(value) => suggestName(customers, value)}>
            <SelectTrigger id={`referred-customer-${idSuffix}`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Todavía no es cliente</SelectItem>
              {customers.map((customer) => <SelectItem key={customer.id} value={customer.id}>{customer.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Vincúlalo cuando el referido ya exista como cliente.</p>
        </div>
      </fieldset>

      <div className="grid gap-2">
        <Label htmlFor={`referral-responsible-${idSuffix}`}>Responsable del seguimiento *</Label>
        <Select name="responsible_id" required defaultValue={defaultResponsible}>
          <SelectTrigger id={`referral-responsible-${idSuffix}`}><SelectValue placeholder="Selecciona el responsable" /></SelectTrigger>
          <SelectContent>
            {responsibles.map((person) => <SelectItem key={person.id} value={person.id}>{person.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {linked ? (
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          Estado: {REFERRAL_STATUS_LABELS[referral?.status ?? ""] ?? referral?.status}. Lo fija la reserva o la venta relacionada.
        </p>
      ) : (
        <>
          <div className="grid gap-2">
            <Label htmlFor={`referral-status-${idSuffix}`}>Estado *</Label>
            <Select name="status" value={status} onValueChange={(value) => setStatus(value as ReferralManualStatus)}>
              <SelectTrigger id={`referral-status-${idSuffix}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="new">Nuevo</SelectItem>
                <SelectItem value="contacted">En seguimiento</SelectItem>
                <SelectItem value="discarded">Descartado</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Con reserva y Con venta se asignan al relacionar la operación.</p>
          </div>
          {status === "discarded" ? (
            <div className="grid gap-2">
              <Label htmlFor={`referral-reason-${idSuffix}`}>Motivo del descarte *</Label>
              <Textarea id={`referral-reason-${idSuffix}`} name="status_reason" required minLength={3} maxLength={500} rows={2} defaultValue={referral?.status_reason ?? ""} />
            </div>
          ) : null}
        </>
      )}

      <div className="grid gap-2">
        <Label htmlFor={`referral-notes-${idSuffix}`}>Notas</Label>
        <Textarea id={`referral-notes-${idSuffix}`} name="notes" rows={2} maxLength={1000} defaultValue={referral?.notes ?? ""} placeholder="Qué busca el referido, acuerdos con quien refiere…" />
      </div>
    </>
  );
}

export function ReferralsClient({ referrals, customers, alliedDealers, responsibles, reservations, orders, currentUserId, canEdit, today }: Props) {
  const [statusFilter, setStatusFilter] = useState("all");
  const visible = statusFilter === "all" ? referrals : referrals.filter((row) => row.status === statusFilter);

  const columns: Column<ReferralRow>[] = [
    { key: "referral_date", header: "Fecha", cell: (row) => fmtDate(row.referral_date), sortValue: (row) => row.referral_date },
    {
      key: "referrer_name",
      header: "Quién refiere",
      cell: (row) => (
        <div className="space-y-0.5 text-sm">
          <p className="font-medium">{row.referrer_name}</p>
          <p className="text-xs text-muted-foreground">
            {REFERRER_KIND_LABELS[row.referrer_kind] ?? row.referrer_kind}{row.referrer_phone ? ` · ${row.referrer_phone}` : ""}
          </p>
        </div>
      ),
      sortValue: (row) => row.referrer_name
    },
    {
      key: "referred_name",
      header: "Referido",
      cell: (row) => (
        <div className="space-y-0.5 text-sm">
          <p className="font-medium">{row.referred_name}</p>
          <p className="text-xs text-muted-foreground">
            {REFERRED_KIND_LABELS[row.referred_kind] ?? row.referred_kind}{row.referred_phone ? ` · ${row.referred_phone}` : ""}
          </p>
        </div>
      ),
      sortValue: (row) => row.referred_name
    },
    {
      key: "responsible_name",
      header: "Responsable",
      hideOnMobile: true,
      cell: (row) => row.responsible_name ?? <span className="text-muted-foreground">Sin responsable</span>,
      sortValue: (row) => row.responsible_name ?? ""
    },
    {
      key: "status",
      header: "Estado",
      cell: (row) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge value={row.status} labels={REFERRAL_STATUS_LABELS} variants={REFERRAL_STATUS_VARIANTS} />
          {row.status === "discarded" && row.status_reason ? (
            <span className="max-w-[220px] text-xs text-muted-foreground [overflow-wrap:anywhere]">{row.status_reason}</span>
          ) : null}
        </div>
      ),
      sortValue: (row) => row.status
    },
    {
      key: "operation",
      header: "Operación",
      cell: (row) => (
        <div className="flex flex-col items-start gap-0.5 text-xs">
          {row.sale_order_id && row.order_label ? (
            <Link href={`/sales/${row.sale_order_id}`} className="text-primary underline-offset-2 hover:underline">Venta {row.order_label}</Link>
          ) : null}
          {row.reservation_id && row.reservation_label ? (
            <Link href="/sales/reservations" className="text-primary underline-offset-2 hover:underline">Reserva {row.reservation_label}</Link>
          ) : null}
          {!row.sale_order_id && !row.reservation_id ? <span className="text-muted-foreground">Sin operación</span> : null}
        </div>
      )
    },
    {
      key: "notes",
      header: "Notas",
      hideOnMobile: true,
      cell: (row) => row.notes ? <span className="line-clamp-2 max-w-[200px]" title={row.notes}>{row.notes}</span> : <span className="text-muted-foreground">-</span>
    }
  ];

  if (canEdit) {
    columns.push({
      key: "actions",
      header: "",
      className: "text-right",
      mobileFullWidth: true,
      cell: (row) => {
        const reservationOptions = reservations.filter((option) => !option.referralId || option.referralId === row.id);
        const orderOptions = orders.filter((option) => !option.referralId || option.referralId === row.id);
        return (
          <div className="flex flex-wrap justify-end gap-1">
            <FormDialog
              trigger={<Button variant="outline" size="sm">Relacionar</Button>}
              title="Relacionar con una reserva o venta"
              description={`${row.referred_name} · referido por ${row.referrer_name}`}
              action={linkReferralOperationAction}
              hiddenInputs={[{ name: "referral_id", value: row.id }]}
              submitLabel="Guardar relación"
            >
              <div className="grid gap-2">
                <Label htmlFor={`referral-reservation-${row.id}`}>Reserva</Label>
                <Select name="reservation_id" defaultValue={row.reservation_id ?? "none"}>
                  <SelectTrigger id={`referral-reservation-${row.id}`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sin reserva</SelectItem>
                    {reservationOptions.map((option) => <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`referral-order-${row.id}`}>Venta</Label>
                <Select name="sale_order_id" defaultValue={row.sale_order_id ?? "none"}>
                  <SelectTrigger id={`referral-order-${row.id}`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sin venta</SelectItem>
                    {orderOptions.map((option) => <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-xs text-muted-foreground">
                Cada reserva o venta cuenta para un solo referido. Al relacionarla, el estado pasa a Con reserva o Con venta; si la reserva termina en venta, la venta se relaciona sola.
              </p>
            </FormDialog>
            <FormDialog
              trigger={<Button variant="outline" size="sm">Editar</Button>}
              title="Editar referido"
              action={updateReferralAction}
              hiddenInputs={[{ name: "referral_id", value: row.id }]}
              submitLabel="Guardar cambios"
            >
              <ReferralFields
                idSuffix={row.id} referral={row} customers={customers} alliedDealers={alliedDealers}
                responsibles={responsibles} currentUserId={currentUserId} today={today}
              />
            </FormDialog>
          </div>
        );
      }
    });
  }

  const createReferral = canEdit ? (
    <FormDialog
      trigger={<Button>Nuevo referido</Button>}
      title="Registrar un referido"
      description="Quién refiere, a quién y quién le da seguimiento."
      action={createReferralAction}
      submitLabel="Registrar referido"
    >
      <ReferralFields
        idSuffix="new" customers={customers} alliedDealers={alliedDealers}
        responsibles={responsibles} currentUserId={currentUserId} today={today}
      />
    </FormDialog>
  ) : null;

  return (
    <DataTable
      data={visible}
      columns={columns}
      searchKeys={["referrer_name", "referred_name", "responsible_name", "order_label", "reservation_label", "referred_phone"]}
      searchPlaceholder="Buscar por quien refiere, referido o responsable…"
      toolbar={
        <div className="flex flex-wrap items-center gap-2">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[170px]" aria-label="Filtrar por estado"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos los estados</SelectItem>
              {REFERRAL_STATUSES.map((status) => <SelectItem key={status.value} value={status.value}>{status.label}</SelectItem>)}
            </SelectContent>
          </Select>
          {createReferral}
        </div>
      }
      emptyTitle="Sin referidos"
      emptyDescription={statusFilter === "all" ? "Registra el primer referido con el botón Nuevo referido." : "No hay referidos en ese estado."}
    />
  );
}
