"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Textarea } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { isoToDealerLocal } from "@/lib/sale-delivery";
import { authorizeSaleDeliveryAction, saveSaleDeliveryAction } from "../actions";

export interface DeliveryView {
  delivered_at: string;
  odometer_km: number;
  received_by: string;
  vehicle_condition: string;
  accessories: string | null;
  keys_count: number;
  documents_delivered: string;
  pending_commitments: string | null;
  authorized_at: string | null;
  authorized_by_name: string | null;
}

export interface PendingAgreementView {
  id: string;
  type_label: string;
  description: string;
  committed_date: string;
}

type Values = {
  delivered_at: string;
  odometer_km: string;
  received_by: string;
  vehicle_condition: string;
  accessories: string;
  keys_count: string;
  documents_delivered: string;
  pending_commitments: string;
};

const WRAP = "[overflow-wrap:anywhere]";

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Santo_Domingo" }).format(new Date(iso));
}

function initialValues(delivery: DeliveryView | null, nowIso: string): Values {
  return {
    delivered_at: isoToDealerLocal(delivery?.delivered_at ?? nowIso),
    odometer_km: delivery ? String(delivery.odometer_km) : "",
    received_by: delivery?.received_by ?? "",
    vehicle_condition: delivery?.vehicle_condition ?? "",
    accessories: delivery?.accessories ?? "",
    keys_count: delivery ? String(delivery.keys_count) : "",
    documents_delivered: delivery?.documents_delivered ?? "",
    pending_commitments: delivery?.pending_commitments ?? ""
  };
}

