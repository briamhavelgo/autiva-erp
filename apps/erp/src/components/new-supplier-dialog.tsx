"use client";

import {
  Button, Input, Label,
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@autiva/ui/components";
import { QuickCreateDialog } from "@/components/quick-create-dialog";
import { createSupplierQuickAction } from "@/app/(dashboard)/finance/supplier-actions";
import type { QuickSupplier, QuickSupplierResult } from "@/lib/supplier-quick-create";

/** Diálogo «Nuevo proveedor» para crearlo sin salir del formulario que lo necesita (alta rápida, `docs/alta-rapida.md`). */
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
  return (
    <QuickCreateDialog<QuickSupplier, QuickSupplierResult>
      open={open}
      onOpenChange={onOpenChange}
      title="Nuevo proveedor"
      description="Queda registrado para esta y las próximas facturas. Para un proveedor del exterior, créalo desde Compras."
      submitLabel="Crear proveedor"
      action={createSupplierQuickAction}
      getCreated={(result) => (result.success ? result.supplier : undefined)}
      onCreated={onSelected}
      // Si ya existe uno con ese RNC o cédula, el aviso es el propio mensaje del diálogo con la opción de usarlo.
      silentError={(result) => Boolean(result.existing)}
      errorExtra={(result, close) => result.existing ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            if (!result.existing) return;
            onSelected(result.existing);
            close();
          }}
        >
          Usar «{result.existing.name}»
        </Button>
      ) : null}
    >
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
    </QuickCreateDialog>
  );
}
