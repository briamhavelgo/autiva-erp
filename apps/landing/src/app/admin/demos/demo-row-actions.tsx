"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger, Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { deleteDemoAction, setDemoStatusAction, type AdminActionResult } from "./actions";

const initial: AdminActionResult = {};

export function DemoRowActions({ demo }: { demo: { id: string; email: string; company: string | null; full_name: string; status: string } }) {
  const [statusState, statusAction, statusPending] = useActionState(setDemoStatusAction, initial);
  const [deleteState, deleteAction, deletePending] = useActionState(deleteDemoAction, initial);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const deleteFormId = `delete-demo-${demo.id}`;

  useEffect(() => {
    if (statusState.success) toast.success(statusState.success);
    if (statusState.error) toast.error(statusState.error);
  }, [statusState]);
  useEffect(() => {
    if (deleteState.success) toast.success(deleteState.success);
    if (deleteState.error) toast.error(deleteState.error);
    if (deleteState.success) setDeleteOpen(false);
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
      <form id={deleteFormId} action={deleteAction}>
        <input type="hidden" name="demo_id" value={demo.id} />
        <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <AlertDialogTrigger asChild>
            <Button type="button" size="sm" variant="destructive" disabled={deletePending}>Eliminar</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>¿Eliminar solicitud de demo?</AlertDialogTitle>
              <AlertDialogDescription>Se eliminará la solicitud de {demo.email}. Esta acción no se puede deshacer.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction asChild>
                <Button type="submit" form={deleteFormId} size="sm" variant="destructive" disabled={deletePending}>Eliminar solicitud</Button>
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </form>
    </div>
  );
}
