"use client";

import Link from "next/link";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { deleteDemoAction, setDemoStatusAction, type AdminActionResult } from "./actions";

const initial: AdminActionResult = {};

export function DemoRowActions({ demo }: { demo: { id: string; email: string; company: string | null; full_name: string; status: string } }) {
  const [statusState, statusAction, statusPending] = useActionState(setDemoStatusAction, initial);
  const [deleteState, deleteAction, deletePending] = useActionState(deleteDemoAction, initial);

  useEffect(() => {
    if (statusState.success) toast.success(statusState.success);
    if (statusState.error) toast.error(statusState.error);
  }, [statusState]);
  useEffect(() => {
    if (deleteState.success) toast.success(deleteState.success);
    if (deleteState.error) toast.error(deleteState.error);
  }, [deleteState]);

  const provisionHref = `/admin/dealers?email=${encodeURIComponent(demo.email)}&name=${encodeURIComponent(demo.company || demo.full_name)}`;

  return (
    <div className="flex items-center gap-2">
      <form action={statusAction} className="flex items-center gap-2">
        <input type="hidden" name="demo_id" value={demo.id} />
        <Select name="status" defaultValue={demo.status}>
          <SelectTrigger className="h-8 w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="new">Nueva</SelectItem>
            <SelectItem value="contacted">Contactada</SelectItem>
            <SelectItem value="converted">Convertida</SelectItem>
            <SelectItem value="rejected">Rechazada</SelectItem>
          </SelectContent>
        </Select>
        <Button type="submit" size="sm" variant="ghost" disabled={statusPending}>
          {statusPending ? "…" : "Guardar"}
        </Button>
      </form>
      <Button asChild size="sm" variant="outline">
        <Link href={provisionHref}>Provisionar</Link>
      </Button>
      <form
        action={deleteAction}
        onSubmit={(e) => {
          if (!window.confirm("¿Eliminar esta solicitud?")) e.preventDefault();
        }}
      >
        <input type="hidden" name="demo_id" value={demo.id} />
        <Button type="submit" size="sm" variant="destructive" disabled={deletePending}>
          Eliminar
        </Button>
      </form>
    </div>
  );
}
