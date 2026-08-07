import { notFound } from "next/navigation";
import { requireActiveDealer } from "@eltanque/auth";
import { createSupabaseServerClient, decryptPii, piiHash } from "@eltanque/database";
import { Button } from "@eltanque/ui/components";
import { fmtMoney, fmtDate } from "@/lib/format";

export const metadata = { title: "Contrato de compraventa" };

function contractHtml(input: {
  dealer: { name: string; legal_name: string | null; rnc: string | null; address: string | null };
  orderNo: string;
  date: string;
  customer: { full_name: string; cedula: string | null; rnc: string | null; address: string | null; phone: string | null };
  vehicle: { make: string; model: string; year: number | null; vin: string; stock_no: string; color: string | null; mileage: number };
  price: string;
  currency: string;
  downPayment: string;
  financed: string;
  term: number;
  rate: number;
  salesperson: string | null;
}) {
  const buyerId = input.customer.cedula ? `Cédula No. ${input.customer.cedula}` : input.customer.rnc ? `RNC No. ${input.customer.rnc}` : "";
  return `
<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8" /><title>Contrato ${input.orderNo}</title></head>
<body style="font-family: Georgia, serif; line-height: 1.6; color: #111; max-width: 760px; margin: 40px auto; padding: 0 24px;">
  <div style="text-align: center; border-bottom: 2px solid #111; padding-bottom: 12px;">
    <h1 style="margin: 0; font-size: 22px;">${input.dealer.name}</h1>
    <p style="margin: 4px 0;">${input.dealer.legal_name ?? ""} · RNC ${input.dealer.rnc ?? "-"}</p>
    <p style="margin: 4px 0;">${input.dealer.address ?? ""}</p>
  </div>
  <h2 style="text-align: center; font-size: 18px; margin-top: 24px;">CONTRATO DE COMPRAVENTA DE VEHÍCULO</h2>
  <p style="text-align: center;">Orden No. ${input.orderNo} · ${input.date}</p>

  <p>Entre <b>${input.dealer.name}</b>, en lo adelante "EL VENDEDOR", y <b>${input.customer.full_name}</b>, ${buyerId}, en lo adelante "EL COMPRADOR", se celebra el presente contrato:</p>

  <h3 style="font-size: 15px;">PRIMERO — OBJETO</h3>
  <p>El VENDEDOR vende al COMPRADOR el siguiente vehículo:</p>
  <ul>
    <li>Marca/Modelo: <b>${input.vehicle.make} ${input.vehicle.model} ${input.vehicle.year ?? ""}</b></li>
    <li>VIN: <b>${input.vehicle.vin}</b> · Stock: ${input.vehicle.stock_no}</li>
    <li>Color: ${input.vehicle.color ?? "-"} · Millaje: ${input.vehicle.mileage.toLocaleString("es-DO")} km</li>
  </ul>

  <h3 style="font-size: 15px;">SEGUNDO — PRECIO Y FORMA DE PAGO</h3>
  <p>El precio de venta es de <b>${input.price}</b> (${input.currency}), pagadero de la siguiente forma:</p>
  <ul>
    <li>Cuota inicial: ${input.downPayment}</li>
    <li>Monto financiado: ${input.financed}</li>
    <li>Plazo: ${input.term} meses · Tasa anual: ${input.rate}%</li>
  </ul>

  <h3 style="font-size: 15px;">TERCERO — ENTREGA</h3>
  <p>El VENDEDOR entregará el vehículo libre de gravámenes, en el estado en que se encuentra, en la fecha acordada. El COMPRADOR declara haber inspeccionado el vehículo y acepta su estado.</p>

  <h3 style="font-size: 15px;">CUARTO — ACEPTACIÓN</h3>
  <p>Las partes aceptan el presente contrato en todas sus partes.</p>

  <div style="margin-top: 56px; display: flex; justify-content: space-between;">
    <div style="text-align: center; width: 45%;">
      <div style="border-top: 1px solid #111; padding-top: 8px;">EL VENDEDOR</div>
      <p style="margin: 4px 0;">${input.salesperson ?? ""}</p>
    </div>
    <div style="text-align: center; width: 45%;">
      <div style="border-top: 1px solid #111; padding-top: 8px;">EL COMPRADOR</div>
      <p style="margin: 4px 0;">${input.customer.full_name}</p>
    </div>
  </div>
</body>
</html>`;
}

export default async function ContractPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: order } = await supabase
    .from("sale_orders")
    .select("*, customers(*), vehicles(*), profiles!sale_orders_salesperson_id_fkey(full_name)")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) notFound();

  const dealerId = session.profile.dealer_id!;
  const { data: dealer } = await supabase.from("dealers").select("name, legal_name, rnc, address").eq("id", dealerId).maybeSingle();
  if (!dealer) notFound();

  let cedula: string | null = null;
  let rnc: string | null = null;
  try {
    if (order.customers?.cedula_enc) cedula = decryptPii(order.customers.cedula_enc);
    if (order.customers?.rnc_enc) rnc = decryptPii(order.customers.rnc_enc);
  } catch {
    cedula = null;
  }

  const html = contractHtml({
    dealer,
    orderNo: order.order_no,
    date: fmtDate(order.sale_date),
    customer: {
      full_name: order.customers?.full_name ?? "—",
      cedula,
      rnc,
      address: order.customers?.address ?? null,
      phone: order.customers?.phone ?? null
    },
    vehicle: {
      make: order.vehicles?.make ?? "",
      model: order.vehicles?.model ?? "",
      year: order.vehicles?.year ?? null,
      vin: order.vehicles?.vin ?? "",
      stock_no: order.vehicles?.stock_no ?? "",
      color: order.vehicles?.color ?? null,
      mileage: order.vehicles?.mileage ?? 0
    },
    price: fmtMoney(order.sale_price, order.sale_currency),
    currency: order.sale_currency,
    downPayment: fmtMoney(order.down_payment, order.sale_currency),
    financed: fmtMoney(order.financed_amount, order.sale_currency),
    term: order.term_months,
    rate: order.interest_rate,
    salesperson: order.profiles?.full_name ?? null
  });

  // Persistir contrato (sin PII) + hash de integridad.
  const contentHash = piiHash(`${order.order_no}|${order.customer_id}|${order.sale_price}`);
  if (!order.contract_id) {
    const { data: contract } = await supabase
      .from("sale_contracts")
      .insert({
        dealer_id: dealerId,
        sale_order_id: order.id,
        contract_no: `C-${order.order_no}`,
        template: "default",
        content_hash: contentHash,
        signer_name: order.customers?.full_name ?? null
      })
      .select("id")
      .single();
    if (contract) {
      await supabase.from("sale_orders").update({ contract_id: contract.id }).eq("id", order.id);
    }
  }

  return (
    <div className="min-h-screen bg-muted/40 p-6">
      <div className="mx-auto max-w-4xl">
        <div className="mb-4 flex items-center justify-between">
          <p className="text-sm text-muted-foreground">Contrato generado — la PII se descifra solo para esta visualización.</p>
          <Button onClick={() => window.print()} className="print:hidden">Imprimir / PDF</Button>
        </div>
        <div dangerouslySetInnerHTML={{ __html: html }} className="rounded-lg border bg-background p-8 shadow-sm print:border-0 print:shadow-none" />
      </div>
    </div>
  );
}
