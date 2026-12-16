"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { withPermission } from "@/lib/server-action";
import { logEvent } from "@/lib/logger";
import { todayInSantoDomingo } from "@/lib/kyc";
import { canUserReviewSuspicions } from "@/lib/compliance-officer-data";
import { COMPLIANCE_OFFICER_ROLES, SUSPICION_REPORT_ROLES } from "@/lib/permissions";
import { needsProsecutorNotice, parseDecisionInput, parseProsecutorNotice, parseSuspicionInput, ROS_BUSINESS_DAYS } from "@/lib/suspicious-cases";

// Registro de operaciones sospechosas (Norma DGII 02-2018, arts. 36 a 39). Son datos confidenciales: el art. 39 prohíbe
// revelar al cliente o a terceros que se examina una operación, por eso:
// - Quien anota la sospecha no la vuelve a ver: solo recibe la confirmación.
// - No se escribe nada en la auditoría general (la leen más roles): cada caso guarda por sí mismo quién lo anotó, quién
//   decidió y cuándo.
// - Los avisos al dueño y al oficial no nombran al cliente.
// - Decide el dueño, el administrador o el oficial designado: los roles que pueden serlo entran a la acción y aquí se
//   comprueba la designación.
// La tabla solo se escribe desde el servidor.

const NOT_REVIEWER = "No tienes acceso a este registro";

async function reviewerAllowed(admin: ReturnType<typeof createSupabaseAdminClient>, dealerId: string, userId: string): Promise<boolean> {
  const { data } = await admin.from("profiles").select("role").eq("id", userId).eq("dealer_id", dealerId).maybeSingle();
  return canUserReviewSuspicions(admin, dealerId, userId, data?.role);
}

function field(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" ? value : null;
}

export const recordSuspicionAction = withPermission(
  "customers",
  async (formData: FormData, dealerId: string, userId: string) => {
    const customerId = z.uuid().safeParse(field(formData, "customer_id"));
    if (!customerId.success) return { error: "Cliente inválido" };
    const rawOrder = field(formData, "sale_order_id")?.trim();
    const orderId = rawOrder ? z.uuid().safeParse(rawOrder) : null;
    if (orderId && !orderId.success) return { error: "Orden de venta inválida" };

    const parsed = parseSuspicionInput(
      {
        operationOn: field(formData, "operation_on"),
        attempted: formData.get("attempted") === "on",
        amount: field(formData, "amount"),
        currency: field(formData, "currency"),
        signals: formData.getAll("signals").filter((value): value is string => typeof value === "string"),
        description: field(formData, "description")
      },
      todayInSantoDomingo()
    );
    if ("error" in parsed) return { error: parsed.error };
    const input = parsed.value;

    const admin = createSupabaseAdminClient();
    const { data: customer, error: customerError } = await admin.from("customers").select("id").eq("id", customerId.data).eq("dealer_id", dealerId).maybeSingle();
    if (customerError) return { error: "No se pudo leer el cliente" };
    if (!customer) return { error: "Cliente no encontrado" };

    let branchId: string | null = null;
    if (orderId?.success) {
      const { data: order, error: orderError } = await admin
        .from("sale_orders")
        .select("id, branch_id")
        .eq("id", orderId.data)
        .eq("dealer_id", dealerId)
        .eq("customer_id", customerId.data)
        .maybeSingle();
      if (orderError) return { error: "No se pudo leer la orden de venta" };
      if (!order) return { error: "La orden de venta no es de este cliente" };
      branchId = order.branch_id;
    }

    const { data: created, error } = await admin
      .from("suspicious_operation_cases")
      .insert({
        dealer_id: dealerId,
        customer_id: customerId.data,
        sale_order_id: orderId?.success ? orderId.data : null,
        branch_id: branchId,
        signals: input.signals,
        description: input.description,
        operation_on: input.operationOn,
        attempted: input.attempted,
        amount: input.amount,
        currency: input.currency,
        created_by: userId
      })
      .select("id")
      .single();
    if (error || !created) return { error: "No se pudo anotar la operación" };

    // Aviso inmediato al dueño y al oficial: el plazo corre desde la operación. No nombra al cliente ni la operación (art. 39).
    // Con un cliente del listado de la ONU el aviso es más urgente: además del ROS se notifica al Ministerio Público (art. 40).
    const unListed = needsProsecutorNotice(input.signals);
    const { error: notifyError } = await admin.from("notifications").upsert(
      {
        dealer_id: dealerId,
        type: "ros_case_new",
        title: unListed ? "Se anotó un caso con un cliente del listado de la ONU" : "Se anotó una operación inusual para revisar",
        body: unListed
          ? `Entra a Cumplimiento: además del ROS a la UAF (plazo de ${ROS_BUSINESS_DAYS} días hábiles desde la operación, art. 36), hay que notificar al Ministerio Público (art. 40). No lo comentes con el cliente (art. 39).`
          : `Entra a Cumplimiento para analizarla y decidir si se reporta a la UAF: el plazo es de ${ROS_BUSINESS_DAYS} días hábiles desde la operación (Norma 02-2018, art. 36). No lo comentes con el cliente (art. 39).`,
        link: "/compliance/ros",
        app: "erp",
        audience: "compliance",
        entity_id: created.id,
        dedupe_key: `ros-new:${created.id}`
      },
      { onConflict: "dealer_id,dedupe_key", ignoreDuplicates: true }
    );
    if (notifyError) logEvent("warn", "ros_notification_failed", { dealerId, reason: notifyError.message });

    revalidatePath("/compliance/ros");
    return { success: "Quedó anotada para el oficial de cumplimiento. No lo comentes con el cliente (Norma 02-2018, art. 39)." };
  },
  { roles: [...SUSPICION_REPORT_ROLES] }
);

