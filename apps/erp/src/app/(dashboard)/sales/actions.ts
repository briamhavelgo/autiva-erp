"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient, type Currency } from "@eltanque/database";
import { currentDealerId, logAudit } from "@eltanque/auth";

export interface ActionResult {
  error?: string;
  success?: string;
}

function toNull<T>(v: T | undefined): T | null {
  return v === undefined || v === "" ? null : v;
}

const orderSchema = z.object({
  customer_id: z.string().min(1, "Cliente requerido"),
  vehicle_id: z.string().min(1, "Vehículo requerido"),
  sale_price: z.coerce.number().min(1, "Precio de venta inválido"),
  sale_currency: z.enum(["DOP", "USD"]).default("DOP"),
  down_payment: z.coerce.number().min(0).default(0),
  financed_amount: z.coerce.number().min(0).default(0),
  term_months: z.coerce.number().int().min(0).default(0),
  interest_rate: z.coerce.number().min(0).default(0),
  salesperson_id: z.string().optional(),
  sale_date: z.string().optional()
});

async function nextOrderNo(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, dealerId: string): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const { count } = await supabase.from("sale_orders").select("*", { count: "exact", head: true }).eq("dealer_id", dealerId);
    const no = `OV-${String((count ?? 0) + 1).padStart(5, "0")}`;
    const { data: existing } = await supabase.from("sale_orders").select("id").eq("order_no", no).maybeSingle();
    if (!existing) return no;
  }
  return `OV-${Date.now().toString().slice(-6)}`;
}

export async function createSaleOrderAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const parsed = orderSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const d = parsed.data;
  const supabase = await createSupabaseServerClient();

  // Validar que el vehículo siga disponible.
  const { data: vehicle } = await supabase.from("vehicles").select("id, status").eq("id", d.vehicle_id).maybeSingle();
  if (!vehicle) return { error: "Vehículo no encontrado" };
  if (vehicle.status !== "available" && vehicle.status !== "in_stock" && vehicle.status !== "reserved") {
    return { error: "El vehículo no está disponible para venta" };
  }

  const orderNo = await nextOrderNo(supabase, dealerId);
  const { data, error } = await supabase
    .from("sale_orders")
    .insert({
      dealer_id: dealerId,
      order_no: orderNo,
      customer_id: d.customer_id,
      vehicle_id: d.vehicle_id,
      status: "draft",
      sale_price: d.sale_price,
      sale_currency: d.sale_currency as Currency,
      down_payment: d.down_payment,
      financed_amount: d.financed_amount,
      term_months: d.term_months,
      interest_rate: d.interest_rate,
      salesperson_id: toNull(d.salesperson_id),
      sale_date: d.sale_date || new Date().toISOString().slice(0, 10)
    })
    .select("id")
    .single();

  if (error) return { error: error.message };
  await supabase.from("vehicles").update({ status: "reserved" }).eq("id", d.vehicle_id);
  await logAudit({ action: "create", entity: "sale_order", entityId: data.id, dealerId });
  revalidatePath("/sales");
  revalidatePath("/inventory");
  redirect(`/sales/${data.id}`);
}

export async function confirmSaleOrderAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const orderId = String(formData.get("order_id"));
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("sale_orders")
    .update({ status: "confirmed" })
    .eq("id", orderId)
    .eq("dealer_id", dealerId);
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "sale_order", entityId: orderId, meta: { to: "confirmed" }, dealerId });
  revalidatePath(`/sales/${orderId}`);
  revalidatePath("/sales");
  return { success: "Orden confirmada" };
}

export async function cancelSaleOrderAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const orderId = String(formData.get("order_id"));
  const supabase = await createSupabaseServerClient();
  const { data: order } = await supabase.from("sale_orders").select("vehicle_id, status").eq("id", orderId).single();
  if (!order) return { error: "Orden no encontrada" };
  if (order.status === "invoiced" || order.status === "delivered") return { error: "No se puede cancelar una orden facturada" };

  const { error } = await supabase.from("sale_orders").update({ status: "cancelled" }).eq("id", orderId).eq("dealer_id", dealerId);
  if (error) return { error: error.message };
  if (order.vehicle_id) {
    await supabase.from("vehicles").update({ status: "available" }).eq("id", order.vehicle_id);
  }
  await logAudit({ action: "update", entity: "sale_order", entityId: orderId, meta: { to: "cancelled" }, dealerId });
  revalidatePath(`/sales/${orderId}`);
  revalidatePath("/sales");
  return { success: "Orden cancelada" };
}

function annuityPayment(principal: number, annualRatePct: number, months: number): number {
  if (months <= 0) return 0;
  const r = annualRatePct / 100 / 12;
  if (r === 0) return principal / months;
  return (principal * r) / (1 - Math.pow(1 + r, -months));
}

