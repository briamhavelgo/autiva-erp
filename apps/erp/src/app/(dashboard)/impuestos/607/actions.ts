"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import type { ActionResult } from "@/lib/use-toast-action";
import { z } from "zod";

const formText = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};

const validDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

function fileKind(file: File): { mime: string; extension: string } | null {
  const extension = file.name.split(".").at(-1)?.toLowerCase();
  const mimeByExtension: Record<string, string> = {
    pdf: "application/pdf",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png"
  };
  const mime = extension ? mimeByExtension[extension] : null;
  if (!mime) return null;

  return { mime, extension: extension === "jpeg" ? "jpg" : extension! };
}

async function verifyFileContent(file: File, mime: string): Promise<boolean> {
  const bytes = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  if (mime === "application/pdf") return new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
  if (mime === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/png") return [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
  return false;
}

export const recordSalesTax607ReportAction = withPermission("ncf.sales_report", async (formData, dealerId, userId): Promise<ActionResult> => {
  const reportId = formText(formData, "report_id");
  const prevalidationStatus = formText(formData, "prevalidation_status");
  const submissionStatus = formText(formData, "submission_status");
  const prevalidationNotes = formText(formData, "prevalidation_notes");
  const submissionNotes = formText(formData, "submission_notes");
  const ofvReference = formText(formData, "ofv_reference");
  const submittedDate = formText(formData, "submitted_at");
  const parsed = z.object({
    report_id: z.string().uuid(),
    prevalidation_status: z.enum(["pending", "passed", "failed"]),
    submission_status: z.enum(["not_submitted", "submitted", "rejected"]),
    prevalidation_notes: z.string().max(2000),
    submission_notes: z.string().max(2000),
    ofv_reference: z.string().max(200),
    submitted_at: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/)
  }).safeParse({
    report_id: reportId,
    prevalidation_status: prevalidationStatus,
    submission_status: submissionStatus,
    prevalidation_notes: prevalidationNotes,
    submission_notes: submissionNotes,
    ofv_reference: ofvReference,
    submitted_at: submittedDate
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos de presentación inválidos" };
  if (parsed.data.submission_status !== "not_submitted" && parsed.data.submitted_at && !validDate(parsed.data.submitted_at)) return { error: "La fecha de presentación no es válida" };

  const supabase = await createSupabaseServerClient();
  const { data: report } = await supabase.from("sales_tax_607_reports")
    .select("id, receipt_file_path")
    .eq("id", reportId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!report) return { error: "No se encontró el expediente 607" };

  let uploadedReceiptPath: string | null = null;
  const receiptValue = formData.get("receipt_file");
  if (receiptValue instanceof File && receiptValue.size > 0) {
    if (receiptValue.size > 10 * 1024 * 1024) return { error: "La constancia no puede superar 10 MB" };
    const file = fileKind(receiptValue);
    if (!file || !(await verifyFileContent(receiptValue, file.mime))) return { error: "Adjunta una constancia válida en PDF, JPG o PNG" };
    uploadedReceiptPath = `${dealerId}/607/${reportId}/receipt-${randomUUID()}.${file.extension}`;
    const { error } = await supabase.storage.from("tax-documents").upload(uploadedReceiptPath, receiptValue, { contentType: file.mime, upsert: false });
    if (error) return { error: "No se pudo guardar la constancia en el expediente privado" };
  }

  const now = new Date().toISOString();
  const submissionRecorded = parsed.data.submission_status !== "not_submitted";
  const update = {
    prevalidation_status: parsed.data.prevalidation_status,
    prevalidation_notes: parsed.data.prevalidation_notes || null,
    prevalidated_at: parsed.data.prevalidation_status === "pending" ? null : now,
    prevalidated_by: parsed.data.prevalidation_status === "pending" ? null : userId,
    submission_status: parsed.data.submission_status,
    ofv_reference: submissionRecorded ? parsed.data.ofv_reference || null : null,
    submission_notes: parsed.data.submission_notes || null,
    submitted_at: submissionRecorded ? (parsed.data.submitted_at ? `${parsed.data.submitted_at}T12:00:00.000Z` : now) : null,
    submitted_by: submissionRecorded ? userId : null,
    ...(uploadedReceiptPath ? { receipt_file_path: uploadedReceiptPath } : {}),
    updated_at: now
  };
  const adminSupabase = createSupabaseAdminClient();
  const { data: updated, error } = await adminSupabase.from("sales_tax_607_reports")
    .update(update)
    .eq("id", reportId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error || !updated) {
    if (uploadedReceiptPath) await adminSupabase.storage.from("tax-documents").remove([uploadedReceiptPath]);
    return { error: error?.message ?? "No se pudo actualizar el expediente 607" };
  }
  if (uploadedReceiptPath && report.receipt_file_path) await adminSupabase.storage.from("tax-documents").remove([report.receipt_file_path]);

  await logAudit({ action: "update", entity: "dgii_607_report", entityId: reportId, meta: { prevalidation_status: parsed.data.prevalidation_status, submission_status: parsed.data.submission_status, receipt_attached: Boolean(uploadedReceiptPath) }, dealerId });
  revalidatePath("/impuestos/607");
  return { success: "Expediente 607 actualizado" };
});
