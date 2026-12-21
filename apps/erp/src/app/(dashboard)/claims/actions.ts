"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { currentDealerId, logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { getPermissions } from "@/lib/user-permissions";
import { canDecideWarranty, CLAIM_URGENT_REASONS, claimPriorityFor, resolveClaimVehicle, WARRANTY_DECISION_STATUSES, type ClaimOrderLink } from "@/lib/claims";

const CLAIM_URGENT_REASON_VALUES = CLAIM_URGENT_REASONS.map((reason) => reason.value) as [string, ...string[]];
import { claimAttachmentPath, safeClaimFileName, validateClaimAttachment, validateClaimAttachmentMetadata } from "@/lib/claim-attachments";
import type { ActionResult } from "@/lib/use-toast-action";

const claimCategorySchema = z.enum(["warranty", "service", "documentation", "other"]);
const claimStatusSchema = z.enum(["open", "in_review", "approved", "rejected", "closed"]);
const claimPrioritySchema = z.enum(["urgent", "normal", "low"], { message: "Selecciona la prioridad" });
// Vacío o "none" = no es un caso urgente.
const claimUrgentReasonSchema = z
  .string()
  .transform((value) => (value === "" || value === "none" ? null : value))
  .pipe(z.enum(CLAIM_URGENT_REASON_VALUES, { message: "Motivo de urgencia inválido" }).nullable());

const createClaimSchema = z.object({
  customer_id: z.string().uuid("Selecciona un cliente"),
  vehicle_id: z.string().uuid().nullable(),
  sale_order_id: z.string().uuid().nullable(),
  claim_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
  category: claimCategorySchema,
  priority: claimPrioritySchema,
  urgent_reason: claimUrgentReasonSchema,
  assigned_to: z.string().uuid("Selecciona el responsable de la reclamación"),
  description: z.string().trim().min(3, "Describe la reclamación").max(2000)
});

const updateClaimSchema = z.object({
  claim_id: z.string().uuid("Reclamación inválida"),
  status: claimStatusSchema,
  priority: claimPrioritySchema,
  urgent_reason: claimUrgentReasonSchema,
  assigned_to: z.string().uuid("Selecciona el responsable de la reclamación"),
  resolution: z.string().trim().max(2000).optional()
});

function formText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function optionalUuid(value: string): string | null {
  return value && value !== "none" ? value : null;
}

function validDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const createClaimAction = withPermission("claims.create", async (formData, dealerId, userId): Promise<ActionResult> => {
  const parsed = createClaimSchema.safeParse({
    customer_id: formText(formData, "customer_id"),
    vehicle_id: optionalUuid(formText(formData, "vehicle_id")),
    sale_order_id: optionalUuid(formText(formData, "sale_order_id")),
    claim_date: formText(formData, "claim_date"),
    category: formText(formData, "category"),
    priority: formText(formData, "priority"),
    urgent_reason: formText(formData, "urgent_reason"),
    assigned_to: formText(formData, "assigned_to"),
    description: formText(formData, "description")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  if (!validDate(parsed.data.claim_date)) return { error: "La fecha de la reclamación no es válida" };

  const supabase = await createSupabaseServerClient();

  const { data: customer } = await supabase
    .from("customers")
    .select("id")
    .eq("id", parsed.data.customer_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!customer) return { error: "El cliente no existe en este concesionario" };

  let order: ClaimOrderLink | null = null;
  let customerOrderRows: { vehicle_id: string | null }[] = [];
  if (parsed.data.sale_order_id) {
    const { data: orderRow, error: orderError } = await supabase
      .from("sale_orders")
      .select("customer_id, vehicle_id")
      .eq("id", parsed.data.sale_order_id)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (orderError) return { error: "No se pudo validar la orden de venta" };
    order = orderRow;
  }

  const { data: customerOrders, error: ordersError } = await supabase
    .from("sale_orders")
    .select("vehicle_id")
    .eq("customer_id", parsed.data.customer_id)
    .eq("dealer_id", dealerId)
    .not("vehicle_id", "is", null);
  if (ordersError) return { error: "No se pudieron validar los vehículos del cliente" };
  customerOrderRows = customerOrders ?? [];

  if (customerOrderRows.length === 0 || (parsed.data.sale_order_id && !order)) {
    const { data: claimOrders, error: claimOrdersError } = await supabase.rpc("get_service_claim_orders", {
      p_customer_id: parsed.data.customer_id,
      p_claim_order_ids: null
    });
    if (claimOrdersError) return { error: "No se pudieron validar las órdenes del cliente" };
    if (!order && parsed.data.sale_order_id) {
      order = claimOrders?.find((row) => row.id === parsed.data.sale_order_id) ?? null;
    }
    if (customerOrderRows.length === 0) customerOrderRows = claimOrders ?? [];
  }

  if (parsed.data.sale_order_id && !order) return { error: "La orden de venta no existe en este concesionario" };

  const resolution = resolveClaimVehicle({
    customerId: parsed.data.customer_id,
    vehicleId: parsed.data.vehicle_id,
    order,
    customerVehicleIds: customerOrderRows
      .map((row) => row.vehicle_id)
      .filter((id): id is string => Boolean(id))
  });
  if ("error" in resolution) return { error: resolution.error };

  const { data, error } = await supabase
    .from("post_sale_claims")
    .insert({
      dealer_id: dealerId,
      customer_id: parsed.data.customer_id,
      vehicle_id: resolution.vehicleId,
      sale_order_id: parsed.data.sale_order_id,
      claim_date: parsed.data.claim_date,
      category: parsed.data.category,
      priority: claimPriorityFor(parsed.data.priority, parsed.data.urgent_reason),
      urgent_reason: parsed.data.urgent_reason,
      assigned_to: parsed.data.assigned_to,
      description: parsed.data.description,
      created_by: userId
    })
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: error?.message ?? "No se pudo crear la reclamación" };

  await logAudit({
    action: "create",
    entity: "post_sale_claim",
    entityId: data.id,
    meta: {
      customer_id: parsed.data.customer_id,
      category: parsed.data.category,
      sale_order_id: parsed.data.sale_order_id,
      vehicle_id: resolution.vehicleId
    },
    dealerId
  });
  revalidatePath("/claims");
  revalidatePath(`/customers/${parsed.data.customer_id}`);
  redirect("/claims");
});

export const updateClaimStatusAction = withPermission("claims.status", async (formData, dealerId, userId): Promise<ActionResult> => {
  const parsed = updateClaimSchema.safeParse({
    claim_id: formText(formData, "claim_id"),
    status: formText(formData, "status"),
    priority: formText(formData, "priority"),
    urgent_reason: formText(formData, "urgent_reason"),
    assigned_to: formText(formData, "assigned_to"),
    resolution: formText(formData, "resolution")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: readError } = await supabase
    .from("post_sale_claims")
    .select("id, customer_id, category, status")
    .eq("id", parsed.data.claim_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (readError) return { error: "No se pudo leer la reclamación" };
  if (!existing) return { error: "No se encontró la reclamación" };

  // Aprobar o rechazar una garantía es del gerente general (dueño o administrador); la base lo impone también.
  if (
    existing.category === "warranty" && parsed.data.status !== existing.status &&
    (WARRANTY_DECISION_STATUSES as readonly string[]).includes(parsed.data.status)
  ) {
    const { data: actor } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
    if (!canDecideWarranty(actor?.role)) return { error: "Solo el dueño o el administrador aprueban o rechazan una garantía" };
  }

  const { data, error } = await supabase
    .from("post_sale_claims")
    .update({
      status: parsed.data.status,
      priority: claimPriorityFor(parsed.data.priority, parsed.data.urgent_reason),
      urgent_reason: parsed.data.urgent_reason,
      assigned_to: parsed.data.assigned_to,
      resolution: parsed.data.resolution || null,
      closed_at: parsed.data.status === "closed" ? new Date().toISOString() : null
    })
    .eq("id", parsed.data.claim_id)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: error?.message ?? "No se pudo actualizar la reclamación" };

  await logAudit({
    action: "update",
    entity: "post_sale_claim",
    entityId: parsed.data.claim_id,
    meta: { status: parsed.data.status, priority: claimPriorityFor(parsed.data.priority, parsed.data.urgent_reason), urgent_reason: parsed.data.urgent_reason, assigned_to: parsed.data.assigned_to, customer_id: existing.customer_id },
    dealerId
  });
  revalidatePath("/claims");
  revalidatePath(`/customers/${existing.customer_id}`);
  redirect("/claims");
});

// ---------------------------------------------------------------------------------------------
// Adjuntos (fotos y documentos) de una reclamación. La carga va directo al almacenamiento con una URL firmada
// para no pasar el archivo por la Server Action; el servidor valida los datos y la firma real del archivo.
// ---------------------------------------------------------------------------------------------
export interface ClaimAttachmentInput {
  fileName: string;
  contentType: string;
  size: number;
  description: string;
}
export interface ClaimAttachmentResult extends ActionResult {
  path?: string;
  token?: string;
}

function parseAttachmentInput(value: unknown): ClaimAttachmentInput | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (
    typeof input.fileName !== "string" || typeof input.contentType !== "string" ||
    typeof input.size !== "number" || !Number.isSafeInteger(input.size) || typeof input.description !== "string"
  ) return null;
  return { fileName: input.fileName, contentType: input.contentType, size: input.size, description: input.description };
}

async function claimWriterContext(): Promise<{ error: string } | { dealerId: string }> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };
  const supabase = await createSupabaseServerClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return { error: "Sin sesión" };
  const [{ data: profile }, { data: dealer }] = await Promise.all([
    supabase.from("profiles").select("role, is_active").eq("id", user.user.id).maybeSingle(),
    supabase.from("dealers").select("status, setup_completed_at").eq("id", dealerId).maybeSingle()
  ]);
  if (!dealer) return { error: "No se encontró el concesionario." };
  if (!profile?.is_active || dealer.status === "suspended") {
    return { error: "Tu usuario o el concesionario está inactivo. Contacta al administrador." };
  }
  if (dealer.setup_completed_at === null) {
    return {
      error: profile.role === "owner"
        ? "Completa la configuración inicial del concesionario antes de continuar."
        : "El concesionario está en configuración; el owner debe completarla."
    };
  }
  const permissions = await getPermissions();
  if (!["claims.create", "claims.status", "claims.followup"].some((key) => permissions.has(key as "claims.create"))) return { error: "Acceso denegado. No tienes permisos para este módulo." };
  return { dealerId };
}

