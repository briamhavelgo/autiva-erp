"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { santoDomingoDate } from "@/lib/time-alerts";
import { referralColumns, referralDateError, referralErrorMessage, referralLinkSchema, referralSchema } from "@/lib/referrals";
import type { ActionResult } from "@/lib/use-toast-action";

function formText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function optionalUuid(value: string): string | null {
  return value && value !== "none" ? value : null;
}

function revalidateReferrals() {
  revalidatePath("/sales/referrals");
  revalidatePath("/reports/referrals");
}

function parseReferral(formData: FormData) {
  return referralSchema.safeParse({
    referral_date: formText(formData, "referral_date"),
    referrer_kind: formText(formData, "referrer_kind"),
    referrer_customer_id: optionalUuid(formText(formData, "referrer_customer_id")),
    referrer_allied_dealer_id: optionalUuid(formText(formData, "referrer_allied_dealer_id")),
    referrer_name: formText(formData, "referrer_name"),
    referrer_phone: formText(formData, "referrer_phone"),
    referred_kind: formText(formData, "referred_kind"),
    referred_name: formText(formData, "referred_name"),
    referred_phone: formText(formData, "referred_phone"),
    referred_customer_id: optionalUuid(formText(formData, "referred_customer_id")),
    referred_allied_dealer_id: optionalUuid(formText(formData, "referred_allied_dealer_id")),
    responsible_id: formText(formData, "responsible_id"),
    // Un referido con operación vinculada no envía estado: lo fija la base.
    status: formText(formData, "status") || "contacted",
    status_reason: formText(formData, "status_reason"),
    notes: formText(formData, "notes")
  });
}

export const createReferralAction = withPermission("sales.referrals", async (formData, dealerId): Promise<ActionResult> => {
  const parsed = parseReferral(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const dateError = referralDateError(parsed.data.referral_date, santoDomingoDate());
  if (dateError) return { error: dateError };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("referrals")
    .insert({
      dealer_id: dealerId,
      ...referralColumns(parsed.data),
      status: parsed.data.status,
      status_reason: parsed.data.status === "discarded" ? parsed.data.status_reason : null
    })
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: referralErrorMessage(error, "No se pudo registrar el referido") };

  await logAudit({
    action: "create", entity: "referral", entityId: data.id,
    meta: {
      referrer_kind: parsed.data.referrer_kind, referred_kind: parsed.data.referred_kind,
      responsible_id: parsed.data.responsible_id, status: parsed.data.status
    },
    dealerId
  });
  revalidateReferrals();
  return { success: "Referido registrado" };
});

export const updateReferralAction = withPermission("sales.referrals", async (formData, dealerId): Promise<ActionResult> => {
  const referralId = formText(formData, "referral_id");
  if (!z.uuid().safeParse(referralId).success) return { error: "Referido inválido" };
  const parsed = parseReferral(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const dateError = referralDateError(parsed.data.referral_date, santoDomingoDate());
  if (dateError) return { error: dateError };

  const supabase = await createSupabaseServerClient();
  const { data: current, error: currentError } = await supabase
    .from("referrals")
    .select("id, reservation_id, sale_order_id")
    .eq("id", referralId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (currentError) return { error: "No se pudo consultar el referido" };
  if (!current) return { error: "No se encontró el referido" };

  // Con una reserva o venta vinculada el estado lo fija la base; solo se editan los datos.
  const linked = Boolean(current.reservation_id || current.sale_order_id);
  const statusColumns = linked
    ? {}
    : { status: parsed.data.status, status_reason: parsed.data.status === "discarded" ? parsed.data.status_reason : null };

  const { data, error } = await supabase
    .from("referrals")
    .update({ ...referralColumns(parsed.data), ...statusColumns })
    .eq("id", referralId)
    .eq("dealer_id", dealerId)
    .select("id, status")
    .maybeSingle();
  if (error) return { error: referralErrorMessage(error, "No se pudo actualizar el referido") };
  if (!data) return { error: "No se encontró el referido" };

  await logAudit({
    action: "update", entity: "referral", entityId: referralId,
    meta: { status: data.status, responsible_id: parsed.data.responsible_id }, dealerId
  });
  revalidateReferrals();
  return { success: "Referido actualizado" };
});

// Relaciona el referido con la reserva o la venta que generó. La base fija el estado ("Con reserva" / "Con venta") y
// garantiza que cada operación cuente para un solo referido.
export const linkReferralOperationAction = withPermission("sales.referrals", async (formData, dealerId): Promise<ActionResult> => {
  const parsed = referralLinkSchema.safeParse({
    referral_id: formText(formData, "referral_id"),
    reservation_id: optionalUuid(formText(formData, "reservation_id")),
    sale_order_id: optionalUuid(formText(formData, "sale_order_id"))
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("referrals")
    .update({ reservation_id: parsed.data.reservation_id, sale_order_id: parsed.data.sale_order_id })
    .eq("id", parsed.data.referral_id)
    .eq("dealer_id", dealerId)
    .select("id, status")
    .maybeSingle();
  if (error) return { error: referralErrorMessage(error, "No se pudo relacionar la operación") };
  if (!data) return { error: "No se encontró el referido" };

  await logAudit({
    action: "update", entity: "referral", entityId: parsed.data.referral_id,
    meta: {
      event: "operation_linked", reservation_id: parsed.data.reservation_id,
      sale_order_id: parsed.data.sale_order_id, status: data.status
    },
    dealerId
  });
  revalidateReferrals();
  revalidatePath("/sales/reservations");
  return {
    success: parsed.data.reservation_id || parsed.data.sale_order_id ? "Operación relacionada con el referido" : "Referido sin operación relacionada"
  };
});
