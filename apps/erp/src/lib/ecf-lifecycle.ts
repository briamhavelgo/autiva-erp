import { createHash } from "node:crypto";

export const ECF_SEQUENCE_TYPES = ["E31", "E32", "E33", "E34"] as const;
export type EcfSequenceType = (typeof ECF_SEQUENCE_TYPES)[number];
export type EcfAdjustmentType = "E33" | "E34";
export type EcfModificationCode = "1" | "2" | "3";

export type ContingencyAuthorization = {
  readonly validFrom: string;
  readonly validUntil: string;
  readonly reference: string;
  readonly dgiiAuthorizationReference: string;
  readonly documentPath: string | null;
  readonly revokedAt: string | null;
};

export type TraditionalNcfInput = {
  readonly issueDate: string;
  readonly mandatoryAt: string | null;
  readonly contingencies: readonly ContingencyAuthorization[];
};

export type TraditionalNcfDecision =
  | { readonly allowed: true; readonly reason: "BEFORE_MANDATORY_DATE" | "NO_MANDATORY_DATE" | "DOCUMENTED_CONTINGENCY" }
  | { readonly allowed: false; readonly reason: "ECF_MANDATORY" };

export function evaluateTraditionalNcfEmission(input: TraditionalNcfInput): TraditionalNcfDecision {
  if (!input.mandatoryAt) return { allowed: true, reason: "NO_MANDATORY_DATE" };
  if (!isDateOnly(input.issueDate) || !isDateOnly(input.mandatoryAt)) {
    return { allowed: false, reason: "ECF_MANDATORY" };
  }
  if (input.issueDate < input.mandatoryAt) return { allowed: true, reason: "BEFORE_MANDATORY_DATE" };

  const validContingency = input.contingencies.some((authorization) =>
    authorization.revokedAt === null &&
    authorization.reference.trim().length > 0 &&
    authorization.dgiiAuthorizationReference.trim().length > 0 &&
    Boolean(authorization.documentPath?.trim()) &&
    isDateOnly(authorization.validFrom) &&
    isDateOnly(authorization.validUntil) &&
    authorization.validFrom <= input.issueDate &&
    authorization.validUntil >= input.issueDate
  );

  return validContingency
    ? { allowed: true, reason: "DOCUMENTED_CONTINGENCY" }
    : { allowed: false, reason: "ECF_MANDATORY" };
}

function isDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export type SequenceInput = {
  readonly ecfType: string;
  readonly rangeStart: number;
  readonly rangeEnd: number;
  readonly current: number;
  readonly expiresAt: string | null;
  readonly today: string;
};

export type SequenceValidation =
  | { readonly valid: true }
  | { readonly valid: false; readonly reason: "UNSUPPORTED_TYPE" | "INVALID_RANGE" | "EXHAUSTED" | "EXPIRED" };

export function validateEcfSequence(input: SequenceInput): SequenceValidation {
  if (!(ECF_SEQUENCE_TYPES as readonly string[]).includes(input.ecfType)) {
    return { valid: false, reason: "UNSUPPORTED_TYPE" };
  }
  if (!Number.isSafeInteger(input.rangeStart) || !Number.isSafeInteger(input.rangeEnd) ||
      input.rangeStart < 1 || input.rangeEnd < input.rangeStart || input.rangeEnd > 9_999_999_999) {
    return { valid: false, reason: "INVALID_RANGE" };
  }
  if (!Number.isSafeInteger(input.current) || input.current < 0 ||
      (input.current !== 0 && input.current < input.rangeStart)) {
    return { valid: false, reason: "INVALID_RANGE" };
  }
  if (input.current >= input.rangeEnd) {
    return { valid: false, reason: "EXHAUSTED" };
  }
  if (input.expiresAt && (!isDateOnly(input.expiresAt) || input.expiresAt < input.today)) {
    return { valid: false, reason: "EXPIRED" };
  }
  return { valid: true };
}

