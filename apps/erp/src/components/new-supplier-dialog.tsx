"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, Label,
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@autiva/ui/components";
import { createSupplierQuickAction } from "@/app/(dashboard)/finance/supplier-actions";
import type { QuickSupplier, QuickSupplierResult } from "@/lib/supplier-quick-create";

/**
 * Diálogo «Nuevo proveedor» para crearlo sin salir del formulario que lo necesita. Se monta FUERA del `<form>` que lo
 * abre: un formulario dentro de otro, aunque el diálogo se dibuje en un portal, hace que el envío suba por el árbol de
 * React hasta el formulario de la cuenta por pagar o de la factura y lo envíe.
 */
export function NewSupplierDialog({
  open,
  onOpenChange,
  onSelected
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Recibe el proveedor recién creado, o el existente si se eligió usarlo, para dejarlo seleccionado. */
  onSelected: (supplier: QuickSupplier) => void;
}) {
  const [state, submit, pending] = useActionState(createSupplierQuickAction, {} as QuickSupplierResult);
  const [errorVisible, setErrorVisible] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const onSelectedRef = useRef(onSelected);
  const onOpenChangeRef = useRef(onOpenChange);

  useEffect(() => {
    onSelectedRef.current = onSelected;
    onOpenChangeRef.current = onOpenChange;
  });

  useEffect(() => {
    if (state.success && state.supplier) {
      toast.success(state.success);
      onSelectedRef.current(state.supplier);
      onOpenChangeRef.current(false);
      setFormKey((key) => key + 1);
    }
    if (state.error && !state.existing) toast.error(state.error);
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
          <DialogTitle>Nuevo proveedor</DialogTitle>
          <DialogDescription>
            Queda registrado para esta y las próximas facturas. Para un proveedor del exterior, créalo desde Compras.
          </DialogDescription>
        </DialogHeader>
        <form
          key={formKey}
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            startTransition(() => submit(formData));
          }}
          className="space-y-4"
        >
          {state.error && errorVisible ? (
            <div role="alert" className="space-y-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <p>{state.error}</p>
              {state.existing ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (!state.existing) return;
                    onSelected(state.existing);
                    onOpenChange(false);
                  }}
                >
                  Usar «{state.existing.name}»
                </Button>
              ) : null}
            </div>
          ) : null}
          <div className="grid gap-2">
            <Label htmlFor="new-supplier-name">Nombre o razón social *</Label>
            <Input id="new-supplier-name" name="name" required minLength={2} maxLength={120} autoComplete="off" />
          </div>
          <div className="grid grid-cols-[8rem_1fr] gap-3">
            <div className="grid gap-2">
              <Label>Identificación *</Label>
              <Select name="document_type" defaultValue="rnc">
                <SelectTrigger aria-label="Tipo de identificación"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="rnc">RNC</SelectItem>
                  <SelectItem value="cedula">Cédula</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="new-supplier-document">Número *</Label>
              <Input id="new-supplier-document" name="document" required inputMode="numeric" placeholder="Sin guiones" autoComplete="off" />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="new-supplier-phone">Teléfono</Label>
              <Input id="new-supplier-phone" name="phone" type="tel" maxLength={40} autoComplete="off" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="new-supplier-email">Correo</Label>
              <Input id="new-supplier-email" name="email" type="email" maxLength={120} autoComplete="off" />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Crear proveedor"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
