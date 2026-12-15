"use client";

import Link from "next/link";
import { Label, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { fmtMoneyDecimal } from "@/lib/format";
import { PAYABLES_TAB_HREF, type SupplierOpenPayables } from "@/lib/supplier-open-payables";

const NONE = "__none";

export function openPayablesMessage(supplier: SupplierOpenPayables): string {
  const noun = supplier.openCount === 1 ? "cuenta por pagar abierta" : "cuentas por pagar abiertas";
  const amounts = supplier.totals.map((total) => fmtMoneyDecimal(total.amount, total.currency)).join(" y ");
  return `${supplier.name} tiene ${supplier.openCount} ${noun}${amounts ? ` (${amounts} pendientes)` : ""}.`;
}

/**
 * Proveedor opcional de un cheque, una transferencia o un egreso. No se guarda: solo avisa antes de registrar el pago si el
 * proveedor tiene cuentas por pagar abiertas, para que el pago se haga desde la cuenta por pagar y no se pague dos veces.
 */
export function SupplierPayableField({
  id,
  suppliers,
  value,
  onChange
}: {
  id: string;
  suppliers: SupplierOpenPayables[];
  /** Id del proveedor elegido, o cadena vacía. */
  value: string;
  onChange: (supplier: SupplierOpenPayables | null) => void;
}) {
  const selected = suppliers.find((supplier) => supplier.id === value) ?? null;
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Proveedor (opcional)</Label>
      <Select value={selected ? selected.id : NONE} onValueChange={(next) => onChange(suppliers.find((supplier) => supplier.id === next) ?? null)}>
        <SelectTrigger id={id}><SelectValue placeholder="Sin proveedor" /></SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>Sin proveedor</SelectItem>
          {suppliers.length
            ? suppliers.map((supplier) => (
              <SelectItem key={supplier.id} value={supplier.id}>
                {supplier.name}{supplier.openCount > 0 ? ` · ${supplier.openCount} por pagar` : ""}
              </SelectItem>
            ))
            : <SelectEmpty>No hay proveedores registrados.</SelectEmpty>}
        </SelectContent>
      </Select>
      {selected && selected.openCount > 0 ? (
        <div role="alert" className="space-y-1 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
          <p className="font-medium">{openPayablesMessage(selected)}</p>
          <p>
            Si este pago es por esas facturas, regístralo desde la cuenta por pagar: así se descuenta de la factura y no queda abierta para pagarla otra vez.
          </p>
          <Link href={PAYABLES_TAB_HREF} className="font-medium underline underline-offset-2">Pagar la CxP</Link>
        </div>
      ) : null}
    </div>
  );
}
