"use client";

import { Input, Label } from "@autiva/ui/components";
import { QuickCreateDialog } from "@/components/quick-create-dialog";
import { createJournalReasonAction } from "@/app/(dashboard)/accounting/actions";
import type { ActionResult } from "@/lib/use-toast-action";

/** Alta rápida de un motivo de asiento desde el formulario del asiento (`docs/alta-rapida.md`). */
export function NewJournalReasonDialog({
  open,
  onOpenChange,
  onCreated
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Recibe el nombre del motivo, que es lo que guarda el asiento. */
  onCreated: (reason: string) => void;
}) {
  return (
    <QuickCreateDialog<string, ActionResult & { reason?: string }>
      open={open}
      onOpenChange={onOpenChange}
      title="Nuevo motivo"
      description="Queda en el catálogo de motivos para este asiento y los próximos."
      submitLabel="Agregar motivo"
      action={createJournalReasonAction}
      getCreated={(result) => (result.success ? result.reason : undefined)}
      onCreated={onCreated}
    >
      <div className="grid gap-2">
        <Label htmlFor="new-journal-reason-name">Motivo *</Label>
        <Input id="new-journal-reason-name" name="name" required maxLength={80} autoComplete="off" />
      </div>
    </QuickCreateDialog>
  );
}
