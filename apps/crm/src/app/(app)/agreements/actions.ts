"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { getSession, logAudit } from "@autiva/auth";
import { canAccessCRM } from "@/lib/permissions";
import { isLeadAssignee } from "@/lib/lead-validation";
import { agreementFormSchema, agreementIdSchema, agreementUpdateSchema, saleOrderIdSchema } from "@/lib/sale-agreements";

export interface AgreementActionResult {
  error?: string;
  success?: string;
}

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

async function currentCrmContext(): Promise<{ error: string } | { dealerId: string }> {
  const session = await getSession();
  if (!session?.profile || !session.profile.is_active) return { error: "Sin permisos para el CRM" };
  if (session.dealer?.setup_completed_at === null) {
    return { error: "El concesionario está en configuración; el owner debe completarla." };
  }
  if (session.dealer?.status === "suspended" || !canAccessCRM(session.profile.role, session.dealer?.plan)) {
    return { error: "Sin permisos para el CRM" };
  }
  if (!session.profile.dealer_id) return { error: "Sin concesionario" };
  return { dealerId: session.profile.dealer_id };
}

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

async function assigneeError(supabase: Supabase, dealerId: string, assigneeId: string): Promise<string | null> {
  const { data, error } = await supabase.from("profiles").select("dealer_id, role, is_active").eq("id", assigneeId).maybeSingle();
  if (error) return error.message;
  return data && isLeadAssignee(data, dealerId)
    ? null
    : "El responsable debe ser un usuario activo del equipo comercial de este concesionario.";
}

export async function createSaleAgreementAction(_prev: AgreementActionResult, formData: FormData): Promise<AgreementActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };

  const orderId = saleOrderIdSchema.safeParse(text(formData, "sale_order_id"));
  if (!orderId.success) return { error: "Selecciona la venta del acuerdo" };
  const parsed = agreementFormSchema.safeParse({
    agreement_type: text(formData, "agreement_type"),
    description: text(formData, "description"),
    conditions: text(formData, "conditions"),
    assigned_to: text(formData, "assigned_to"),
    committed_date: text(formData, "committed_date"),
    idempotency_key: text(formData, "idempotency_key")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const assignee = await assigneeError(supabase, context.dealerId, parsed.data.assigned_to);
  if (assignee) return { error: assignee };

  const { data: order, error: orderError } = await supabase
    .from("sale_orders")
    .select("id, status")
    .eq("id", orderId.data)
    .eq("dealer_id", context.dealerId)
    .maybeSingle();
  if (orderError) return { error: orderError.message };
  if (!order) return { error: "La venta no existe en este concesionario" };
  if (order.status === "cancelled") return { error: "No se pueden registrar acuerdos sobre una venta cancelada" };

  const { data, error } = await supabase
    .from("sale_agreements")
    .insert({
      dealer_id: context.dealerId,
      sale_order_id: order.id,
      agreement_type: parsed.data.agreement_type,
      description: parsed.data.description,
      conditions: parsed.data.conditions || null,
      assigned_to: parsed.data.assigned_to,
      committed_date: parsed.data.committed_date,
      idempotency_key: parsed.data.idempotency_key
    })
    .select("id")
    .single();

  if (error) {
    // Reintento del mismo formulario: el acuerdo ya quedó registrado una vez.
    if (error.code === "23505") return { success: "El acuerdo ya estaba registrado" };
    return { error: error.message };
  }

  await logAudit({ action: "create", entity: "sale_agreement", entityId: data.id, dealerId: context.dealerId, meta: { sale_order_id: order.id, agreement_type: parsed.data.agreement_type } });
  revalidatePath("/agreements");
  return { success: "Acuerdo registrado" };
}

export async function updateSaleAgreementAction(agreementId: string, _prev: AgreementActionResult, formData: FormData): Promise<AgreementActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };

  const id = agreementIdSchema.safeParse(agreementId);
  if (!id.success) return { error: "Acuerdo inválido" };
  const parsed = agreementUpdateSchema.safeParse({
    agreement_type: text(formData, "agreement_type"),
    description: text(formData, "description"),
    conditions: text(formData, "conditions"),
    assigned_to: text(formData, "assigned_to"),
    committed_date: text(formData, "committed_date")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: existingError } = await supabase
    .from("sale_agreements")
    .select("id, status, agreement_type, description, conditions, assigned_to, committed_date, sale_order_id")
    .eq("id", id.data)
    .eq("dealer_id", context.dealerId)
    .maybeSingle();
  if (existingError) return { error: existingError.message };
  if (!existing) return { error: "Acuerdo no encontrado" };
  if (existing.status !== "pending") return { error: "Un acuerdo cumplido o cancelado no se puede editar" };

  if (parsed.data.assigned_to !== existing.assigned_to) {
    const assignee = await assigneeError(supabase, context.dealerId, parsed.data.assigned_to);
    if (assignee) return { error: assignee };
  }

  const changes = {
    agreement_type: parsed.data.agreement_type,
    description: parsed.data.description,
    conditions: parsed.data.conditions || null,
    assigned_to: parsed.data.assigned_to,
    committed_date: parsed.data.committed_date
  };
  const changedFields = (Object.keys(changes) as (keyof typeof changes)[]).filter((key) => changes[key] !== existing[key]);
  if (changedFields.length === 0) return { success: "Sin cambios" };

  const { data, error } = await supabase
    .from("sale_agreements")
    .update(changes)
    .eq("id", id.data)
    .eq("dealer_id", context.dealerId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "No se pudo actualizar el acuerdo" };

  await logAudit({
    action: "update",
    entity: "sale_agreement",
    entityId: data.id,
    dealerId: context.dealerId,
    meta: {
      sale_order_id: existing.sale_order_id,
      changed: changedFields,
      before: Object.fromEntries(changedFields.map((key) => [key, existing[key]])),
      after: Object.fromEntries(changedFields.map((key) => [key, changes[key]]))
    }
  });
  revalidatePath("/agreements");
  return { success: "Acuerdo actualizado" };
}
