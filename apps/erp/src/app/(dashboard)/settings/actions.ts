"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { validateDocument, type DocumentKind } from "@/lib/document-validation";
import { withPermission } from "@/lib/server-action";

const issuerSchema = z.object({
  name: z.string().trim().min(2, "Nombre comercial requerido"),
  legal_name: z.string().trim().min(2, "Razón social requerida"),
  document_type: z.enum(["rnc", "cedula"]),
  document: z.string().trim().transform((value) => value.replace(/\D/g, "")),
  address: z.string().trim().min(5, "Dirección requerida"),
  phone: z.string().trim().refine((value) => value.split(" / ").every((phone) => phone.length >= 7), "Teléfono inválido").transform((value) => value.split(" / ").map((phone) => phone.replace(/\D/g, "")).join(" / ")),
  email: z.string().trim().email("Correo electrónico inválido")
}).superRefine((value, ctx) => {
  if (!validateDocument(value.document, value.document_type as DocumentKind).verified) {
    ctx.addIssue({ code: "custom", path: ["document"], message: value.document_type === "rnc" ? "RNC inválido" : "Cédula inválida" });
  }
});

export const updateIssuerAction = withPermission("settings", async (formData: FormData, dealerId: string, userId: string) => {
  const phones = formData.getAll("phone").map((value) => String(value).replace(/\D/g, "")).filter(Boolean);
  const parsed = issuerSchema.safeParse({
    name: formData.get("name"),
    legal_name: formData.get("legal_name"),
    document_type: formData.get("document_type"),
    document: formData.get("document"),
    address: formData.get("address"),
    phone: phones.join(" / "),
    email: formData.get("email")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos del emisor inválidos" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("dealers")
    .update({
      name: parsed.data.name,
      legal_name: parsed.data.legal_name,
      issuer_document_type: parsed.data.document_type,
      issuer_document: parsed.data.document,
      rnc: parsed.data.document_type === "rnc" ? parsed.data.document : null,
      address: parsed.data.address,
      phone: parsed.data.phone,
      email: parsed.data.email
    })
    .eq("id", dealerId);
  if (error) return { error: error.message };

  await logAudit({
    action: "update",
    entity: "dealer_issuer",
    entityId: dealerId,
    meta: { fields: Object.keys(parsed.data) },
    dealerId,
    actorId: userId
  });
  revalidatePath("/settings");
  revalidatePath("/invoices/[id]", "page");
  return { success: "Datos del emisor actualizados" };
});
