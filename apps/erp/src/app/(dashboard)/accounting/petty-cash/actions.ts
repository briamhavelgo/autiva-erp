"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { withPermission } from "@/lib/server-action";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function optionalUuid(formData: FormData, field: string): string | null {
  const raw = String(formData.get(field) ?? "").trim();
  if (!raw || raw === "__none") return null;
  return raw;
}

function optionalPositiveAmount(formData: FormData, field: string): number | null {
  const raw = String(formData.get(field) ?? "").trim();
  if (!raw) return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : NaN;
}

export const configurePettyCashBoxAction = withPermission("finance.petty_cash", async (formData: FormData, dealerId: string, userId: string) => {
  const cashBoxId = String(formData.get("cash_box_id") ?? "").trim();
  const custodianId = String(formData.get("custodian_profile_id") ?? "").trim();
  const supervisorId = optionalUuid(formData, "supervisor_profile_id");
  const permanentFund = Number(formData.get("permanent_fund_amount") ?? 0);
  const maxDisbursement = optionalPositiveAmount(formData, "max_disbursement_amount");
  const threshold = optionalPositiveAmount(formData, "replenishment_threshold_amount");
  const isActive = formData.get("is_active") !== "off";

  if (!UUID_RE.test(cashBoxId)) return { error: "Selecciona una caja válida" };
  if (!UUID_RE.test(custodianId)) return { error: "Selecciona un custodio válido" };
  if (supervisorId && !UUID_RE.test(supervisorId)) return { error: "Supervisor inválido" };
  if (!Number.isFinite(permanentFund) || permanentFund <= 0) return { error: "El fondo fijo debe ser mayor que cero" };
  if (maxDisbursement !== null && (!Number.isFinite(maxDisbursement) || maxDisbursement <= 0)) {
    return { error: "El tope por desembolso debe ser mayor que cero" };
  }
  if (threshold !== null && (!Number.isFinite(threshold) || threshold < 0)) {
    return { error: "El umbral de reposición no puede ser negativo" };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("configure_petty_cash_box", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_cash_box_id: cashBoxId,
    p_custodian_profile_id: custodianId,
    p_supervisor_profile_id: supervisorId,
    p_permanent_fund_amount: permanentFund,
    p_max_disbursement_amount: maxDisbursement,
    p_replenishment_threshold_amount: threshold,
    p_is_active: isActive
  });
  if (error) return { error: error.message };

  revalidatePath("/accounting/petty-cash");
  revalidatePath("/finance");
  return { success: "Caja chica configurada" };
});

export const createPettyCashDisbursementAction = withPermission("finance.petty_cash", async (formData: FormData, dealerId: string, userId: string) => {
  const submissionId = String(formData.get("submission_id") ?? "").trim();
  const boxId = String(formData.get("petty_cash_box_id") ?? "").trim();
  const amount = Number(formData.get("amount") ?? 0);
  const date = String(formData.get("disbursement_date") ?? "").trim() || new Date().toISOString().slice(0, 10);
  const beneficiary = String(formData.get("beneficiary") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();

  if (!UUID_RE.test(submissionId)) return { error: "La clave del intento no es válida" };
  if (!UUID_RE.test(boxId)) return { error: "Caja chica inválida" };
  if (!Number.isFinite(amount) || amount <= 0) return { error: "El monto debe ser mayor que cero" };
  if (beneficiary.length < 2) return { error: "Indica el beneficiario del vale" };
  if (description.length < 3) return { error: "Indica el concepto del vale" };

  const admin = createSupabaseAdminClient();
  const { error, status } = await admin.rpc("create_petty_cash_disbursement", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_petty_cash_box_id: boxId,
    p_amount: amount,
    p_disbursement_date: date,
    p_beneficiary: beneficiary,
    p_description: description,
    p_submission_id: submissionId
  });
  if (error) {
    const confirmedPostgresRejection =
      status >= 400 &&
      status < 600 &&
      /^[0-9A-Z]{5}$/.test(error.code) &&
      !error.code.startsWith("08") &&
      error.code !== "40003" &&
      error.code !== "08007";
    return {
      error: confirmedPostgresRejection
        ? error.message
        : "No se pudo confirmar el vale. Revisa los vales antes de reenviar para evitar duplicados."
    };
  }

  revalidatePath("/accounting/petty-cash");
  revalidatePath("/finance");
  return { success: "Vale de caja chica registrado" };
});

