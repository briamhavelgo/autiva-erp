import { describe, expect, it } from "vitest";
import {
  buildAdjustmentIdempotencyKey,
  canCancelUnissuedEcf,
  canRetryEcfTransmission,
  evaluateTraditionalNcfEmission,
  nextAdjustmentStatus,
  submitEcfThroughExclusiveRoute,
  verifyEcfAdjustmentAccounting,
  validateEcfAdjustment,
  validateEcfSequence
} from "@/lib/ecf-lifecycle";

describe("e-CF lifecycle controls", () => {
  it("blocks a B-series document on the dealer mandatory date without contingency", () => {
    const result = evaluateTraditionalNcfEmission({
      issueDate: "2026-11-01",
      mandatoryAt: "2026-11-01",
      contingencies: []
    });

    expect(result).toEqual({ allowed: false, reason: "ECF_MANDATORY" });
  });

  it("allows a B-series document only inside an active documented contingency", () => {
    const valid = evaluateTraditionalNcfEmission({
      issueDate: "2026-11-03",
      mandatoryAt: "2026-11-01",
      contingencies: [{
        validFrom: "2026-11-02",
        validUntil: "2026-11-04",
        reference: "DGII-CONT-2026-42",
        dgiiAuthorizationReference: "OFV-2026-00042",
        documentPath: "dealer/contingencies/dgii-42.pdf",
        revokedAt: null
      }]
    });
    const undocumented = evaluateTraditionalNcfEmission({
      issueDate: "2026-11-03",
      mandatoryAt: "2026-11-01",
      contingencies: [{
        validFrom: "2026-11-02",
        validUntil: "2026-11-04",
        reference: "DGII-CONT-2026-43",
        dgiiAuthorizationReference: "OFV-2026-00043",
        documentPath: null,
        revokedAt: null
      }]
    });
    const missingAuthorization = evaluateTraditionalNcfEmission({
      issueDate: "2026-11-03",
      mandatoryAt: "2026-11-01",
      contingencies: [{
        validFrom: "2026-11-02",
        validUntil: "2026-11-04",
        reference: "DGII-CONT-2026-44",
        dgiiAuthorizationReference: " ",
        documentPath: "dealer/contingencies/dgii-44.pdf",
        revokedAt: null
      }]
    });

    expect(valid).toEqual({ allowed: true, reason: "DOCUMENTED_CONTINGENCY" });
    expect(undocumented).toEqual({ allowed: false, reason: "ECF_MANDATORY" });
    expect(missingAuthorization).toEqual({ allowed: false, reason: "ECF_MANDATORY" });
  });

  it("rejects malformed, exhausted, expired and non E31-E34 ranges", () => {
    expect(validateEcfSequence({ ecfType: "E31", rangeStart: 1, rangeEnd: 100, current: 10, expiresAt: "2026-12-31", today: "2026-10-16" })).toEqual({ valid: true });
    expect(validateEcfSequence({ ecfType: "E31", rangeStart: 50, rangeEnd: 50, current: 0, expiresAt: "2026-12-31", today: "2026-10-16" })).toEqual({ valid: true });
    expect(validateEcfSequence({ ecfType: "E31", rangeStart: 50, rangeEnd: 50, current: 50, expiresAt: "2026-12-31", today: "2026-10-16" })).toEqual({ valid: false, reason: "EXHAUSTED" });
    expect(validateEcfSequence({ ecfType: "E31", rangeStart: 1, rangeEnd: 100, current: -1, expiresAt: "2026-12-31", today: "2026-10-16" })).toEqual({ valid: false, reason: "INVALID_RANGE" });
    expect(validateEcfSequence({ ecfType: "E31", rangeStart: 1, rangeEnd: 100, current: 1.5, expiresAt: "2026-12-31", today: "2026-10-16" })).toEqual({ valid: false, reason: "INVALID_RANGE" });
    expect(validateEcfSequence({ ecfType: "E35", rangeStart: 1, rangeEnd: 100, current: 10, expiresAt: "2026-12-31", today: "2026-10-16" })).toEqual({ valid: false, reason: "UNSUPPORTED_TYPE" });
    expect(validateEcfSequence({ ecfType: "E31", rangeStart: 100, rangeEnd: 1, current: 10, expiresAt: "2026-12-31", today: "2026-10-16" })).toEqual({ valid: false, reason: "INVALID_RANGE" });
    expect(validateEcfSequence({ ecfType: "E31", rangeStart: 1, rangeEnd: 100, current: 101, expiresAt: "2026-12-31", today: "2026-10-16" })).toEqual({ valid: false, reason: "EXHAUSTED" });
    expect(validateEcfSequence({ ecfType: "E31", rangeStart: 1, rangeEnd: 100, current: 10, expiresAt: "2026-10-15", today: "2026-10-16" })).toEqual({ valid: false, reason: "EXPIRED" });
  });

  it("enforces DGII modification rules for E33 and E34", () => {
    expect(validateEcfAdjustment({ ecfType: "E34", modificationCode: "1", amount: 1180, originalOutstanding: 1180 })).toEqual({ valid: true });
    expect(validateEcfAdjustment({ ecfType: "E34", modificationCode: "1", amount: 1000, originalOutstanding: 1180 })).toEqual({ valid: false, reason: "TOTAL_CREDIT_REQUIRED" });
    expect(validateEcfAdjustment({ ecfType: "E34", modificationCode: "2", amount: 0, originalOutstanding: 1180 })).toEqual({ valid: true });
    expect(validateEcfAdjustment({ ecfType: "E34", modificationCode: "2", amount: 1, originalOutstanding: 1180 })).toEqual({ valid: false, reason: "TEXT_CORRECTION_MUST_BE_ZERO" });
    expect(validateEcfAdjustment({ ecfType: "E33", modificationCode: "1", amount: 1180, originalOutstanding: 1180 })).toEqual({ valid: false, reason: "DEBIT_CANNOT_CANCEL" });
    expect(validateEcfAdjustment({ ecfType: "E34", modificationCode: "3", amount: 1181, originalOutstanding: 1180 })).toEqual({ valid: false, reason: "CREDIT_EXCEEDS_OUTSTANDING" });
  });

  it("does not report an adjustment applied when the receivable balance did not change", () => {
    const common = {
      adjustmentId: "00000000-0000-4000-8000-000000000001",
      status: "accepted",
      appliedAt: "2026-10-16T15:00:00.000Z",
      ecfType: "E34" as const,
      modificationCode: "3" as const,
      amount: 250,
      ledger: {
        adjustmentId: "00000000-0000-4000-8000-000000000001",
        direction: "credit" as const,
        amount: 250,
        balanceBefore: 1000,
        balanceAfter: 750
      }
    };

    expect(verifyEcfAdjustmentAccounting({ ...common, currentBalance: 1000 })).toEqual({
      verified: false,
      reason: "RECEIVABLE_BALANCE_NOT_UPDATED"
    });
    expect(verifyEcfAdjustmentAccounting({ ...common, currentBalance: 750 })).toEqual({ verified: true });
    expect(verifyEcfAdjustmentAccounting({ ...common, ledger: null, currentBalance: 750 })).toEqual({
      verified: false,
      reason: "ACCOUNTING_LEDGER_MISSING"
    });
  });

  it("verifies text corrections as memo ledger entries without changing receivables", () => {
    expect(verifyEcfAdjustmentAccounting({
      adjustmentId: "00000000-0000-4000-8000-000000000002",
      status: "accepted_conditional",
      appliedAt: "2026-10-16T15:00:00.000Z",
      ecfType: "E34",
      modificationCode: "2",
      amount: 0,
      ledger: {
        adjustmentId: "00000000-0000-4000-8000-000000000002",
        direction: "memo",
        amount: 0,
        balanceBefore: 750,
        balanceAfter: 750
      },
      currentBalance: 750
    })).toEqual({ verified: true });
  });

  it("keeps retry state transitions idempotent and terminal states immutable", () => {
    expect(nextAdjustmentStatus("pending", "submit_started")).toBe("pending");
    expect(nextAdjustmentStatus("error", "submit_started")).toBe("pending");
    expect(nextAdjustmentStatus("pending", "submitted")).toBe("sent");
    expect(nextAdjustmentStatus("sent", "accepted")).toBe("accepted");
    expect(nextAdjustmentStatus("unknown", "submit_started")).toBe("unknown");
    expect(nextAdjustmentStatus("unknown", "submitted")).toBe("unknown");
    expect(nextAdjustmentStatus("accepted", "submit_started")).toBe("accepted");
    expect(nextAdjustmentStatus("rejected", "submit_started")).toBe("rejected");
  });

  it("uses a stable adjustment idempotency key and limits web cancellation to unissued XML", () => {
    const input = {
      originalInvoiceId: "00000000-0000-4000-8000-000000000001",
      ecfType: "E34" as const,
      modificationCode: "3" as const,
      amount: 250,
      itbis: 45,
      total: 295,
      currency: "DOP",
      reason: "Descuento comercial"
    };

    expect(buildAdjustmentIdempotencyKey(input)).toBe(buildAdjustmentIdempotencyKey({ ...input }));
    expect(buildAdjustmentIdempotencyKey(input)).not.toBe(buildAdjustmentIdempotencyKey({ ...input, itbis: 0, total: 250 }));
    expect(canCancelUnissuedEcf({ status: "pending", trackId: null, signedXml: null })).toBe(true);
    expect(canCancelUnissuedEcf({ status: "error", trackId: null, signedXml: null })).toBe(true);
    expect(canCancelUnissuedEcf({ status: "error", trackId: null, signedXml: "<ECF/>" })).toBe(false);
    expect(canCancelUnissuedEcf({ status: "unknown", trackId: null, signedXml: "<ECF/>" })).toBe(false);
    expect(canCancelUnissuedEcf({ status: "sent", trackId: "track-1", signedXml: "<ECF/>" })).toBe(false);
    expect(canCancelUnissuedEcf({ status: "accepted", trackId: "track-1", signedXml: "<ECF/>" })).toBe(false);
  });

  it("offers retries only for definitely unsent states and selects one DGII path", async () => {
    expect(canRetryEcfTransmission({ status: "pending", trackId: null })).toBe(true);
    expect(canRetryEcfTransmission({ status: "error", trackId: null })).toBe(true);
    expect(canRetryEcfTransmission({ status: "unknown", trackId: null })).toBe(false);
    expect(canRetryEcfTransmission({ status: "sent", trackId: "track-1" })).toBe(false);

    let rfceCalls = 0;
    let fullEcfCalls = 0;
    const result = await submitEcfThroughExclusiveRoute({
      ecfType: "E32",
      amountDop: 249_999.99,
      sendRfce: async () => { rfceCalls += 1; return "rfce"; },
      sendFullEcf: async () => { fullEcfCalls += 1; return "full"; }
    });

    expect(result).toEqual({ route: "rfce_summary", result: "rfce" });
    expect(rfceCalls).toBe(1);
    expect(fullEcfCalls).toBe(0);
  });

  it("routes E32 at the threshold and all other e-CF types through full e-CF", async () => {
    const routeCalls: string[] = [];
    const send = (name: string) => async () => { routeCalls.push(name); return name; };
    const atThreshold = await submitEcfThroughExclusiveRoute({
      ecfType: "E32", amountDop: 250_000, sendRfce: send("rfce"), sendFullEcf: send("full")
    });
    const creditNote = await submitEcfThroughExclusiveRoute({
      ecfType: "E34", amountDop: 1, sendRfce: send("rfce"), sendFullEcf: send("full")
    });

    expect(atThreshold).toEqual({ route: "full_ecf", result: "full" });
    expect(creditNote).toEqual({ route: "full_ecf", result: "full" });
    expect(routeCalls).toEqual(["full", "full"]);
  });
});