async function removeUploadedAttachment(path: string): Promise<void> {
  try {
    await createSupabaseAdminClient().storage.from("claim-attachments").remove([path]);
  } catch {
    // La limpieza no debe ocultar el error que impidió adjuntar el archivo.
  }
}

export async function prepareClaimAttachmentUploadAction(claimId: string, inputValue: unknown): Promise<ClaimAttachmentResult> {
  const context = await claimWriterContext();
  if ("error" in context) return { error: context.error };
  if (!z.uuid().safeParse(claimId).success) return { error: "Reclamación inválida" };
  const input = parseAttachmentInput(inputValue);
  if (!input) return { error: "Datos del archivo inválidos" };
  const invalid = validateClaimAttachmentMetadata({ name: input.fileName, type: input.contentType, size: input.size });
  if (invalid) return { error: invalid };
  if (input.description.trim().length > 300) return { error: "La descripción no puede superar 300 caracteres" };

  const supabase = await createSupabaseServerClient();
  const { data: claim } = await supabase.from("post_sale_claims").select("id").eq("id", claimId).eq("dealer_id", context.dealerId).maybeSingle();
  if (!claim) return { error: "Reclamación no encontrada" };

  const path = claimAttachmentPath(context.dealerId, claimId, crypto.randomUUID(), input.fileName);
  const { data, error } = await supabase.storage.from("claim-attachments").createSignedUploadUrl(path);
  if (error || !data) return { error: "No se pudo preparar la carga del archivo" };
  return { path: data.path, token: data.token };
}

export async function completeClaimAttachmentUploadAction(claimId: string, inputValue: unknown): Promise<ActionResult> {
  const context = await claimWriterContext();
  if ("error" in context) return { error: context.error };
  if (!z.uuid().safeParse(claimId).success) return { error: "Reclamación inválida" };
  const input = parseAttachmentInput(inputValue);
  const path = inputValue && typeof inputValue === "object" ? (inputValue as Record<string, unknown>).path : null;
  if (!input || typeof path !== "string") return { error: "Datos del archivo inválidos" };
  const invalid = validateClaimAttachmentMetadata({ name: input.fileName, type: input.contentType, size: input.size });
  if (invalid) return { error: invalid };
  const description = input.description.trim();
  if (description.length > 300) return { error: "La descripción no puede superar 300 caracteres" };

  const prefix = `${context.dealerId}/${claimId}/`;
  const objectName = path.startsWith(prefix) ? path.slice(prefix.length) : "";
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}-.+$/i.test(objectName) ||
    !objectName.endsWith(`-${safeClaimFileName(input.fileName)}`)
  ) {
    return { error: "La ruta de carga no corresponde a esta reclamación" };
  }

  const supabase = await createSupabaseServerClient();
  const { data: already } = await supabase.from("post_sale_claim_attachments").select("id").eq("dealer_id", context.dealerId).eq("file_path", path).maybeSingle();
  if (already) return { error: "El archivo ya fue adjuntado" };

  const { data: fileData, error: downloadError } = await supabase.storage.from("claim-attachments").download(path);
  if (downloadError || !fileData) {
    await removeUploadedAttachment(path);
    return { error: "No se pudo leer el archivo cargado" };
  }
  if (fileData.size !== input.size || fileData.type !== input.contentType) {
    await removeUploadedAttachment(path);
    return { error: "El archivo cargado no coincide con sus datos" };
  }
  const fileError = validateClaimAttachment({
    name: input.fileName, type: fileData.type, size: fileData.size, bytes: new Uint8Array(await fileData.arrayBuffer())
  });
  if (fileError) {
    await removeUploadedAttachment(path);
    return { error: fileError };
  }

  const { data: attachment, error } = await supabase
    .from("post_sale_claim_attachments")
    .insert({
      dealer_id: context.dealerId,
      claim_id: claimId,
      file_path: path,
      file_name: input.fileName.slice(0, 255),
      content_type: fileData.type,
      size_bytes: fileData.size,
      description: description || null
    })
    .select("id")
    .single();
  if (error) {
    const { data: attached } = await supabase.from("post_sale_claim_attachments").select("id").eq("dealer_id", context.dealerId).eq("file_path", path).maybeSingle();
    if (!attached) await removeUploadedAttachment(path);
    return { error: error.message };
  }

  await logAudit({ action: "create", entity: "post_sale_claim_attachment", entityId: attachment.id, dealerId: context.dealerId, meta: { claim_id: claimId, file_name: input.fileName } });
  revalidatePath("/claims");
  return { success: "Archivo adjuntado" };
}
