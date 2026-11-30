"use client";

import { startTransition, useEffect, useRef, useState } from "react";
import {
  Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, Label
} from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { createFinancingInstitutionAction } from "./financing-institution-actions";

/**
 * Diálogo para agregar una financiera al catálogo sin salir de la venta. Se monta FUERA del `<form>` de la venta:
 * un formulario dentro de otro, aunque el diálogo se dibuje en un portal, hace que el envío suba por el árbol de React
 * hasta el formulario de la venta y la envíe.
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
  const { state, submit, pending } = useToastAction(createFinancingInstitutionAction);
  const [name, setName] = useState("");
  const [errorVisible, setErrorVisible] = useState(false);
  const submittedName = useRef("");
  const onCreatedRef = useRef(onCreated);
  const onOpenChangeRef = useRef(onOpenChange);

  useEffect(() => {
    onCreatedRef.current = onCreated;
    onOpenChangeRef.current = onOpenChange;
  });

  useEffect(() => {
    if (state.success) {
      onCreatedRef.current(submittedName.current);
      onOpenChangeRef.current(false);
      setName("");
    }
    setErrorVisible(Boolean(state.error));
  }, [state]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setErrorVisible(false);
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nueva financiera</DialogTitle>
          <DialogDescription>
            Queda en el catálogo para esta venta y las próximas. Para renombrarla o eliminarla hay que pedírselo al propietario o a administración.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            submittedName.current = String(formData.get("name") ?? "").trim();
            startTransition(() => submit(formData));
          }}
          className="space-y-4"
        >
          {state.error && errorVisible ? (
            <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p>
          ) : null}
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
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Agregar financiera"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
