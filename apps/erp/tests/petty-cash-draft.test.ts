import { describe, expect, it } from "vitest";
import { disbursementDraftFromFormData, emptyDisbursementDraft } from "@/lib/petty-cash-draft";

function form(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

describe("borrador del vale de caja chica", () => {
  it("restaura la caja elegida y el resto del borrador cuando el servidor rechaza el vale", () => {
    // React 19 resetea el formulario al terminar la acción: sin rehidratar el borrador,
    // el combo de caja vuelve a «Selecciona una caja» mientras los demás campos quedan llenos.
    const draft = disbursementDraftFromFormData(form({
      petty_cash_box_id: "box-1",
      amount: "99999",
      disbursement_date: "2026-12-16",
      beneficiary: "QA Beneficiario",
      description: "QA vale sobre saldo"
    }));
    expect(draft).toEqual({
      petty_cash_box_id: "box-1",
      amount: "99999",
      disbursement_date: "2026-12-16",
      beneficiary: "QA Beneficiario",
      description: "QA vale sobre saldo"
    });
  });

  it("usa cadena vacía en los campos ausentes y el día de hoy por defecto en la fecha", () => {
    expect(disbursementDraftFromFormData(form({}), "2026-12-16")).toEqual({
      petty_cash_box_id: "",
      amount: "",
      disbursement_date: "2026-12-16",
      beneficiary: "",
      description: ""
    });
    expect(emptyDisbursementDraft("2026-12-16")).toEqual(disbursementDraftFromFormData(form({}), "2026-12-16"));
  });
});
