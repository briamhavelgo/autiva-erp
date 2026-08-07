"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient, type Currency } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";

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

export const createSaleOrderAction = withPermission("sales", async (formData: FormData, dealerId: string) => {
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
});

export const confirmSaleOrderAction = withPermission("sales", async (formData: FormData, dealerId: string) => {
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
});

export const cancelSaleOrderAction = withPermission("sales", async (formData: FormData, dealerId: string) => {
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
});

function annuityPayment(principal: number, annualRatePct: number, months: number): number {
  if (months <= 0) return 0;
  const r = annualRatePct / 100 / 12;
  if (r === 0) return principal / months;
  return (principal * r) / (1 - Math.pow(1 + r, -months));
}

export const emitInvoiceAction = withPermission("sales", async (formData: FormData, dealerId: string) => {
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

  const payload: any = {
    customer_name: order.customers?.full_name ?? "Consumidor Final",
    customer_id_hash: order.customers?.is_company ? order.customers.full_name : null,
    subtotal,
    itbis,
    total,
    line_description: `Vehículo ${order.vehicles?.make} ${order.vehicles?.model} ${order.vehicles?.year} · VIN ${order.vehicles?.vin}`,
    has_financing: false,
    has_commission: false
  };

  // Financiamiento
  if (Number(order.financed_amount) > 0 && Number(order.term_months) > 0) {
    const principal = Number(order.financed_amount);
    const months = Number(order.term_months);
    const payment = annuityPayment(principal, Number(order.interest_rate), months);
    const totalFinanced = Math.round(payment * months * 100) / 100;

    payload.has_financing = true;
    payload.financing = {
      description: `Financiamiento ${order.order_no}`,
      principal,
      interest: Math.round((totalFinanced - principal) * 100) / 100,
      total: totalFinanced,
      months,
      start_date: new Date().toISOString().slice(0, 10),
      next_due_date: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
    };

    payload.amortizations = Array.from({ length: months }, (_, i) => {
      return {
        due_date: new Date(Date.now() + (i + 1) * 30 * 86400000).toISOString().slice(0, 10),
        amount: Math.round(payment * 100) / 100
      };
    });
  }

  // Comision
  if (order.salesperson_id) {
    const { data: commission } = await supabase.from("commissions").select("id").eq("sale_order_id", order.id).maybeSingle();
    if (!commission) {
      const rate = 2;
      payload.has_commission = true;
      payload.commission = {
        rate,
        amount: Math.round((total * rate) / 100 * 100) / 100
      };
    }
  }

  const { data: rpcData, error: rpcError } = await supabase.rpc("emit_invoice_transaction", {
    p_order_id: order.id,
    p_dealer_id: dealerId,
    p_payload: payload
  });
  if (rpcError) return { error: `Facturación falló: ${rpcError.message}` };

  await logAudit({ action: "ncf", entity: "invoice", entityId: rpcData.invoice_id, meta: { ncf: rpcData.ncf }, dealerId });
  revalidatePath(`/sales/${orderId}`);
  revalidatePath("/sales");
  revalidatePath("/ncf");
  revalidatePath("/accounts");
  return { success: `Factura emitida con NCF ${rpcData.ncf}` };
});

export const deliverSaleOrderAction = withPermission("sales", async (formData: FormData, dealerId: string) => {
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
});