export type AdjustmentInput = {
  readonly ecfType: EcfAdjustmentType;
  readonly modificationCode: EcfModificationCode;
  readonly amount: number;
  readonly originalOutstanding: number;
};

export type AdjustmentValidation =
  | { readonly valid: true }
  | {
      readonly valid: false;
      readonly reason:
        | "INVALID_AMOUNT"
        | "DEBIT_CANNOT_CANCEL"
        | "TOTAL_CREDIT_REQUIRED"
        | "TEXT_CORRECTION_MUST_BE_ZERO"
        | "CREDIT_EXCEEDS_OUTSTANDING";
    };

const cents = (value: number): number => Math.round(value * 100);

export function validateEcfAdjustment(input: AdjustmentInput): AdjustmentValidation {
  if (!Number.isFinite(input.amount) || input.amount < 0 ||
      !Number.isFinite(input.originalOutstanding) || input.originalOutstanding < 0) {
    return { valid: false, reason: "INVALID_AMOUNT" };
  }
  if (Math.abs(input.amount * 100 - cents(input.amount)) > 0.000001 ||
      Math.abs(input.originalOutstanding * 100 - cents(input.originalOutstanding)) > 0.000001) {
    return { valid: false, reason: "INVALID_AMOUNT" };
  }
  if (input.ecfType === "E33" && input.modificationCode === "1") {
    return { valid: false, reason: "DEBIT_CANNOT_CANCEL" };
  }
  if (input.modificationCode === "3" && input.ecfType === "E33" && cents(input.amount) <= 0) {
    return { valid: false, reason: "INVALID_AMOUNT" };
  }
  if (input.modificationCode === "1" && cents(input.amount) !== cents(input.originalOutstanding)) {
    return { valid: false, reason: "TOTAL_CREDIT_REQUIRED" };
  }
  if (input.modificationCode === "2" && cents(input.amount) !== 0) {
    return { valid: false, reason: "TEXT_CORRECTION_MUST_BE_ZERO" };
  }
  if (input.ecfType === "E34" && input.modificationCode === "3" && cents(input.amount) > cents(input.originalOutstanding)) {
    return { valid: false, reason: "CREDIT_EXCEEDS_OUTSTANDING" };
  }
  return { valid: true };
}

export type AdjustmentStatus = "draft" | "pending" | "sent" | "accepted" | "accepted_conditional" | "rejected" | "error" | "cancelled";
type AdjustmentEvent = "submit_started" | "submitted" | "accepted" | "accepted_conditional" | "rejected" | "failed" | "cancelled";

export function nextAdjustmentStatus(current: AdjustmentStatus | string, event: AdjustmentEvent): AdjustmentStatus | string {
  if (["accepted", "accepted_conditional", "rejected", "cancelled"].includes(current)) return current;
  if (event === "submit_started") {
    return ["draft", "pending", "error"].includes(current) ? "pending" : current;
  }
  if (event === "submitted") {
    return ["draft", "pending", "error"].includes(current) ? "sent" : current;
  }
  if (event === "accepted") return current === "sent" ? "accepted" : current;
  if (event === "accepted_conditional") return current === "sent" ? "accepted_conditional" : current;
  if (event === "rejected") return current === "sent" ? "rejected" : current;
  if (event === "failed") return ["draft", "pending", "error"].includes(current) ? "error" : current;
  return ["draft", "error"].includes(current) ? "cancelled" : current;
}

type IdempotencyInput = {
  readonly originalInvoiceId: string;
  readonly ecfType: EcfAdjustmentType;
  readonly modificationCode: EcfModificationCode;
  readonly amount: number;
  readonly itbis?: number;
  readonly total?: number;
  readonly currency?: string;
  readonly reason: string;
};