export const decideSuspicionAction = withPermission(
  "compliance",
  async (formData: FormData, dealerId: string, userId: string) => {
    const caseId = z.uuid().safeParse(field(formData, "case_id"));
    if (!caseId.success) return { error: "Caso inválido" };

    const parsed = parseDecisionInput(
      { decision: field(formData, "decision"), reportedOn: field(formData, "reported_on"), reference: field(formData, "reference"), analysis: field(formData, "analysis") },
      todayInSantoDomingo()
    );
    if ("error" in parsed) return { error: parsed.error };
    const decision = parsed.value;

    const admin = createSupabaseAdminClient();
    if (!(await reviewerAllowed(admin, dealerId, userId))) return { error: NOT_REVIEWER };
    const { data: current, error: readError } = await admin
      .from("suspicious_operation_cases")
      .select("id, status, signals, public_prosecutor_notified_on")
      .eq("id", caseId.data)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (readError) return { error: "No se pudo leer el caso" };
    if (!current) return { error: "Caso no encontrado" };
    if (current.status === "reported" && decision.status !== "reported") return { error: "Un ROS ya enviado a la UAF no se descarta: corrige sus datos" };
    // Art. 40: con un cliente del listado de la ONU el ROS va acompañado de la notificación al Ministerio Público.
    if (decision.status === "reported" && needsProsecutorNotice(current.signals ?? []) && !current.public_prosecutor_notified_on) {
      return { error: "Antes de dar el ROS por enviado, registra la notificación al Ministerio Público (Norma 02-2018, art. 40)" };
    }

    const { error } = await admin
      .from("suspicious_operation_cases")
      .update({
        status: decision.status,
        analysis: decision.analysis,
        reported_on: decision.status === "reported" ? decision.reportedOn : null,
        reference: decision.status === "reported" ? decision.reference : null,
        decided_by: userId,
        decided_at: new Date().toISOString()
      })
      .eq("id", caseId.data)
      .eq("dealer_id", dealerId);
    if (error) return { error: "No se pudo guardar la decisión" };

    revalidatePath("/compliance/ros");
    return { success: decision.status === "reported" ? "ROS registrado como enviado a la UAF" : "Caso marcado como no reportable" };
  },
  { roles: [...COMPLIANCE_OFFICER_ROLES] }
);

/** Devuelve a «por decidir» un caso que se había descartado. Un ROS enviado no se reabre. */
export const reopenSuspicionAction = withPermission(
  "compliance",
  async (formData: FormData, dealerId: string, userId: string) => {
    const caseId = z.uuid().safeParse(field(formData, "case_id"));
    if (!caseId.success) return { error: "Caso inválido" };

    const admin = createSupabaseAdminClient();
    if (!(await reviewerAllowed(admin, dealerId, userId))) return { error: NOT_REVIEWER };
    const { data: current, error: readError } = await admin.from("suspicious_operation_cases").select("id, status").eq("id", caseId.data).eq("dealer_id", dealerId).maybeSingle();
    if (readError) return { error: "No se pudo leer el caso" };
    if (!current) return { error: "Caso no encontrado" };
    if (current.status !== "dismissed") return { error: "Solo se reabre un caso que se había descartado" };

    const { error } = await admin
      .from("suspicious_operation_cases")
      .update({ status: "open", decided_by: null, decided_at: null, reported_on: null, reference: null })
      .eq("id", caseId.data)
      .eq("dealer_id", dealerId);
    if (error) return { error: "No se pudo reabrir el caso" };

    revalidatePath("/compliance/ros");
    return { success: "El caso volvió a quedar por decidir" };
  },
  { roles: [...COMPLIANCE_OFFICER_ROLES] }
);

/** Constancia de que el oficial notificó al Ministerio Público por un cliente del listado de la ONU (art. 40). */
export const recordProsecutorNoticeAction = withPermission(
  "compliance",
  async (formData: FormData, dealerId: string, userId: string) => {
    const caseId = z.uuid().safeParse(field(formData, "case_id"));
    if (!caseId.success) return { error: "Caso inválido" };
    const parsed = parseProsecutorNotice({ notifiedOn: field(formData, "notified_on"), reference: field(formData, "reference") }, todayInSantoDomingo());
    if ("error" in parsed) return { error: parsed.error };

    const admin = createSupabaseAdminClient();
    if (!(await reviewerAllowed(admin, dealerId, userId))) return { error: NOT_REVIEWER };
    const { data: current, error: readError } = await admin.from("suspicious_operation_cases").select("id, status, signals").eq("id", caseId.data).eq("dealer_id", dealerId).maybeSingle();
    if (readError) return { error: "No se pudo leer el caso" };
    if (!current) return { error: "Caso no encontrado" };
    if (!needsProsecutorNotice(current.signals ?? [])) return { error: "Este caso no tiene un cliente del listado de la ONU: no requiere notificar al Ministerio Público" };
    if (current.status === "dismissed") return { error: "El caso se descartó: no hay notificación que registrar" };

    const { error } = await admin
      .from("suspicious_operation_cases")
      .update({ public_prosecutor_notified_on: parsed.value.notifiedOn, public_prosecutor_reference: parsed.value.reference, public_prosecutor_notified_by: userId })
      .eq("id", caseId.data)
      .eq("dealer_id", dealerId);
    if (error) return { error: "No se pudo guardar la notificación" };

    revalidatePath("/compliance/ros");
    return { success: "Notificación al Ministerio Público registrada" };
  },
  { roles: [...COMPLIANCE_OFFICER_ROLES] }
);
