"use client";

import Link from "next/link";
import { useTransition } from "react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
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
        <CardTitle>Conduce de entrega</CardTitle>
        {conduce ? (
          <div className="flex gap-2">
            <Badge variant={conduce.delivered ? "success" : "warning"}>{conduce.delivered ? "Entregado" : "Pendiente de entrega"}</Badge>
            <Badge variant={conduce.signed ? "success" : "outline"}>{conduce.signed ? "Firmado" : "Sin firma"}</Badge>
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
            <Button asChild size="sm" variant="outline">
              <a href={`/api/conduces/${conduce.id}/pdf`} target="_blank" rel="noopener noreferrer">Imprimir conduce</a>
            </Button>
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
                <Button type="submit" size="sm" disabled={create.pending}>{create.pending ? "Creando…" : "Crear conduce de entrega"}</Button>
              </form>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
