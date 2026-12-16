/** Borrador del formulario «Nuevo vale de caja chica». */
export interface DisbursementDraft {
  petty_cash_box_id: string;
  amount: string;
  disbursement_date: string;
  beneficiary: string;
  description: string;
}

export function emptyDisbursementDraft(today: string): DisbursementDraft {
  return { petty_cash_box_id: "", amount: "", disbursement_date: today, beneficiary: "", description: "" };
}

/**
 * Rehidrata el borrador con lo que se envió. React 19 resetea el formulario al completar la acción:
 * sin esto, tras un rechazo (p. ej. saldo insuficiente) el combo de caja vuelve a «Selecciona una caja»
 * mientras el resto de campos queda lleno.
 */
export function disbursementDraftFromFormData(formData: FormData, today = new Date().toISOString().slice(0, 10)): DisbursementDraft {
  const value = (name: string) => String(formData.get(name) ?? "");
  return {
    petty_cash_box_id: value("petty_cash_box_id"),
    amount: value("amount"),
    disbursement_date: value("disbursement_date") || today,
    beneficiary: value("beneficiary"),
    description: value("description")
  };
}