export async function emitInvoiceAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const orderId = String(formData.get("order_id"));
  const supabase = await createSupabaseServerClient();

  const { data: order, error: orderError } = await supabase
    .from("sale_orders")
    .select("*, customers!sale_orders_customer_id_fkey(full_name, is_company), vehicles!sale_orders_vehicle_id_fkey(make, model, year, vin)")
    .eq("id", orderId)
    .maybeSingle();
  if (orderError) return { error: orderError.message };
  if (!order) return { error: "Orden no encontrada" };
  if (order.status !== "confirmed" && order.status !== "draft") return { error: "La orden debe estar confirmada para facturar" };

  const total = Number(order.sale_price);
  const subtotal = Math.round((total / 1.18) * 100) / 100;
  const itbis = Math.round((total - subtotal) * 100) / 100;

  const { data: ncf, error: ncfError } = await supabase.rpc("next_ncf", {
    p_dealer: dealerId,
    p_type: "B01"
  });
  if (ncfError) return { error: `NCF: ${ncfError.message}` };

  const invoiceNo = `F-${ncf}`;
  const { data: invoice, error: invError } = await supabase
    .from("invoices")
    .insert({
      dealer_id: dealerId,
      invoice_no: invoiceNo,
      order_id: order.id,
      ncf_type: "B01",
      ncf,
      customer_id: order.customer_id,
      customer_name: order.customers?.full_name ?? "Consumidor Final",
      customer_id_hash: order.customers?.is_company ? order.customers.full_name : null,
      subtotal,
      itbis,
      total,
      currency: order.sale_currency
    })
    .select("id")
    .single();
  if (invError) return { error: `Factura: ${invError.message}` };

  const { error: lineError } = await supabase.from("invoice_lines").insert({
    dealer_id: dealerId,
    invoice_id: invoice.id,
    description: `Vehículo ${order.vehicles?.make} ${order.vehicles?.model} ${order.vehicles?.year} · VIN ${order.vehicles?.vin}`,
    qty: 1,
    unit_price: subtotal,
    amount: subtotal,
    itbis
  });
  if (lineError) return { error: `Línea: ${lineError.message}` };

  const { error: updError } = await supabase
    .from("sale_orders")
    .update({ status: "invoiced", contract_id: null })
    .eq("id", order.id);
  if (updError) return { error: updError.message };

  if (order.vehicle_id) {
    await supabase.from("vehicles").update({ status: "sold" }).eq("id", order.vehicle_id);
  }

  // Financiamiento interno: crear cuenta por cobrar + amortizaciones.
  if (Number(order.financed_amount) > 0 && Number(order.term_months) > 0) {
    const principal = Number(order.financed_amount);
    const months = Number(order.term_months);
    const payment = annuityPayment(principal, Number(order.interest_rate), months);
    const totalFinanced = Math.round(payment * months * 100) / 100;

    const { data: receivable, error: recvError } = await supabase
      .from("receivables")
      .insert({
        dealer_id: dealerId,
        sale_order_id: order.id,
        customer_id: order.customer_id,
        description: `Financiamiento ${order.order_no}`,
        principal,
        interest: Math.round((totalFinanced - principal) * 100) / 100,
        total: totalFinanced,
        currency: order.sale_currency,
        term_months: months,
        start_date: new Date().toISOString().slice(0, 10),
        next_due_date: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
      })
      .select("id")
      .single();
    if (recvError) return { error: `CxC: ${recvError.message}` };

    const rows = Array.from({ length: months }, (_, i) => {
      const due = new Date(Date.now() + (i + 1) * 30 * 86400000).toISOString().slice(0, 10);
      return {
        dealer_id: dealerId,
        receivable_id: receivable.id,
        due_date: due,
        amount: Math.round(payment * 100) / 100,
        currency: order.sale_currency,
        status: "pending"
      };
    });
    await supabase.from("amortizations").insert(rows);
  }

  // Comisión de vendedor.
  if (order.salesperson_id) {
    const { data: commission, error: commError } = await supabase.from("commissions").select("id").eq("sale_order_id", order.id).maybeSingle();
    if (!commission && !commError) {
      const rate = 2;
      await supabase.from("commissions").insert({
        dealer_id: dealerId,
        sale_order_id: order.id,
        salesperson_id: order.salesperson_id,
        rate,
        amount: Math.round((total * rate) / 100 * 100) / 100,
        currency: order.sale_currency,
        status: "pending"
      });
    }
  }

  await logAudit({ action: "ncf", entity: "invoice", entityId: invoice.id, meta: { ncf }, dealerId });
  revalidatePath(`/sales/${orderId}`);
  revalidatePath("/sales");
  revalidatePath("/ncf");
  revalidatePath("/accounts");
  return { success: `Factura emitida con NCF ${ncf}` };
}

export async function deliverSaleOrderAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const orderId = String(formData.get("order_id"));
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("sale_orders")
    .update({ status: "delivered", delivery_date: new Date().toISOString().slice(0, 10) })
    .eq("id", orderId)
    .eq("dealer_id", dealerId);
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "sale_order", entityId: orderId, meta: { to: "delivered" }, dealerId });
  revalidatePath(`/sales/${orderId}`);
  return { success: "Entrega registrada" };
}
