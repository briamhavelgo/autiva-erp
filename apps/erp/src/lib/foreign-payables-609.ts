/**
 * CxP de proveedores no residentes que todavía no están marcadas para el 609.
 * La marca vive en `payables.is_609_reportable`; el usuario la revisa porque
 * no toda compra a un extranjero es un servicio reportable.
 */

export type ForeignPayableStatus = "open" | "paid" | "cancelled";

export interface ForeignPayableRow {
  id: string;
  description: string | null;
  amount: number;
  currency: "DOP" | "USD";
  status: ForeignPayableStatus;
  due_date: string | null;
  is_609_reportable: boolean;
  suppliers: {
    name: string;
    rnc: string | null;
    country_code: string | null;
    is_foreign: boolean;
  } | null;
}

export interface UnmarkedForeignPayable {
  id: string;
  supplierName: string;
  description: string | null;
  amount: number;
  currency: "DOP" | "USD";
  dueDate: string | null;
  status: Exclude<ForeignPayableStatus, "cancelled">;
}

export function findUnmarkedForeignPayables(payables: ForeignPayableRow[]): UnmarkedForeignPayable[] {
  return payables
    .filter(
      (payable) =>
        payable.status !== "cancelled" &&
        !payable.is_609_reportable &&
        Boolean(payable.suppliers?.is_foreign)
    )
    .map((payable) => ({
      id: payable.id,
      supplierName: payable.suppliers?.name ?? "",
      description: payable.description,
      amount: Number(payable.amount),
      currency: payable.currency,
      dueDate: payable.due_date,
      status: payable.status as "open" | "paid"
    }))
    .sort((a, b) => (a.dueDate ?? "9999-12-31").localeCompare(b.dueDate ?? "9999-12-31"));
}
