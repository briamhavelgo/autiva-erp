import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { fmtDate, fmtMoney, formatCedula, formatPhone } from "@/lib/format";
import { canReportSuspicion } from "@/lib/permissions";
import { todayInSantoDomingo } from "@/lib/kyc";
import { CLAIM_CATEGORY_LABELS, CLAIM_STATUS_LABELS, CLAIM_STATUS_VARIANTS } from "@/lib/claims";
import { StatusBadge } from "@/components/status-badge";
import { CustomerAttachmentsSection } from "@/components/customer-attachments-section";
import { KycSummaryCard } from "@/components/kyc-summary-card";
import { ReportSuspicionDialog } from "@/components/report-suspicion-dialog";
import { VerifyDocumentsForm } from "./verify-documents-form";
import { CustomerActions } from "./customer-actions";
import { PostSaleForm } from "./post-sale-form";
import { SaleAgreementsPanel } from "@/components/sale-agreements-panel";
import { SaleDossierPanel } from "@/components/sale-dossier-panel";

interface InvoiceRecord {
  id: string;
  ncf: string;
}

interface CustomerOrderRecord {
  id: string;
  order_no: string;
  status: string;
  sale_price: number;
  sale_currency: string;
  vehicles: { make: string; model: string; year: number | null; vin: string } | null;
}

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const supabase = await createSupabaseServerClient();

  const { data: customer } = await supabase.from("customers").select("*").eq("id", id).maybeSingle();
  if (!customer) notFound();

  const warrantyLabel = customer.warranty_status === "active" ? "Activa" : customer.warranty_status === "expired" ? "Vencida" : "Sin registrar";
  const warrantyVariant = customer.warranty_status === "active" ? "success" : customer.warranty_status === "expired" ? "warning" : "outline";

  let cedula: string | null = null;
  let rnc: string | null = null;
  try {
    if (customer.cedula_enc) cedula = decryptPii(customer.cedula_enc);
    if (customer.rnc_enc) rnc = decryptPii(customer.rnc_enc);
  } catch {
    // clave ausente: no mostrar
  }

  const rawOrders: CustomerOrderRecord[] = [];
  const invoiceMap = new Map<string, InvoiceRecord>();
  if (session.profile.role === "service") {
    const { data: history, error } = await supabase.rpc("get_service_customer_sales_history", { p_customer_id: id });
    if (error) throw new Error("No se pudo cargar el historial de ventas del cliente.");
    for (const row of history ?? []) {
      rawOrders.push({
        id: row.order_id,
        order_no: row.order_no,
        status: row.order_status,
        sale_price: row.sale_price,
        sale_currency: row.sale_currency,
        vehicles: row.vehicle_make === null ? null : {
          make: row.vehicle_make,
          model: row.vehicle_model!,
          year: row.vehicle_year,
          vin: row.vehicle_vin!
        }
      });
      if (row.invoice_id) {
        invoiceMap.set(row.order_id, {
          id: row.invoice_id,
          ncf: row.invoice_ncf!
        });
      }
    }
  } else {
    const [{ data: orders }, { data: invoices }] = await Promise.all([
      supabase
        .from("sale_orders")
        .select("id, order_no, status, sale_price, sale_currency, created_at, vehicles!sale_orders_same_dealer_vehicle_fkey(make, model, year, vin)")
        .eq("customer_id", id)
        .order("created_at", { ascending: false }),
      supabase
        .from("invoices")
        .select("id, ncf, order_id, created_at")
        .eq("customer_id", id)
        .order("created_at", { ascending: false })
    ]);

    for (const order of orders ?? []) {
      rawOrders.push({
        id: order.id,
        order_no: order.order_no,
        status: order.status,
        sale_price: order.sale_price,
        sale_currency: order.sale_currency,
        vehicles: order.vehicles
      });
    }
    for (const invoice of invoices ?? []) {
      if (invoice.order_id) {
        invoiceMap.set(invoice.order_id, {
          id: invoice.id,
          ncf: invoice.ncf
        });
      }
    }
  }

  const canViewClaims = permissions.has("claims.view");
  const canEditClaims = permissions.has("claims.create");
  const { data: claims } = canViewClaims
    ? await supabase
        .from("post_sale_claims")
        .select("id, claim_date, status, category")
        .eq("customer_id", id)
        .order("claim_date", { ascending: false })
        .limit(5)
    : { data: [] };

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/customers"
          className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a clientes
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">{customer.full_name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            {canReportSuspicion(session.profile.role) ? (
              <ReportSuspicionDialog customerId={customer.id} orders={rawOrders.map((order) => ({ id: order.id, orderNo: order.order_no }))} today={todayInSantoDomingo()} />
            ) : null}
            <CustomerActions customerId={customer.id} />
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          {customer.is_company ? "Empresa" : "Persona física"} · Registrado {fmtDate(customer.created_at)}
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Identificación (PII)</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Cédula</span>
              <span className="font-mono">{cedula ? formatCedula(cedula) : "No registrada"}</span>
            </div>
            {customer.cedula_hash ? (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Estado Cédula</span>
                <Badge variant={customer.cedula_verified ? "success" : "outline"}>
                  {customer.cedula_verified ? "Verificada" : "Pendiente"}
                </Badge>
              </div>
            ) : null}
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">RNC</span>
              <span className="font-mono">{rnc ?? "No registrado"}</span>
            </div>
            {customer.rnc_hash ? (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Estado RNC</span>
                <Badge variant={customer.rnc_verified ? "success" : "outline"}>
                  {customer.rnc_verified ? "Verificado" : "Pendiente"}
                </Badge>
              </div>
            ) : null}
            {customer.cedula_hash || customer.rnc_hash ? <VerifyDocumentsForm customerId={customer.id} /> : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Contacto</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p><span className="text-muted-foreground">Email:</span> {customer.email ?? "-"}</p>
            <p><span className="text-muted-foreground">Teléfono:</span> {customer.phone ? formatPhone(customer.phone) : "-"}</p>
            <p><span className="text-muted-foreground">Dirección:</span> {customer.address ?? "-"}</p>
            {customer.notes ? (
              <div className="pt-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Historial / Notas:</p>
                <p className="text-xs whitespace-pre-line text-muted-foreground pt-1">{customer.notes}</p>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {canViewClaims ? (
        <Card>
          <CardHeader><CardTitle>Reclamaciones post-venta</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {claims?.length ? (
              <ul className="space-y-2 text-sm">
                {claims.map((claim) => (
                  <li key={claim.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>{fmtDate(claim.claim_date)} · {CLAIM_CATEGORY_LABELS[claim.category] ?? claim.category}</span>
                    <StatusBadge value={claim.status} labels={CLAIM_STATUS_LABELS} variants={CLAIM_STATUS_VARIANTS} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Sin reclamaciones registradas.</p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href={`/claims?customer=${customer.id}`}>Ver todas</Link>
              </Button>
              {canEditClaims ? (
                <Button asChild size="sm">
                  <Link href={`/claims?customer=${customer.id}&new=1`}>Nueva reclamación</Link>
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {session.profile.dealer_id ? (
        <KycSummaryCard customerId={customer.id} dealerId={session.profile.dealer_id} role={session.profile.role} />
      ) : null}

      <CustomerAttachmentsSection customerId={customer.id} role={session.profile.role} />

      {/* Expediente Único: Historial de Compras, Vehículos Adquiridos, Contratos Legales y Facturas NCF */}
      <Card>
        <CardHeader>
          <CardTitle>Historial de Compras, Contratos y Facturación (Expediente Unificado)</CardTitle>
        </CardHeader>
        <CardContent>
          {!rawOrders?.length ? (
            <p className="text-sm text-muted-foreground py-4 text-center">Este cliente no posee compras u órdenes de venta registradas aún.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>No. Orden</TableHead>
                  <TableHead>Vehículo Adquirido</TableHead>
                  <TableHead>Monto / Moneda</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Garantía Post-Venta</TableHead>
                  <TableHead className="text-right">Documentos Legales y Fiscales</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rawOrders.map((o) => {
                  const inv = invoiceMap.get(o.id);
                  const v = o.vehicles as { make?: string; model?: string; year?: number; vin?: string } | null;
                  const vehicleLabel = v ? `${v.make ?? ""} ${v.model ?? ""} (${v.year ?? ""})`.trim() : "Vehículo";
                  return (
                    <TableRow key={o.id}>
                      <TableCell className="font-mono font-medium">{o.order_no}</TableCell>
                      <TableCell>
                        <p className="font-medium">{vehicleLabel}</p>
                        {v?.vin ? <p className="text-xs font-mono text-muted-foreground">VIN: {v.vin}</p> : null}
                      </TableCell>
                      <TableCell className="font-medium">
                        {fmtMoney(o.sale_price, o.sale_currency)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge value={o.status} />
                      </TableCell>
                      <TableCell>
                        <Badge variant={warrantyVariant} className="text-xs">
                          {warrantyLabel}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right space-x-2">
                        <Button asChild variant="outline" size="sm">
                        <Link href={`/contracts/${o.id}`} target="_blank" rel="noopener noreferrer">
                            📄 Contrato Legal
                          </Link>
                        </Button>
                        {inv ? (
                          <Button asChild variant="brand" size="sm">
                        <Link href={`/invoices/${inv.id}`} target="_blank" rel="noopener noreferrer">
                              🧾 Factura NCF ({inv.ncf})
                            </Link>
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground italic">Sin NCF emitido</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Formulario de Calificación y Encuesta de Satisfacción Post-Venta */}
      <SaleAgreementsPanel customerId={customer.id} />
      <SaleDossierPanel customerId={customer.id} />

      <PostSaleForm
        customerId={customer.id}
        initial={{
          rating: customer.satisfaction_rating ?? null,
          feedback: customer.satisfaction_comment ?? null,
          warrantyStatus: customer.warranty_status === "active" || customer.warranty_status === "expired" ? customer.warranty_status : "none",
          warrantyNotes: customer.warranty_notes ?? null
        }}
      />
    </div>
  );
}