export const returnPettyCashSurplusAction = withPermission("finance.petty_cash", async (formData: FormData, dealerId: string, userId: string) => {
  const disbursementId = String(formData.get("disbursement_id") ?? "").trim();
  const returnAmount = Number(formData.get("return_amount") ?? 0);
  if (!UUID_RE.test(disbursementId)) return { error: "Vale inválido" };
  if (!Number.isFinite(returnAmount) || returnAmount <= 0) return { error: "Monto de devolución inválido" };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("return_petty_cash_surplus", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_disbursement_id: disbursementId,
    p_return_amount: returnAmount
  });
  if (error) return { error: error.message };

  revalidatePath("/accounting/petty-cash");
  revalidatePath("/finance");
  return { success: "Sobrante devuelto a caja chica" };
});

export const formalizePettyCashDisbursementAction = withPermission("finance.petty_cash", async (formData: FormData, dealerId: string, userId: string) => {
  const disbursementId = String(formData.get("disbursement_id") ?? "").trim();
  const kind = String(formData.get("kind") ?? "").trim();
  const conceptId = optionalUuid(formData, "concept_id");
  const expenseAccountId = optionalUuid(formData, "expense_account_id");
  const payableId = optionalUuid(formData, "payable_id");

  if (!UUID_RE.test(disbursementId)) return { error: "Vale inválido" };
  if (kind !== "minor_expense" && kind !== "supplier_606") return { error: "Tipo de formalización inválido" };
  if (kind === "minor_expense" && !conceptId && !expenseAccountId) {
    return { error: "Selecciona un concepto o cuenta contable de gasto" };
  }
  if (kind === "supplier_606" && !payableId) {
    return { error: "Selecciona la factura 606 por pagar" };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("formalize_petty_cash_disbursement", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_disbursement_id: disbursementId,
    p_kind: kind,
    p_concept_id: conceptId,
    p_expense_account_id: expenseAccountId,
    p_payable_id: payableId
  });
  if (error) return { error: error.message };

  revalidatePath("/accounting/petty-cash");
  revalidatePath("/finance");
  return { success: "Vale formalizado y contabilizado" };
});

export const requestPettyCashReplenishmentAction = withPermission("finance.petty_cash", async (formData: FormData, dealerId: string, userId: string) => {
  const boxId = String(formData.get("petty_cash_box_id") ?? "").trim();
  if (!UUID_RE.test(boxId)) return { error: "Caja chica inválida" };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("request_petty_cash_replenishment", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_petty_cash_box_id: boxId
  });
  if (error) return { error: error.message };

  revalidatePath("/accounting/petty-cash");
  return { success: "Solicitud de reposición enviada" };
});

export const decidePettyCashReplenishmentAction = withPermission("finance.petty_cash", async (formData: FormData, dealerId: string, userId: string) => {
  const replenishmentId = String(formData.get("replenishment_id") ?? "").trim();
  const decision = String(formData.get("decision") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim() || null;
  if (!UUID_RE.test(replenishmentId)) return { error: "Reposición inválida" };
  if (decision !== "approved" && decision !== "rejected") return { error: "Decisión inválida" };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("decide_petty_cash_replenishment", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_replenishment_id: replenishmentId,
    p_decision: decision,
    p_reason: reason
  });
  if (error) return { error: error.message };

  revalidatePath("/accounting/petty-cash");
  return { success: decision === "approved" ? "Reposición aprobada" : "Reposición rechazada" };
});

export const payPettyCashReplenishmentAction = withPermission("finance.petty_cash", async (formData: FormData, dealerId: string, userId: string) => {
  const replenishmentId = String(formData.get("replenishment_id") ?? "").trim();
  const bankAccountId = String(formData.get("bank_account_id") ?? "").trim();
  const reference = String(formData.get("payment_reference") ?? "").trim() || null;
  if (!UUID_RE.test(replenishmentId)) return { error: "Reposición inválida" };
  if (!UUID_RE.test(bankAccountId)) return { error: "Selecciona una cuenta bancaria válida" };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("pay_petty_cash_replenishment", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_replenishment_id: replenishmentId,
    p_bank_account_id: bankAccountId,
    p_payment_reference: reference
  });
  if (error) return { error: error.message };

  revalidatePath("/accounting/petty-cash");
  revalidatePath("/finance");
  return { success: "Reposición pagada y contabilizada" };
});
