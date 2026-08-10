import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { PrintButton } from "@/components/print-button";
import { fmtDate } from "@/lib/format";

function fmt(n: number | null | undefined, currency: string): string {
  if (n == null) return "-";
  return new Intl.NumberFormat("es-DO", {
    style: "currency",
    currency: currency === "USD" ? "USD" : "DOP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(n);
}

export const metadata = { title: "Factura" };

const NCF_TITLES: Record<string, string> = {
  B01: "FACTURA DE CRÉDITO FISCAL",
  B02: "FACTURA DE CONSUMO ELECTRÓNICA",
  B14: "FACTURA DE CONSUMO",
  B15: "FACTURA DE CRÉDITO FISCAL ELECTRÓNICA"
};

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: invoice } = await supabase
    .from("invoices")
    .select("*, invoice_lines(*), sale_orders!invoices_order_id_fkey(*, customers(*), vehicles(*))")
    .eq("id", id)
    .maybeSingle();
  if (!invoice) notFound();

  const dealerId = session.profile.dealer_id!;
  const { data: dealer } = await supabase.from("dealers").select("name, legal_name, rnc, address, phone").eq("id", dealerId).maybeSingle();

  const order = invoice.sale_orders;
  const customer = order?.customers ?? null;

  let docId: string | null = null;
  try {
    if (customer?.cedula_enc) docId = `Cédula: ${decryptPii(customer.cedula_enc)}`;
    else if (customer?.rnc_enc) docId = `RNC: ${decryptPii(customer.rnc_enc)}`;
  } catch {
    docId = null;
  }

  const currency = invoice.currency ?? order?.sale_currency ?? "DOP";
  const title = NCF_TITLES[invoice.ncf_type] ?? "FACTURA";

  return (
    <div className="min-h-screen bg-muted/40 p-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-4 flex items-center justify-between">
          <p className="text-sm text-muted-foreground">Vista previa de la factura — la PII se descifra solo para esta visualización.</p>
          <PrintButton />
        </div>

        <div className="rounded-lg border bg-white p-8 shadow-sm print:border-0 print:shadow-none text-black">
          <div className="border-b-2 border-slate-800 pb-4 text-center">
            <h1 className="text-xl font-bold uppercase">{dealer?.name ?? "Autiva"}</h1>
            <p className="text-sm">
              {dealer?.legal_name ?? ""}
              {dealer?.rnc ? ` · RNC ${dealer.rnc}` : ""}
            </p>
            <p className="text-sm">{dealer?.address ?? ""}{dealer?.phone ? ` · ${dealer.phone}` : ""}</p>
          </div>

          <h2 className="mt-4 text-center text-lg font-semibold">{title}</h2>
          <p className="mt-1 text-center font-mono text-sm">{invoice.ncf}</p>

          <div className="mt-6 grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="font-medium text-slate-500">Factura</p>
              <p>{invoice.invoice_no}</p>
              <p className="mt-1 font-medium text-slate-500">Fecha de emisión</p>
              <p>{fmtDate(invoice.issue_date)}</p>
            </div>
            <div className="text-right">
              <p className="font-medium text-slate-500">Cliente</p>
              <p>{invoice.customer_name}</p>
              {docId ? <p>{docId}</p> : null}
              {customer?.address ? <p>{customer.address}</p> : null}
            </div>
          </div>

          <table className="mt-6 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-left text-slate-600">
                <th className="py-2">Descripción</th>
                <th className="py-2 text-center">Cant.</th>
                <th className="py-2 text-right">Precio</th>
                <th className="py-2 text-right">ITBIS</th>
                <th className="py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {invoice.invoice_lines?.map((line) => (
                <tr key={line.id} className="border-b border-slate-200 text-[12px]">
                  <td className="py-2">{line.description}</td>
                  <td className="py-2 text-center">{line.qty}</td>
                  <td className="py-2 text-right">{fmt(line.unit_price, currency)}</td>
                  <td className="py-2 text-right">{fmt(line.itbis, currency)}</td>
                  <td className="py-2 text-right">{fmt(line.amount + line.itbis, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-6 grid grid-cols-2 gap-4 text-sm">
            <div className="space-y-1">
              {order ? (
                <>
                  <p className="flex justify-between"><span>INICIAL</span><b>{fmt(order.down_payment, currency)}</b></p>
                  <p className="flex justify-between"><span>MONTO A FINANCIAR</span><b>{fmt(order.financed_amount, currency)}</b></p>
                  <p className="flex justify-between"><span>TRANSFERENCIA</span><b>{order.financing_institution ?? "-"}</b></p>
                </>
              ) : null}
            </div>
            <div className="space-y-1 text-right">
              <p className="flex justify-between"><span>SubTotal</span><span>{fmt(invoice.subtotal, currency)}</span></p>
              <p className="flex justify-between"><span>ITBIS</span><span>{fmt(invoice.itbis, currency)}</span></p>
              <p className="flex justify-between border-t border-slate-300 pt-1 text-base font-bold"><span>Total</span><span>{fmt(invoice.total, currency)}</span></p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
