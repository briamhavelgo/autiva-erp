import { describe, expect, it } from "vitest";
import { receiptDestination, receiptErrorMessage } from "@/lib/receivable-receipt";

describe("receiptDestination", () => {
  it("manda el efectivo a una caja y transferencia, tarjeta y cheque a un banco", () => {
    expect(receiptDestination("cash")).toBe("cash_box");
    expect(receiptDestination("transfer")).toBe("bank_account");
    expect(receiptDestination("card")).toBe("bank_account");
    expect(receiptDestination("check")).toBe("bank_account");
  });

  it("no exige destino para «otro»", () => {
    expect(receiptDestination("other")).toBe("none");
  });
});

describe("receiptErrorMessage", () => {
  it("traduce los errores de la base que el usuario debe entender", () => {
    expect(receiptErrorMessage({ message: "Receipt exceeds the pending installment balance" })).toMatch(/supera el saldo pendiente/);
    expect(receiptErrorMessage({ message: "The bank account is not active" })).toBe("La cuenta bancaria no está activa");
    expect(receiptErrorMessage({ message: "The bank account currency does not match the receivable" })).toMatch(/moneda de la cuenta bancaria/);
    expect(receiptErrorMessage({ message: "The cash box is not open" })).toBe("La caja no está abierta");
    expect(receiptErrorMessage({ message: "This receipt does not record its installment and cannot be voided from the app" })).toMatch(/no se puede anular/);
    expect(receiptErrorMessage({ message: "Payment is not active for this dealer" })).toMatch(/ya está anulado/);
  });

  it("conserva el mensaje desconocido y usa un texto por defecto cuando no hay error", () => {
    expect(receiptErrorMessage({ message: "algo raro" })).toBe("algo raro");
    expect(receiptErrorMessage(null)).toBe("No se pudo registrar el cobro");
    expect(receiptErrorMessage({ message: "" }, "No se pudo anular el cobro")).toBe("No se pudo anular el cobro");
  });
});
