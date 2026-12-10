"use client";

import { Input, Label } from "@autiva/ui/components";
import { QuickCreateDialog } from "@/components/quick-create-dialog";
import { createFinancingInstitutionAction } from "./financing-institution-actions";

/**
 * Diálogo para agregar una financiera al catálogo sin salir de la venta (alta rápida, `docs/alta-rapida.md`). Se monta
 * fuera del `<form>` de la venta, al final del formulario.
 */
export function NewFinancingInstitutionDialog({
  open,
  onOpenChange,
  onCreated
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Recibe el nombre escrito, para dejar la financiera recién creada seleccionada cuando el catálogo se actualice. */
  onCreated: (name: string) => void;
}) {
  return (
    <QuickCreateDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Nueva financiera"
      description="Queda en el catálogo para esta venta y las próximas. Para renombrarla o eliminarla hay que pedírselo al propietario o a administración."
      submitLabel="Agregar financiera"
      action={createFinancingInstitutionAction}
      // La acción no devuelve la fila: el dato nuevo es el nombre que se envió.
      getCreated={(result, submitted) => (result.success ? String(submitted.get("name") ?? "").trim() : undefined)}
      onCreated={onCreated}
    >
      <div className="grid gap-2">
        <Label htmlFor="new-financing-institution-name">Nombre *</Label>
        <Input
          id="new-financing-institution-name"
          name="name"
          required
          minLength={2}
          maxLength={80}
          autoComplete="off"
          placeholder="Ej. Banco Popular"
        />
      </div>
    </QuickCreateDialog>
  );
}
