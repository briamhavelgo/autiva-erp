import { describe, expect, it } from "vitest";
import {
  bankDocumentStatus,
  nextCheckNumber,
  toBankDocumentsCsv,
  type BankDocumentExportRow
} from "../src/lib/bank-documents";

describe("registro de cheques: siguiente número", () => {
  it("propone el mayor número usado más uno, conservando los ceros a la izquierda", () => {
    expect(nextCheckNumber(["1001", "1003", "1002"])).toBe("1004");
    expect(nextCheckNumber(["000099", "000100"])).toBe("000101");
    expect(nextCheckNumber(["0999"])).toBe("1000");
  });

  it("cuenta los cheques anulados y ignora los números que no son enteros", () => {
    expect(nextCheckNumber(["1001", "CK-77", null, undefined, " ", "12.5"])).toBe("1002");
  });

  it("no propone nada si la cuenta no tiene cheques numerados", () => {
    expect(nextCheckNumber([])).toBe("");
    expect(nextCheckNumber(["CK-1", null])).toBe("");
  });
});

describe("estado de un cheque o transferencia", () => {
  const base = { kind: "check" as const, recordStatus: "active", deliveredAt: null, reconciled: false };

  it("emitido → entregado → conciliado, y anulado manda sobre todo", () => {
    expect(bankDocumentStatus(base)).toBe("issued");
    expect(bankDocumentStatus({ ...base, deliveredAt: "2026-12-08T10:00:00Z" })).toBe("delivered");
    expect(bankDocumentStatus({ ...base, deliveredAt: "2026-12-08T10:00:00Z", reconciled: true })).toBe("reconciled");
    expect(bankDocumentStatus({ ...base, deliveredAt: "2026-12-08T10:00:00Z", reconciled: true, recordStatus: "voided" })).toBe("voided");
  });

  it("una transferencia no tiene paso «entregado»", () => {
    expect(bankDocumentStatus({ ...base, kind: "transfer", deliveredAt: "2026-12-08T10:00:00Z" })).toBe("issued");
    expect(bankDocumentStatus({ ...base, kind: "transfer", reconciled: true })).toBe("reconciled");
  });
});

describe("exportación de cheques y transferencias", () => {
  const row: BankDocumentExportRow = {
    date: "2026-12-08", kind: "check", bankAccount: "Banco Popular", number: "1001", reference: null,
    beneficiary: "=HYPERLINK(\"x\")", beneficiaryBank: null, beneficiaryAccount: null,
    concept: "Alquiler, local", amount: 1500.5, currency: "DOP", status: "delivered"
  };

  it("lleva BOM, encabezado en español y estado traducido", () => {
    const csv = toBankDocumentsCsv([row]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain("\"Fecha\",\"Tipo\",\"Cuenta bancaria\",\"Número\"");
    expect(csv).toContain("\"Cheque\"");
    expect(csv).toContain("\"1500.50\"");
    expect(csv).toContain("\"Entregado\"");
  });

  it("neutraliza fórmulas y escapa comas", () => {
    const csv = toBankDocumentsCsv([row]);
    expect(csv).toContain("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csv).toContain("\"Alquiler, local\"");
  });
});
