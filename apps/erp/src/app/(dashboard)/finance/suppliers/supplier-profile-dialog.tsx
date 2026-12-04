"use client";

import { Pencil } from "lucide-react";
import { Button, Input, Label } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import {
  BANK_ACCOUNT_TYPES,
  EXPENSE_TYPE_OPTIONS,
  ISR_RETENTION_TYPE_OPTIONS,
  ITBIS_RETENTION_OPTIONS,
  SUPPLIER_TYPES
} from "@/lib/supplier-profile";
import { updateSupplierProfileAction } from "./actions";

export interface SupplierProfileFormData {
  id: string;
  name: string;
  document: string | null;
  documentType: string | null;
  supplierType: string;
  contactName: string | null;
  phone: string | null;
  phoneSecondary: string | null;
  email: string | null;
  address: string | null;
  paymentTermsDays: number | null;
  defaultExpenseType: number | null;
  itbisRetentionPct: number;
  isrRetentionType: number | null;
  isActive: boolean;
  isForeign: boolean;
}

export interface SupplierBankFormData {
  bankName: string;
  accountNumber: string;
  accountType: string;
}

const selectClass = "h-9 rounded-md border bg-background px-3 text-sm";

/** Edita la ficha fiscal y de pago. Los datos bancarios solo se muestran y se guardan si el rol puede verlos. */
export function SupplierProfileDialog({
  supplier,
  bank,
  canSeeBank
}: {
  supplier: SupplierProfileFormData;
  bank: SupplierBankFormData | null;
  canSeeBank: boolean;
}) {
  const id = `supplier-profile-${supplier.id}`;
  return (
    <FormDialog
      title="Ficha del proveedor"
      description="El sistema propone estos datos en las facturas de gasto y en los pagos; se pueden cambiar en cada documento. Los porcentajes de retención los confirma el contador."
      action={updateSupplierProfileAction}
      submitLabel="Guardar ficha"
      hiddenInputs={[{ name: "supplier_id", value: supplier.id }]}
      trigger={<Button variant="outline" size="sm"><Pencil className="h-3.5 w-3.5" /> Editar ficha</Button>}
    >
      <div className="grid gap-3">
        <div className="grid gap-2">
          <Label htmlFor={`${id}-name`}>Nombre o razón social *</Label>
          <Input id={`${id}-name`} name="name" required minLength={2} maxLength={120} defaultValue={supplier.name} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor={`${id}-type`}>Tipo de proveedor *</Label>
            <select id={`${id}-type`} name="supplier_type" defaultValue={supplier.supplierType} className={selectClass}>
              {SUPPLIER_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
            </select>
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2 pb-2 text-sm">
              <input type="checkbox" name="is_active" defaultChecked={supplier.isActive} className="h-4 w-4 rounded border-primary" />
              Activo
            </label>
          </div>
        </div>
        {supplier.isForeign ? null : (
          <div className="grid grid-cols-[8rem_1fr] gap-3">
            <div className="grid gap-2">
              <Label htmlFor={`${id}-doctype`}>Identificación</Label>
              <select id={`${id}-doctype`} name="document_type" defaultValue={supplier.documentType ?? "rnc"} className={selectClass}>
                <option value="rnc">RNC</option>
                <option value="cedula">Cédula</option>
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${id}-document`}>Número</Label>
              <Input id={`${id}-document`} name="document" inputMode="numeric" placeholder="Sin guiones" defaultValue={supplier.document ?? ""} />
            </div>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2"><Label htmlFor={`${id}-contact`}>Persona de contacto</Label><Input id={`${id}-contact`} name="contact_name" maxLength={120} defaultValue={supplier.contactName ?? ""} /></div>
          <div className="grid gap-2"><Label htmlFor={`${id}-email`}>Correo</Label><Input id={`${id}-email`} name="email" type="email" maxLength={120} defaultValue={supplier.email ?? ""} /></div>
          <div className="grid gap-2"><Label htmlFor={`${id}-phone`}>Teléfono</Label><Input id={`${id}-phone`} name="phone" type="tel" maxLength={40} defaultValue={supplier.phone ?? ""} /></div>
          <div className="grid gap-2"><Label htmlFor={`${id}-phone2`}>Segundo teléfono</Label><Input id={`${id}-phone2`} name="phone_secondary" type="tel" maxLength={40} defaultValue={supplier.phoneSecondary ?? ""} /></div>
        </div>
        <div className="grid gap-2"><Label htmlFor={`${id}-address`}>Dirección</Label><Input id={`${id}-address`} name="address" maxLength={240} defaultValue={supplier.address ?? ""} /></div>

        <div className="rounded-md border p-3">
          <p className="mb-2 text-sm font-medium">Cómo se le trata en las facturas y los pagos</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`${id}-terms`}>Condición de pago (días)</Label>
              <Input id={`${id}-terms`} name="payment_terms_days" inputMode="numeric" placeholder="0 = de contado" defaultValue={supplier.paymentTermsDays ?? ""} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${id}-expense`}>Tipo de gasto 606 por defecto</Label>
              <select id={`${id}-expense`} name="default_expense_type" defaultValue={supplier.defaultExpenseType ?? ""} className={selectClass}>
                <option value="">Sin tipo por defecto</option>
                {EXPENSE_TYPE_OPTIONS.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${id}-itbis`}>Retención de ITBIS</Label>
              <select id={`${id}-itbis`} name="itbis_retention_pct" defaultValue={String(supplier.itbisRetentionPct)} className={selectClass}>
                {ITBIS_RETENTION_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${id}-isr`}>Tipo de retención de ISR</Label>
              <select id={`${id}-isr`} name="isr_retention_type" defaultValue={supplier.isrRetentionType ?? ""} className={selectClass}>
                <option value="">Sin retención de ISR</option>
                {ISR_RETENTION_TYPE_OPTIONS.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
              </select>
            </div>
          </div>
        </div>

        {canSeeBank ? (
          <div className="rounded-md border p-3">
            <p className="mb-2 text-sm font-medium">Datos bancarios para pagarle por transferencia</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-2"><Label htmlFor={`${id}-bank`}>Banco</Label><Input id={`${id}-bank`} name="bank_name" maxLength={120} defaultValue={bank?.bankName ?? ""} /></div>
              <div className="grid gap-2"><Label htmlFor={`${id}-account`}>Número de cuenta</Label><Input id={`${id}-account`} name="bank_account_number" maxLength={40} inputMode="numeric" defaultValue={bank?.accountNumber ?? ""} /></div>
              <div className="grid gap-2">
                <Label htmlFor={`${id}-account-type`}>Tipo de cuenta</Label>
                <select id={`${id}-account-type`} name="bank_account_type" defaultValue={bank?.accountType ?? "checking"} className={selectClass}>
                  {BANK_ACCOUNT_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                </select>
              </div>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Déjalos vacíos para quitar los datos bancarios.</p>
          </div>
        ) : null}
      </div>
    </FormDialog>
  );
}
