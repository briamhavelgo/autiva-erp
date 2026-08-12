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
  email: z.string().trim().email("Correo electrónico inválido"),
  theme_color: z.enum(["sky", "emerald", "violet", "amber", "indigo", "rose"]).optional()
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
    email: formData.get("email"),
    theme_color: formData.get("theme_color") || undefined
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos del emisor inválidos" };

  const supabase = await createSupabaseServerClient();
  let logoUrl: string | undefined = undefined;

  const logoFile = formData.get("logo") as File | null;
  if (logoFile && logoFile.size > 0) {
    const cleanFileName = logoFile.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const storagePath = `${dealerId}/logos/${Date.now()}-${cleanFileName}`;
    const { error: uploadError } = await supabase.storage
      .from("documents")
      .upload(storagePath, logoFile, { contentType: logoFile.type, upsert: true });

    if (!uploadError) {
      const { data: publicUrlData } = supabase.storage.from("documents").getPublicUrl(storagePath);
      logoUrl = publicUrlData.publicUrl;
    } else {
      return { error: `Error subiendo logo: ${uploadError.message}` };
    }
  }

  const updateData: Record<string, unknown> = {
    name: parsed.data.name,
    legal_name: parsed.data.legal_name,
    issuer_document_type: parsed.data.document_type,
    issuer_document: parsed.data.document,
    rnc: parsed.data.document_type === "rnc" ? parsed.data.document : null,
    address: parsed.data.address,
    phone: parsed.data.phone,
    email: parsed.data.email
  };

  if (logoUrl !== undefined) updateData.logo_url = logoUrl;
  if (parsed.data.theme_color) updateData.theme_color = parsed.data.theme_color;

  const { error } = await supabase
    .from("dealers")
    .update(updateData)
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
  revalidatePath("/");
  return { success: "Datos del emisor y personalización actualizados" };
});