export function buildAdjustmentIdempotencyKey(input: IdempotencyInput): string {
  const canonical = [
    input.originalInvoiceId,
    input.ecfType,
    input.modificationCode,
    cents(input.amount).toString(),
    cents(input.itbis ?? 0).toString(),
    cents(input.total ?? input.amount).toString(),
    input.currency ?? "",
    input.reason.trim().replace(/\s+/g, " ").toLocaleLowerCase("es-DO")
  ].join("|");
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export type EcfAdjustmentAccountingVerification =
  | { readonly verified: true }
  | {
      readonly verified: false;
      readonly reason:
        | "ADJUSTMENT_NOT_ACCEPTED"
        | "ADJUSTMENT_NOT_APPLIED"
        | "ACCOUNTING_LEDGER_MISSING"
        | "ACCOUNTING_LEDGER_MISMATCH"
        | "RECEIVABLE_BALANCE_NOT_UPDATED";
    };

export function verifyEcfAdjustmentAccounting(input: {
  readonly adjustmentId: string;
  readonly status: string;
  readonly appliedAt: string | null;
  readonly ecfType: EcfAdjustmentType;
  readonly amount: number;
  readonly modificationCode: EcfModificationCode;
  readonly ledger: {
    readonly adjustmentId: string;
    readonly direction: "debit" | "credit" | "memo";
    readonly amount: number;
    readonly balanceBefore: number;
    readonly balanceAfter: number;
  } | null;
  readonly currentBalance: number | null;
}): EcfAdjustmentAccountingVerification {
  if (input.status !== "accepted" && input.status !== "accepted_conditional") {
    return { verified: false, reason: "ADJUSTMENT_NOT_ACCEPTED" };
  }
  if (!input.appliedAt) return { verified: false, reason: "ADJUSTMENT_NOT_APPLIED" };
  if (!input.ledger) return { verified: false, reason: "ACCOUNTING_LEDGER_MISSING" };

  const amountCents = cents(input.amount);
  const beforeCents = cents(input.ledger.balanceBefore);
  const afterCents = cents(input.ledger.balanceAfter);
  const ledgerAmountCents = cents(input.ledger.amount);
  const direction = input.modificationCode === "2" ? "memo" : input.ecfType === "E33" ? "debit" : "credit";
  const expectedAfterCents = direction === "debit"
    ? beforeCents + amountCents
    : direction === "credit"
      ? beforeCents - amountCents
      : beforeCents;

  if (
    input.ledger.adjustmentId !== input.adjustmentId ||
    input.ledger.direction !== direction ||
    amountCents < 0 ||
    ledgerAmountCents !== amountCents ||
    afterCents !== expectedAfterCents ||
    beforeCents < 0 ||
    afterCents < 0
  ) {
    return { verified: false, reason: "ACCOUNTING_LEDGER_MISMATCH" };
  }
  if (input.currentBalance === null || cents(input.currentBalance) !== afterCents) {
    return { verified: false, reason: "RECEIVABLE_BALANCE_NOT_UPDATED" };
  }
  return { verified: true };
}

export function canCancelUnissuedEcf(input: {
  readonly status: string;
  readonly trackId: string | null;
  readonly signedXml: string | null;
}): boolean {
  return input.trackId === null && input.signedXml === null &&
    (input.status === "pending" || input.status === "error");
}

export function canRetryEcfTransmission(input: { readonly status: string; readonly trackId: string | null }): boolean {
  return input.trackId === null && (input.status === "pending" || input.status === "error");
}

export type EcfSubmissionRoute = "rfce_summary" | "full_ecf";

export async function submitEcfThroughExclusiveRoute<T>(input: {
  readonly ecfType: string;
  readonly amountDop: number;
  readonly sendRfce: () => Promise<T>;
  readonly sendFullEcf: () => Promise<T>;
}): Promise<{ readonly route: EcfSubmissionRoute; readonly result: T }> {
  if (!Number.isFinite(input.amountDop) || input.amountDop < 0) {
    throw new Error("El monto e-CF en DOP debe ser válido y no negativo.");
  }
  if (input.ecfType === "E32" && input.amountDop < 250_000) {
    return { route: "rfce_summary", result: await input.sendRfce() };
  }
  return { route: "full_ecf", result: await input.sendFullEcf() };
}
