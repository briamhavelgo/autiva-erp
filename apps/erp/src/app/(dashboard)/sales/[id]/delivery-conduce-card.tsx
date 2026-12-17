"use client";

import Link from "next/link";
import { useTransition } from "react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, HelpTooltip } from "@autiva/ui/components";
import { createSaleDeliveryConduceAction } from "@/app/(dashboard)/conduces/actions";
import { useToastAction } from "@/lib/use-toast-action";

export interface DeliveryConduceView {
  id: string;
  conduce_no: string;
  delivered: boolean;
  signed: boolean;
}

/**
 * Conduce de entrega de la venta: se crea desde aquí con la venta, el cliente y el vehículo ya enlazados,
 * se imprime para la firma y se cierra solo cuando el administrador autoriza la entrega.
 */
export function SaleDeliveryConduceCard({ orderId, status, conduce, canEdit }: {
  orderId: string;
  status: string;
  conduce: DeliveryConduceView | null;
  canEdit: boolean;
}) {
  const create = useToastAction(createSaleDeliveryConduceAction);
  const [, startTransition] = useTransition();

  if (status !== "invoiced" && status !== "delivered") return null;
  if (!conduce && status === "delivered") return null;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="flex items-center gap-1.5">
          Conduce de entrega
          <HelpTooltip text="Conduce del vehículo con los datos de la venta, impreso y firmado como constancia de entrega. Se crea desde esta orden y se cierra automáticamente cuando se autoriza la entrega." />
        </CardTitle>
        {conduce ? (
          <div className="flex items-center gap-1.5">
            <div className="flex gap-2">
              <Badge variant={conduce.delivered ? "success" : "warning"}>{conduce.delivered ? "Entregado" : "Pendiente de entrega"}</Badge>
              <Badge variant={conduce.signed ? "success" : "outline"}>{conduce.signed ? "Firmado" : "Sin firma"}</Badge>
            </div>
            <HelpTooltip
              text={
                conduce.delivered
                  ? "El conduce quedó cerrado cuando se autorizó la entrega del vehículo."
                  : "El conduce está creado pero la entrega de la venta aún no se autoriza. El estado de firma indica si ya se adjuntó la copia firmada del conduce."
              }
            />
          </div>
        ) : <Badge variant="outline">Sin crear</Badge>}
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
        {conduce ? (
          <>
            <p>
              Conduce <Link href={`/conduces/${conduce.id}`} className="font-medium text-primary hover:underline">{conduce.conduce_no}</Link>
              {conduce.delivered ? " cerrado con la entrega autorizada." : ". Imprímelo, hazlo firmar y adjunta el papel firmado en el conduce."}
            </p>
            <div className="flex items-center gap-1.5">
              <Button asChild size="sm" variant="outline">
                <a href={`/api/conduces/${conduce.id}/pdf`} target="_blank" rel="noopener noreferrer">Imprimir conduce</a>
              </Button>
              <HelpTooltip text="Abre el PDF del conduce para imprimirlo. Después adjunta la copia firmada en la ficha del conduce." />
            </div>
          </>
        ) : (
          <>
            <p className="text-muted-foreground">Crea el conduce con los datos de esta venta para imprimirlo y firmarlo antes de entregar el vehículo.</p>
            {canEdit ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const formData = new FormData(event.currentTarget);
                  startTransition(() => create.submit(formData));
                }}
              >
                <input type="hidden" name="order_id" value={orderId} />
                <div className="flex items-center gap-1.5">
                  <Button type="submit" size="sm" disabled={create.pending}>{create.pending ? "Creando…" : "Crear conduce de entrega"}</Button>
                  <HelpTooltip text="Crea el conduce con la venta, el cliente y el vehículo ya enlazados. Requiere que la orden esté facturada y pendiente de entregar." />
                </div>
              </form>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
