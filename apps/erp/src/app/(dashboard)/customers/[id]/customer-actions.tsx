"use client";

import Link from "next/link";
import { Button } from "@autiva/ui/components";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useToastAction } from "@/lib/use-toast-action";
import { deleteCustomerAction } from "../actions";

export function CustomerActions({ customerId }: { customerId: string }) {
  const remove = useToastAction(deleteCustomerAction);
  return (
    <div className="flex gap-2">
      <Button asChild variant="outline" size="sm"><Link href={`/customers/${customerId}/edit`}>Editar cliente</Link></Button>
      <ConfirmDialog
        title="Eliminar cliente"
        description="Solo se puede eliminar un cliente sin ventas, reclamaciones ni documentos adjuntos. Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        destructive
        action={remove.submit}
        hiddenInputs={[{ name: "customer_id", value: customerId }]}
        trigger={<Button type="button" variant="destructive" size="sm">Eliminar</Button>}
      />
    </div>
  );
}