function DeliverySummary({ delivery }: { delivery: DeliveryView }) {
  const rows: [string, string][] = [
    ["Fecha y hora", formatDateTime(delivery.delivered_at)],
    ["Kilometraje", `${delivery.odometer_km.toLocaleString("es-DO")} km`],
    ["Quién recibe", delivery.received_by],
    ["Estado del vehículo", delivery.vehicle_condition],
    ["Accesorios", delivery.accessories ?? "—"],
    ["Llaves entregadas", String(delivery.keys_count)],
    ["Documentos entregados", delivery.documents_delivered],
    ["Compromisos pendientes", delivery.pending_commitments ?? "—"]
  ];
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className={`whitespace-pre-line ${WRAP}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SaleDeliveryPanel({
  orderId,
  status,
  delivery,
  canEdit,
  canAuthorize,
  pendingAgreements,
  nowIso
}: {
  orderId: string;
  status: string;
  delivery: DeliveryView | null;
  canEdit: boolean;
  canAuthorize: boolean;
  pendingAgreements: PendingAgreementView[];
  /** Instante de la carga de la página, para proponer la fecha y hora de entrega. */
  nowIso: string;
}) {
  const save = useToastAction(saveSaleDeliveryAction);
  const authorize = useToastAction(authorizeSaleDeliveryAction);
  const [, startTransition] = useTransition();
  const [values, setValues] = useState<Values>(() => initialValues(delivery, nowIso));
  const setValue = (name: keyof Values, value: string) => setValues((current) => ({ ...current, [name]: value }));

  if (status !== "invoiced" && status !== "delivered") return null;
  const authorized = Boolean(delivery?.authorized_at);

  // Se envía con onSubmit y no con <form action>: React 19 reinicia los formularios con action y se perdía lo escrito
  // cuando el servidor rechazaba el envío. El botón que envía viaja en el FormData.
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const formData = new FormData(event.currentTarget, submitter instanceof HTMLElement ? submitter : null);
    startTransition(() => save.submit(formData));
  };

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle>Entrega del vehículo</CardTitle>
        {authorized ? <Badge variant="success">Autorizada</Badge> : delivery ? <Badge variant="warning">Pendiente de autorización</Badge> : <Badge variant="outline">Sin registrar</Badge>}
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {authorized && delivery ? (
          <>
            <DeliverySummary delivery={delivery} />
            <p className="text-muted-foreground">
              Autorizada por {delivery.authorized_by_name ?? "el administrador"} el {formatDateTime(delivery.authorized_at as string)}.
            </p>
          </>
        ) : null}

        {!authorized && !canEdit ? (
          <p className="text-muted-foreground">
            {status === "delivered" && !delivery
              ? "Esta venta se registró como entregada antes del registro de entregas. No se puede completar retroactivamente."
              : delivery ? "Los datos de la entrega están guardados; falta la autorización del administrador." : "La entrega aún no se ha registrado."}
          </p>
        ) : null}

        {status === "delivered" && !delivery && canEdit ? (
          <p className="text-muted-foreground">
            Esta venta se registró como entregada antes del registro de entregas. No se puede completar retroactivamente.
          </p>
        ) : null}

        {!authorized && canEdit && !(status === "delivered" && !delivery) ? (
          <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="order_id" value={orderId} />
            <div className="grid gap-2">
              <Label htmlFor="delivered_at">Fecha y hora de entrega</Label>
              <Input id="delivered_at" name="delivered_at" type="datetime-local" required value={values.delivered_at} onChange={(event) => setValue("delivered_at", event.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="odometer_km">Kilometraje al entregar</Label>
              <Input id="odometer_km" name="odometer_km" inputMode="numeric" required placeholder="Ej. 45210" value={values.odometer_km} onChange={(event) => setValue("odometer_km", event.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="received_by">Quién recibe</Label>
              <Input id="received_by" name="received_by" maxLength={200} required value={values.received_by} onChange={(event) => setValue("received_by", event.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="keys_count">Llaves entregadas</Label>
              <Input id="keys_count" name="keys_count" inputMode="numeric" required placeholder="Ej. 2" value={values.keys_count} onChange={(event) => setValue("keys_count", event.target.value)} />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="vehicle_condition">Estado del vehículo (rayones, golpes, observaciones)</Label>
              <Textarea id="vehicle_condition" name="vehicle_condition" maxLength={2000} required value={values.vehicle_condition} onChange={(event) => setValue("vehicle_condition", event.target.value)} />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="accessories">Accesorios entregados (opcional)</Label>
              <Textarea id="accessories" name="accessories" maxLength={2000} value={values.accessories} onChange={(event) => setValue("accessories", event.target.value)} />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="documents_delivered">Documentos entregados</Label>
              <Textarea id="documents_delivered" name="documents_delivered" maxLength={2000} required value={values.documents_delivered} onChange={(event) => setValue("documents_delivered", event.target.value)} />
            </div>
            {pendingAgreements.length ? (
              <div className="grid gap-1 sm:col-span-2">
                <p className="font-medium">Acuerdos pendientes con el cliente</p>
                <ul className="divide-y rounded-md border">
                  {pendingAgreements.map((agreement) => (
                    <li key={agreement.id} className="p-2">
                      <span className="font-medium">{agreement.type_label}</span>
                      <span className="text-muted-foreground"> · {agreement.committed_date}</span>
                      <span className={`block text-muted-foreground ${WRAP}`}>{agreement.description}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="pending_commitments">Otros compromisos que quedan pendientes (opcional)</Label>
              <Textarea id="pending_commitments" name="pending_commitments" maxLength={2000} value={values.pending_commitments} onChange={(event) => setValue("pending_commitments", event.target.value)} />
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
              <Button type="submit" name="intent" value="save" variant="outline" disabled={save.pending}>
                {save.pending ? "Guardando…" : "Guardar datos de entrega"}
              </Button>
              {canAuthorize ? (
                <Button type="submit" name="intent" value="authorize" disabled={save.pending}>Guardar y autorizar entrega</Button>
              ) : (
                <p className="text-muted-foreground">La entrega la autoriza el administrador.</p>
              )}
            </div>
          </form>
        ) : null}

        {!authorized && delivery && canAuthorize ? (
          <form action={authorize.submit} className="flex flex-wrap items-center gap-2 border-t pt-3">
            <input type="hidden" name="order_id" value={orderId} />
            <Button type="submit" disabled={authorize.pending}>{authorize.pending ? "Autorizando…" : "Autorizar la entrega guardada"}</Button>
            <span className="text-muted-foreground">Guardada con los datos de arriba; si los cambiaste, usa «Guardar y autorizar entrega».</span>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}
