"use client";

import { startTransition, useActionState, useState } from "react";
import { toast } from "sonner";
import { Button, Input, Label } from "@autiva/ui/components";
import { QuickCreateDialog } from "@/components/quick-create-dialog";
import type { FinancingInstitutionResult, QuickFinancingInstitution } from "@/lib/financing-institutions";
import { createFinancingInstitutionAction, reactivateFinancingInstitutionAction } from "./financing-institution-actions";

/**
 * «Reactivar»: salida que ofrece el diálogo cuando el nombre escrito es el de una financiera desactivada. No es otro
 * `<form>` (iría anidado en el del diálogo): el botón lanza la acción de servidor con el id de la financiera.
 */
function ReactivateInstitutionButton({
  institution,
  onReactivated
}: {
  institution: QuickFinancingInstitution;
  onReactivated: (institution: QuickFinancingInstitution) => void;
}) {
  // El resultado se atiende en cuanto responde la acción y no desde un efecto: al reactivar, el diálogo se cierra y este
  // botón se desmonta.
  const [, submit, pending] = useActionState(async (prev: FinancingInstitutionResult, formData: FormData) => {
    const result = await reactivateFinancingInstitutionAction(prev, formData);
    if (result?.error) toast.error(result.error);
    if (result?.success) toast.success(result.success);
    if (result?.success && result.institution) onReactivated(result.institution);
    return result;
  }, {});

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() => {
        const formData = new FormData();
        formData.set("id", institution.id);
        startTransition(() => submit(formData));
      }}
    >
      {pending ? "Reactivando…" : `Reactivar «${institution.name}»`}
    </Button>
  );
}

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
  /** Recibe la financiera recién creada, o la que se reactivó, para dejarla seleccionada en la venta. */
  onCreated: (institution: QuickFinancingInstitution) => void;
}) {
  // Tras reactivar se vuelve a montar el diálogo: así no conserva el nombre escrito ni el aviso del intento anterior.
  const [resetKey, setResetKey] = useState(0);

  return (
    <QuickCreateDialog<QuickFinancingInstitution, FinancingInstitutionResult>
      key={resetKey}
      open={open}
      onOpenChange={onOpenChange}
      title="Nueva financiera"
      description="Queda en el catálogo para esta venta y las próximas. Para renombrarla o eliminarla hay que pedírselo al propietario o a administración."
      submitLabel="Agregar financiera"
      action={createFinancingInstitutionAction}
      getCreated={(result) => (result.success ? result.institution : undefined)}
      onCreated={onCreated}
      // Si el nombre es el de una financiera desactivada, el aviso es el propio mensaje del diálogo con la opción de
      // reactivarla.
      silentError={(result) => Boolean(result.inactive)}
      errorExtra={(result, close) => result.inactive ? (
        <ReactivateInstitutionButton
          institution={result.inactive}
          onReactivated={(institution) => {
            onCreated(institution);
            close();
            setResetKey((key) => key + 1);
          }}
        />
      ) : null}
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
      <div className="grid gap-2">
        <Label htmlFor="new-financing-institution-rnc">RNC</Label>
        <Input
          id="new-financing-institution-rnc"
          name="rnc"
          inputMode="numeric"
          maxLength={30}
          autoComplete="off"
          placeholder="Sin guiones"
          aria-describedby="new-financing-institution-rnc-help"
        />
        <p id="new-financing-institution-rnc-help" className="text-xs text-muted-foreground">
          Opcional. Sale en los documentos de la venta como RNC de la financiera.
        </p>
      </div>
    </QuickCreateDialog>
  );
}
