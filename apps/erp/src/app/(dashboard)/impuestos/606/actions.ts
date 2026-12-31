"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient, encryptPii } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { getPermissions } from "@/lib/user-permissions";
import { validateDocument } from "@/lib/document-validation";
import { isValidDgiiNcf } from "@/lib/dgii-606";
import { manualSupplierDocumentNcfError } from "@/lib/manual-supplier-document";
import { resolvePaymentTerms } from "@/lib/expense-invoices";
import { supplierDocumentKind, supplierNoteFormError } from "@/lib/supplier-credit-note";
import { CHECK_NUMBER_REQUIRED_MESSAGE, QUICK_PAYMENT_METHODS, resolvePaymentSource, supplierPaymentErrorMessage } from "@/lib/supplier-payment";
import { isLooseUuid } from "@/lib/loose-uuid";
import type { ActionResult } from "@/lib/use-toast-action";
import { z } from "zod";

const formText = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};

const nullableUuid = (value: string) => !value || value === "__none" ? null : value;
const ncfValue = (value: string) => value.replace(/[\s-]/g, "").toUpperCase();
const validDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

function fileKind(file: File): { mime: string; extension: string } | null {
  const extension = file.name.split(".").at(-1)?.toLowerCase();
  const mimeByExtension: Record<string, string> = {
    pdf: "application/pdf",
    xml: "application/xml",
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
  if (mime === "application/xml" || mime === "text/xml") {
    const text = new TextDecoder().decode(bytes).replace(/^\uFEFF/, "").trimStart();
    return text.startsWith("<") && text.includes(">");
  }
  return false;
}

const documentSchema = z.object({
  supplier_id: z.string().uuid().nullable(),
  purchase_order_id: z.string().uuid().nullable(),
  supplier_name: z.string().trim().min(2, "Nombre del proveedor requerido").max(200),
  supplier_document_type: z.number().int().nullable(),
  supplier_document: z.string().nullable(),
  ncf: z.string().regex(/^[A-Z0-9]{11}$|^[A-Z0-9]{13}$|^[A-Z0-9]{19}$/, "NCF inválido"),
  modified_ncf: z.string().regex(/^$|^[A-Z0-9]{11}$|^[A-Z0-9]{13}$|^[A-Z0-9]{19}$/, "NCF modificado inválido"),
  issue_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de comprobante inválida"),
  expense_type: z.number().int().min(1).max(11),
  currency: z.enum(["DOP", "USD"]),
  exchange_rate: z.number().finite().positive(),
  amount_services: z.number().finite().nonnegative(),
  amount_goods: z.number().finite().nonnegative(),
  itbis_facturado: z.number().finite().nonnegative(),
  itbis_proportionality: z.number().finite().nonnegative(),
  itbis_to_cost: z.number().finite().nonnegative(),
  itbis_perceived: z.number().finite().nonnegative(),
  isr_perceived: z.number().finite().nonnegative(),
  isc: z.number().finite().nonnegative(),
  other_taxes: z.number().finite().nonnegative(),
  legal_tip: z.number().finite().nonnegative(),
  default_payment_form: z.number().int().min(1).max(7),
  ecf_status: z.enum(["not_applicable", "pending_review", "accepted", "rejected"]),
  ecf_track_id: z.string().trim().max(200)
});

export const createSupplierTaxDocumentAction = withPermission("ncf.supplier_tax_documents", async (formData, dealerId, userId): Promise<ActionResult> => {
  const ncf = ncfValue(formText(formData, "ncf"));
  const modifiedNcf = ncfValue(formText(formData, "modified_ncf"));
  const rawType = formText(formData, "supplier_document_type");
  const rawDocument = formText(formData, "supplier_document").replace(/\D/g, "");
  const toAmount = (name: string) => {
    const value = formText(formData, name);
    return value === "" ? 0 : Number(value);
  };
  const parsed = documentSchema.safeParse({
    supplier_id: nullableUuid(formText(formData, "supplier_id")),
    purchase_order_id: nullableUuid(formText(formData, "purchase_order_id")),
    supplier_name: formText(formData, "supplier_name"),
    supplier_document_type: rawType ? Number(rawType) : null,
    supplier_document: rawDocument || null,
    ncf,
    modified_ncf: modifiedNcf,
    issue_date: formText(formData, "issue_date"),
    expense_type: Number(formText(formData, "expense_type")),
    currency: formText(formData, "currency"),
    exchange_rate: toAmount("exchange_rate"),
    amount_services: toAmount("amount_services"),
    amount_goods: toAmount("amount_goods"),
    itbis_facturado: toAmount("itbis_facturado"),
    itbis_proportionality: toAmount("itbis_proportionality"),
    itbis_to_cost: toAmount("itbis_to_cost"),
    itbis_perceived: toAmount("itbis_perceived"),
    isr_perceived: toAmount("isr_perceived"),
    isc: toAmount("isc"),
    other_taxes: toAmount("other_taxes"),
    legal_tip: toAmount("legal_tip"),
    default_payment_form: Number(formText(formData, "default_payment_form")),
    ecf_status: ncf.startsWith("E") ? (formText(formData, "ecf_status") || "pending_review") : "not_applicable",
    ecf_track_id: formText(formData, "ecf_track_id")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos fiscales inválidos" };

  const document = parsed.data;
  if (!isValidDgiiNcf(ncf)) return { error: "NCF inválido" };
  if (modifiedNcf && !isValidDgiiNcf(modifiedNcf)) return { error: "NCF modificado inválido" };
  const noteError = supplierNoteFormError({ ncf, modifiedNcf, supplierId: document.supplier_id, purchaseOrderId: document.purchase_order_id });
  if (noteError) return { error: noteError };
  const isCreditNote = supplierDocumentKind(ncf) === "credit_note";
  if (!validDate(document.issue_date)) return { error: "La fecha del comprobante no es válida" };
  const manualNcfError = manualSupplierDocumentNcfError(ncf);
  if (manualNcfError) return { error: manualNcfError };
  if (!document.supplier_document_type || !document.supplier_document) return { error: "RNC o cédula del proveedor requerido" };
  const kind = document.supplier_document_type === 1 ? "rnc" : document.supplier_document_type === 2 ? "cedula" : null;
  if (!kind || !validateDocument(document.supplier_document, kind).verified) return { error: "RNC o cédula del proveedor inválido" };
  if (ncf.startsWith("E") && document.ecf_status === "not_applicable") return { error: "Verifica el estado del e-CF en DGII" };
  if (document.itbis_to_cost > document.itbis_facturado || document.itbis_proportionality > document.itbis_facturado) {
    return { error: "El desglose de ITBIS excede el ITBIS facturado" };
  }
  if (document.amount_goods + document.amount_services <= 0) return { error: "El monto de bienes y servicios debe ser mayor que cero" };
  if (document.currency === "DOP" && document.exchange_rate !== 1) return { error: "La tasa de cambio para DOP debe ser 1" };

  const supplierDocument = document.supplier_document;
  let supplierDocumentEnc: string | null = null;
  let supplierDocumentHash: string | null = null;
  try {
    if (supplierDocument) {
      const encrypted = encryptPii(supplierDocument);
      supplierDocumentEnc = encrypted.ciphertext;
      supplierDocumentHash = encrypted.hash;
    }
  } catch {
    return { error: "No se pudo proteger el documento del proveedor. Verifica la configuración PII_KEY." };
  }

  const fileValue = formData.get("source_file");
  if (!(fileValue instanceof File) || fileValue.size === 0 || fileValue.size > 10 * 1024 * 1024) {
    return { error: "Adjunta la factura en PDF, XML, JPG o PNG (máximo 10 MB)" };
  }
  const file = fileKind(fileValue);
  if (!file || !(await verifyFileContent(fileValue, file.mime))) return { error: "El archivo no coincide con su formato declarado" };
  if (ncf.startsWith("E") && file.mime !== "application/xml" && file.mime !== "text/xml") {
    return { error: "Para un e-CF debes adjuntar el XML original del proveedor" };
  }

  const supabase = await createSupabaseServerClient();
  if (document.supplier_id) {
    const { data: supplier } = await supabase.from("suppliers").select("id, rnc").eq("id", document.supplier_id).eq("dealer_id", dealerId).maybeSingle();
    if (!supplier) return { error: "El proveedor no pertenece a este concesionario" };
    const registeredDocument = supplier.rnc?.replace(/\D/g, "");
    if (registeredDocument && document.supplier_document && registeredDocument !== document.supplier_document) {
      return { error: "El RNC/cédula no coincide con el proveedor vinculado. Corrige la ficha o registra la factura sin vincularla." };
    }
  }
  if (document.purchase_order_id) {
    const { data: purchaseOrder } = await supabase.from("purchase_orders").select("id, supplier_id").eq("id", document.purchase_order_id).eq("dealer_id", dealerId).maybeSingle();
    if (!purchaseOrder) return { error: "La orden de compra no pertenece a este concesionario" };
    if (document.supplier_id && purchaseOrder.supplier_id && purchaseOrder.supplier_id !== document.supplier_id) {
      return { error: "El proveedor seleccionado no coincide con la orden de compra" };
    }
  }

  // Factura de gasto (Finanzas → Facturas de gasto): además del comprobante lleva la cuenta de gasto y la condición de pago,
  // y la base crea la cuenta por pagar enlazada en el mismo INSERT.
  // La nota de crédito no tiene condición de pago ni vencimiento: no crea cuenta por pagar.
  let expense: { accountId: string; paymentMode: "credit" | "cash" | null; dueDate: string | null } | null = null;
  let quickPayment: { form: number; method: string; bankAccountId: string | null; cashBoxId: string | null; reference: string | null } | null = null;
  if (formText(formData, "expense_mode") === "1") {
    if (!(await getPermissions()).has("finance.payables")) return { error: "No tienes permiso para registrar facturas de gasto" };
    if (document.purchase_order_id) return { error: "Las compras de vehículos con orden de compra se registran desde Impuestos → 606" };
    if (!document.supplier_id) return { error: "Elige o crea el proveedor: sin él no se puede pagar la factura" };
    const accountId = nullableUuid(formText(formData, "expense_account_id"));
    // Forma de UUID sin exigir versión/variante RFC: el catálogo del seed usa UUIDs determinísticos (H-01 QA 2026-12-16).
    if (!accountId || !isLooseUuid(accountId)) return { error: "Elige la cuenta de gasto" };
    const terms = isCreditNote
      ? { ok: true as const, paymentMode: null, dueDate: null }
      : resolvePaymentTerms(formText(formData, "payment_terms"), document.issue_date, formText(formData, "due_date"));
    if (!terms.ok) return { error: terms.error };
    const { data: account } = await supabase.from("accounting_accounts")
      .select("id, type, is_active, is_postable")
      .eq("id", accountId)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (!account || account.type !== "expense" || !account.is_active || !account.is_postable) {
      return { error: "La cuenta de gasto no es válida: elige una cuenta de gasto activa" };
    }
    expense = { accountId, paymentMode: terms.paymentMode, dueDate: terms.dueDate };

    // De contado: la factura se paga en el mismo paso, desde el banco o la caja elegidos.
    if (terms.paymentMode === "cash" && formText(formData, "pay_now") === "1") {
      const kind = QUICK_PAYMENT_METHODS.find((item) => item.value === formText(formData, "pay_method"));
      if (!kind) return { error: "Elige cómo se paga la factura de contado" };
      const source = resolvePaymentSource({
        paymentForm: kind.form,
        transferKind: kind.value === "check" ? "check" : "transfer",
        bankAccountId: nullableUuid(formText(formData, "pay_bank_account_id")),
        cashBoxId: nullableUuid(formText(formData, "pay_cash_box_id"))
      });
      if (!source.ok) return { error: source.error };
      const payReference = formText(formData, "pay_reference") || null;
      if (source.method === "check" && !payReference) return { error: CHECK_NUMBER_REQUIRED_MESSAGE };
      quickPayment = { form: kind.form, method: source.method, bankAccountId: source.bankAccountId, cashBoxId: source.cashBoxId, reference: payReference };
    }
  }
  if (!expense && !document.purchase_order_id) return { error: "Registra las facturas de gasto desde Finanzas → Gastos" };
  const note = expense ? formText(formData, "note") || null : null;
  if (note && note.length > 1000) return { error: "La descripción admite hasta 1000 caracteres" };
  const itbisRetained = Number(formText(formData, "invoice_itbis_retained") || 0);
  const isrRetained = Number(formText(formData, "invoice_isr_retained") || 0);
  const isrRetentionType = isrRetained > 0 ? Number(formText(formData, "invoice_isr_retention_type")) : null;
  if (![itbisRetained, isrRetained].every((amount) => Number.isFinite(amount) && amount >= 0 && /^\d+(?:\.\d{1,2})?$/.test(String(amount)))
    || (isrRetentionType !== null && (!Number.isInteger(isrRetentionType) || isrRetentionType < 1 || isrRetentionType > 9))) {
    return { error: "Introduce importes de retención válidos y selecciona el tipo de ISR si corresponde." };
  }

  const adminSupabase = createSupabaseAdminClient();
  const activeNcf = () => adminSupabase.from("supplier_tax_documents").select("id")
    .eq("dealer_id", dealerId).eq("record_status", "active").eq("ncf", ncf).limit(1);
  const duplicates = await Promise.all([
    document.supplier_id ? activeNcf().eq("supplier_id", document.supplier_id) : Promise.resolve(null),
    supplierDocumentHash ? activeNcf().eq("supplier_document_hash", supplierDocumentHash) : activeNcf().is("supplier_document_hash", null)
  ]);
  if (duplicates.some((result) => result?.error)) return { error: "No se pudo verificar si el NCF ya existe" };
  if (duplicates.some((result) => result?.data?.length)) return { error: "Ese NCF ya está registrado para este proveedor" };

  const id = randomUUID();
  const path = `${dealerId}/${id}/source.${file.extension}`;
  const { error: uploadError } = await supabase.storage.from("tax-documents").upload(path, fileValue, { contentType: file.mime, upsert: false });
  if (uploadError) return { error: `No se pudo guardar la factura soporte: ${uploadError.message}` };

  const supplierDocumentType = document.supplier_document_type;
  const { error } = await adminSupabase.from("supplier_tax_documents").insert({
    id,
    dealer_id: dealerId,
    supplier_id: document.supplier_id,
    purchase_order_id: document.purchase_order_id,
    supplier_name: document.supplier_name,
    supplier_document_type: supplierDocumentType,
    supplier_document_enc: supplierDocumentEnc,
    supplier_document_hash: supplierDocumentHash,
    ncf,
    note,
    invoice_itbis_retained: itbisRetained,
    invoice_isr_retained: isrRetained,
    invoice_isr_retention_type: isrRetentionType,
    modified_ncf: modifiedNcf || null,
    issue_date: document.issue_date,
    expense_type: document.expense_type,
    currency: document.currency,
    exchange_rate: document.exchange_rate,
    amount_services: document.amount_services,
    amount_goods: document.amount_goods,
    itbis_facturado: document.itbis_facturado,
    itbis_proportionality: document.itbis_proportionality,
    itbis_to_cost: document.itbis_to_cost,
    itbis_perceived: 0,
    isr_perceived: 0,
    isc: document.isc,
    other_taxes: document.other_taxes,
    legal_tip: document.legal_tip,
    default_payment_form: document.default_payment_form,
    ecf_status: document.ecf_status,
    ecf_track_id: document.ecf_track_id || null,
    source_file_path: path,
    source_mime: file.mime,
    created_by: userId,
    ...(expense ? { expense_account_id: expense.accountId, due_date: expense.dueDate, payment_mode: expense.paymentMode } : {})
  });
  if (error) {
    const { error: cleanupError } = await adminSupabase.storage.from("tax-documents").remove([path]);
    if (cleanupError) return { error: `No se guardó el registro (${error.message}) y no se pudo limpiar el archivo temporal (${cleanupError.message}).` };
    return { error: error.code === "23505" ? "Ese NCF ya está registrado para este proveedor" : error.message };
  }

  await logAudit({
    action: "create",
    entity: "supplier_tax_document",
    entityId: id,
    meta: expense ? { expense_account_id: expense.accountId, payment_mode: expense.paymentMode, due_date: expense.dueDate } : undefined,
    dealerId
  });
  revalidatePath("/impuestos/606");
  if (expense) {
    revalidatePath("/finance");
    revalidatePath("/finance/expenses");
  }
  if (expense && quickPayment) {
    const { data: payable } = await adminSupabase
      .from("payables")
      .select("id, amount")
      .eq("supplier_tax_document_id", id)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (!payable) return { success: "Factura de gasto registrada, pero no se encontró su cuenta por pagar para pagarla. Págala desde Por pagar." };
    const paymentId = randomUUID();
    const { error: paymentError } = await adminSupabase.rpc("record_supplier_payable_payment", {
      p_dealer_id: dealerId,
      p_actor_id: userId,
      p_payment_id: paymentId,
      p_payable_id: payable.id,
      p_amount: Number(payable.amount),
      p_payment_date: document.issue_date,
      p_method: quickPayment.method,
      p_note: `Pago de contado de la factura ${ncf}`,
      p_document_id: id,
      p_payment_form: quickPayment.form,
      p_exchange_rate: document.exchange_rate,
      p_itbis_retained: 0,
      p_isr_retention_type: null,
      p_isr_retained: 0,
      p_cash_box_id: quickPayment.cashBoxId,
      p_bank_account_id: quickPayment.bankAccountId,
      p_reference: quickPayment.reference
    });
    if (paymentError) {
      return { success: `Factura de gasto registrada, pero el pago falló: ${supplierPaymentErrorMessage(paymentError, { checkNumber: quickPayment.method === "check" ? quickPayment.reference : null })}. Págala desde Por pagar.` };
    }
    await logAudit({ action: "create", entity: "supplier_payable_payment", entityId: paymentId, meta: { payable_id: payable.id, document_id: id, amount: Number(payable.amount), method: quickPayment.method, from: "expense_cash" }, dealerId });
    return { success: "Factura de gasto registrada y pagada" };
  }
  if (isCreditNote) return { success: "Nota de crédito registrada: queda como crédito a favor del proveedor. Aplícala desde Finanzas → Por pagar" };
  return { success: expense ? "Factura de gasto registrada" : "Factura de proveedor registrada" };
});

export const voidSupplierTaxDocumentAction = withPermission("ncf.supplier_tax_documents", async (formData, dealerId, userId): Promise<ActionResult> => {
  const id = formText(formData, "document_id");
  const reason = formText(formData, "reason");
  if (!z.string().uuid().safeParse(id).success || reason.length < 5) return { error: "Indica una razón de anulación de al menos 5 caracteres" };

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("void_supplier_tax_document", {
    p_id: id,
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_reason: reason
  });
  if (error) return { error: error.message };
  revalidatePath("/impuestos/606");
  return { success: "Registro fiscal anulado; se conserva para auditoría" };
});

const ecfStatusSchema = z.enum(["pending_review", "accepted", "rejected"]);

export const updateSupplierEcfStatusAction = withPermission("ncf.supplier_tax_documents", async (formData, dealerId, userId): Promise<ActionResult> => {
  const id = formText(formData, "document_id");
  const status = ecfStatusSchema.safeParse(formText(formData, "ecf_status"));
  const trackId = formText(formData, "ecf_track_id");
  if (!z.string().uuid().safeParse(id).success) return { error: "Documento inválido" };
  if (!status.success) return { error: "Selecciona un estado de e-CF válido" };
  if (trackId.length > 200) return { error: "El TrackID no puede exceder 200 caracteres" };

  const supabase = await createSupabaseServerClient();
  const { data: current, error: readError } = await supabase.from("supplier_tax_documents")
    .select("id, ncf, ecf_status, ecf_track_id, record_status")
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!current || current.record_status !== "active") return { error: "El documento no existe o está anulado" };
  if (!current.ncf.startsWith("E")) return { error: "El estado de e-CF solo aplica a comprobantes electrónicos (serie E)" };
  if (current.ecf_status === status.data && (!trackId || trackId === current.ecf_track_id)) return { success: "El estado del e-CF ya estaba actualizado" };

  const { data: updated, error } = await supabase.rpc("update_supplier_tax_document_ecf_status", {
    p_document_id: id,
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_expected_status: current.ecf_status,
    p_expected_track_id: current.ecf_track_id,
    p_status: status.data,
    p_track_id: trackId || null
  });
  if (error) return { error: error.message };
  if (!updated) return { error: "El documento cambió mientras se procesaba; recarga la lista." };
  revalidatePath("/impuestos/606");
  return { success: "Estado del e-CF registrado manualmente" };
});

export const voidSupplierTaxPaymentAction = withPermission("ncf.supplier_tax_documents", async (formData, dealerId, userId): Promise<ActionResult> => {
  const id = formText(formData, "payment_id");
  const reason = formText(formData, "reason");
  if (!z.string().uuid().safeParse(id).success || reason.length < 5) return { error: "Indica una razón de anulación de al menos 5 caracteres" };

  const supabase = await createSupabaseServerClient();
  const { data: payment } = await supabase.from("supplier_tax_document_payments")
    .select("id, payment_id, record_status")
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!payment || payment.record_status !== "active") return { error: "El pago no existe o ya fue anulado" };

  const adminSupabase = createSupabaseAdminClient();
  if (payment.payment_id) {
    const { error } = await adminSupabase.rpc("void_supplier_payable_payment", {
      p_dealer_id: dealerId,
      p_actor_id: userId,
      p_payment_id: payment.payment_id,
      p_reason: reason
    });
    if (error) return { error: error.message };
  } else {
    const { data: voided, error } = await adminSupabase.from("supplier_tax_document_payments").update({
      record_status: "voided", void_reason: reason, voided_at: new Date().toISOString(), voided_by: userId
    }).eq("id", id).eq("dealer_id", dealerId).eq("record_status", "active").select("id").maybeSingle();
    if (error) return { error: error.message };
    if (!voided) return { error: "El pago cambió mientras se procesaba la anulación; recarga la lista." };
  }

  await logAudit({ action: "status_change", entity: "supplier_tax_document_payment", entityId: id, meta: { record_status: "voided", reason }, dealerId });
  revalidatePath("/impuestos/606");
  revalidatePath("/finance");
  return { success: "Pago anulado; se conserva para auditoría" };
});

export const recordSupplierTax606ReportAction = withPermission("ncf.supplier_tax_documents", async (formData, dealerId, userId): Promise<ActionResult> => {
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
  const { data: report } = await supabase.from("supplier_tax_606_reports")
    .select("id, receipt_file_path")
    .eq("id", reportId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!report) return { error: "No se encontró el expediente 606" };

  let uploadedReceiptPath: string | null = null;
  const receiptValue = formData.get("receipt_file");
  if (receiptValue instanceof File && receiptValue.size > 0) {
    if (receiptValue.size > 10 * 1024 * 1024) return { error: "La constancia no puede superar 10 MB" };
    const file = fileKind(receiptValue);
    if (!file || file.mime === "application/xml" || !(await verifyFileContent(receiptValue, file.mime))) return { error: "Adjunta una constancia válida en PDF, JPG o PNG" };
    uploadedReceiptPath = `${dealerId}/606/${reportId}/receipt-${randomUUID()}.${file.extension}`;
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
  const { data: updated, error } = await adminSupabase.from("supplier_tax_606_reports")
    .update(update)
    .eq("id", reportId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error || !updated) {
    if (uploadedReceiptPath) await adminSupabase.storage.from("tax-documents").remove([uploadedReceiptPath]);
    return { error: error?.message ?? "No se pudo actualizar el expediente 606" };
  }
  if (uploadedReceiptPath && report.receipt_file_path) await adminSupabase.storage.from("tax-documents").remove([report.receipt_file_path]);

  await logAudit({ action: "update", entity: "dgii_606_report", entityId: reportId, meta: { prevalidation_status: parsed.data.prevalidation_status, submission_status: parsed.data.submission_status, receipt_attached: Boolean(uploadedReceiptPath) }, dealerId });
  revalidatePath("/impuestos/606");
  return { success: "Expediente 606 actualizado" };
});
