import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireActiveDealer } from "@autiva/auth";
import { JournalLinkPanel } from "@/components/journal-link-panel";
import { SaleDossierPanel } from "@/components/sale-dossier-panel";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { Badge, Card, CardContent, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { fmtMoneyDecimal, fmtDate, fmtDateTime, VEHICLE_SOURCE_LABELS, VEHICLE_STATUS_LABELS } from "@/lib/format";
import { exitWhereaboutsText, vehicleExitReasonLabel, vehicleExitState } from "@/lib/vehicle-exits";
import { buildAccumulatedVehicleCosts, buildProjectedProfitabilityCosts, summarizeAccumulatedVehicleCosts } from "@/lib/vehicle-costs-view";
import { VehicleActions, ExitsTable } from "./vehicle-actions";
import { VehiclePhotosGallery } from "./vehicle-photos-gallery";
import { VehicleProfitabilityCard } from "./vehicle-profitability-card";
import { VehicleTrackingCard } from "./vehicle-tracking-card";
import { VehicleCostComponentsCard } from "./cost-components-card";
import { costComponentDocumentProps, loadVehicleCostDocumentNcfs } from "./vehicle-cost-document-access";
import { canEditModule, canViewModule } from "@/lib/permissions";

export default async function VehicleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "inventory")) notFound();
  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();
  const dealerId = session.profile.dealer_id!;

  const { data: vehicle } = await admin.from("vehicles").select("*").eq("id", id).eq("dealer_id", dealerId).maybeSingle();
  if (!vehicle) notFound();

  const canValidateFinance = canEditModule(session.profile.role, "finance");

  const [{ data: costs }, { data: exits }, { data: supplier }, { data: tracking }, { data: branches }, { data: originTradeIn }, { data: costComponents }, { data: openCashBoxes }, { data: activeBankAccounts }, { data: costTypes }, { data: workshops }] = await Promise.all([
    admin.from("vehicle_costs").select("*").eq("dealer_id", dealerId).eq("vehicle_id", id).order("date", { ascending: false }),
    supabase.from("vehicle_exits").select("id, conduce_no, reason, customer_name, out_at, returned_at, expected_return_at, odometer_out, odometer_in, fuel_out, fuel_in, voided_at, void_reason, sale_order_id, driver_name, from_location, to_location, handed_over_by, received_by, return_received_by").eq("vehicle_id", id).order("out_at", { ascending: false }),
    vehicle.supplier_id ? admin.from("suppliers").select("name").eq("id", vehicle.supplier_id).eq("dealer_id", dealerId).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("vehicle_tracking_events").select("stage, occurred_at, reference, notes, cost_id").eq("vehicle_id", id).order("occurred_at"),
    supabase.from("branches").select("id, name, is_main").order("name"),
    supabase
      .from("sale_trade_ins")
      .select("id, sale_order_id, acquisition_doc_ref, agreed_value, currency, applied_amount, received_at, status, owner_authorization_ref, sale_orders!sale_trade_ins_same_dealer_order_fkey(id, order_no, status, sale_currency), customers!sale_trade_ins_same_dealer_owner_fkey(full_name), purchase_orders!sale_trade_ins_same_dealer_po_fkey(id, po_no, status)")
      .eq("vehicle_id", id)
      .eq("status", "active")
      .maybeSingle(),
    supabase.from("vehicle_cost_components").select("id, concept, amount, currency, base_amount, capitalization, validation_status, accounting_status, incurred_at, document_ref, notes, supplier_tax_document_id").eq("dealer_id", dealerId).eq("vehicle_id", id).order("created_at", { ascending: false }),
    canValidateFinance
      ? supabase.from("cash_boxes").select("id, name, currency").eq("dealer_id", dealerId).eq("is_active", true).not("open_at", "is", null).is("closed_at", null).order("name")
      : Promise.resolve({ data: [] }),
    canValidateFinance
      ? supabase.from("bank_accounts").select("id, name, currency").eq("dealer_id", dealerId).eq("is_active", true).order("name")
      : Promise.resolve({ data: [] }),
    supabase
      .from("vehicle_cost_types")
      .select("code, name, default_capitalization, is_active")
      .eq("dealer_id", dealerId)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase.from("workshops").select("id, name, kind").eq("dealer_id", dealerId).eq("is_active", true).order("name"),
  ]);

  const linkedSupplierDocumentIds = [...new Set((costComponents ?? [])
    .flatMap((component) => component.supplier_tax_document_id ? [component.supplier_tax_document_id] : []))];
  const supplierDocumentNcfById = await loadVehicleCostDocumentNcfs(
    supabase,
    dealerId,
    canValidateFinance,
    linkedSupplierDocumentIds
  );

  const costsById = new Map((costs ?? []).map((cost) => [cost.id, cost]));
  const trackingEvents = (tracking ?? []).map((event) => {
    const cost = event.cost_id ? costsById.get(event.cost_id) : null;
    return {
      stage: event.stage,
      occurred_at: event.occurred_at,
      reference: event.reference,
      notes: event.notes,
      cost: cost ? { amount: Number(cost.amount) || 0, currency: cost.currency, type: cost.type } : null
    };
  });

  const costTypeNameByCode = Object.fromEntries((costTypes ?? []).map((ct) => [ct.code, ct.name]));
  const ledgerCostsForView = (costs ?? []).map((c) => ({
    id: c.id,
    type: c.type,
    amount: Number(c.amount) || 0,
    currency: c.currency,
    date: c.date,
    note: c.note,
    source_type: c.source_type
  }));
  const costComponentsForView = (costComponents ?? []).map((component) => ({
    id: component.id,
    concept: component.concept,
    amount: Number(component.amount) || 0,
    currency: component.currency,
    base_amount: Number(component.base_amount) || 0,
    capitalization: component.capitalization,
    validation_status: component.validation_status,
    incurred_at: component.incurred_at,
    document_ref: component.document_ref,
    notes: component.notes ?? null
  }));
  const accumulatedCosts = buildAccumulatedVehicleCosts(ledgerCostsForView, costComponentsForView, costTypeNameByCode);
  const totals = summarizeAccumulatedVehicleCosts(accumulatedCosts);
  const profitabilityCosts = buildProjectedProfitabilityCosts(ledgerCostsForView, costComponentsForView, costTypeNameByCode);

  const isDealerPurchase = vehicle.source === "dealer_purchase";
  const totalTasasDop = (vehicle.placa_currency === "DOP" || !vehicle.placa_currency ? Number(vehicle.placa_amount) || 0 : 0)
    + (Number(vehicle.marbete_amount) || 0)
    + (vehicle.co2_currency === "DOP" || !vehicle.co2_currency ? Number(vehicle.co2_amount) || 0 : 0);
  const totalTasasUsd = (vehicle.placa_currency === "USD" ? Number(vehicle.placa_amount) || 0 : 0)
    + (vehicle.co2_currency === "USD" ? Number(vehicle.co2_amount) || 0 : 0);
  const totalTasasEnMonedaCompra = vehicle.purchase_currency === "USD" ? totalTasasUsd : totalTasasDop;
  const netPurchasePrice = isDealerPurchase
    ? Math.max(0, (Number(vehicle.purchase_price) || 0) - totalTasasEnMonedaCompra)
    : (Number(vehicle.purchase_price) || 0);

  const spec: [string, string | null][] = [
    ["VIN", vehicle.vin],
    ["Año", vehicle.year ? String(vehicle.year) : null],
    ["Color", vehicle.color],
    ["Motor", vehicle.engine],
    ["Transmisión", vehicle.transmission],
    ["Millaje", `${vehicle.mileage.toLocaleString("es-DO")} km (~${Math.round(vehicle.mileage / 1.60934).toLocaleString("es-DO")} mi)`],
    ["Origen", VEHICLE_SOURCE_LABELS[vehicle.source] ?? vehicle.source],
    ["Dealer proveedor", supplier?.name ?? null],
    ["NCF factura dealer", vehicle.dealer_invoice_no],
    ["Lote", vehicle.lot_number],
    ["Ubicación", vehicle.location],
    ["Adquirido", vehicle.acquired_at ? fmtDate(vehicle.acquired_at) : null],
    ["CIF emitido", vehicle.cif_issued_at ? fmtDate(vehicle.cif_issued_at) : null],
    ["Llegada", vehicle.arrived_at ? fmtDate(vehicle.arrived_at) : null]
  ];

  const exitRows = (exits ?? []).map((exit) => ({ ...exit, state: vehicleExitState(exit) }));
  const openExit = exitRows.find((exit) => exit.state === "open" || exit.state === "overdue") ?? null;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/inventory"
          className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a inventario
        </Link>
        <h1 className="text-2xl font-semibold">
          {vehicle.make} {vehicle.model} {vehicle.year}
        </h1>
        <p className="text-sm text-muted-foreground">
          Stock {vehicle.stock_no} · <span className="font-mono">{vehicle.vin}</span>
        </p>
      </div>

      <div className="grid min-w-0 gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              Ficha técnica
              <Badge>{VEHICLE_STATUS_LABELS[vehicle.status] ?? vehicle.status}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-4 text-sm min-[400px]:grid-cols-2 md:grid-cols-3">
              {spec.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="break-words font-medium">{v ?? "-"}</dd>
                </div>
              ))}
              <div>
                <dt className="text-muted-foreground">Precio lista</dt>
                <dd className="font-medium">{fmtMoneyDecimal(vehicle.list_price, vehicle.list_currency)}</dd>
              </div>
              {isDealerPurchase ? (
                <>
                  <div>
                    <dt className="text-muted-foreground">Costo compra (neto)</dt>
                    <dd className="font-medium text-foreground">{fmtMoneyDecimal(netPurchasePrice, vehicle.purchase_currency)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Total factura dealer</dt>
                    <dd className="font-medium text-foreground">{fmtMoneyDecimal(vehicle.purchase_price, vehicle.purchase_currency)}</dd>
                  </div>
                </>
              ) : (
                <div>
                  <dt className="text-muted-foreground">Costo compra</dt>
                  <dd className="font-medium">{fmtMoneyDecimal(vehicle.purchase_price, vehicle.purchase_currency)}</dd>
                </div>
              )}
              {vehicle.cif_usd ? (
                <div>
                  <dt className="text-muted-foreground">CIF (USD)</dt>
                  <dd className="font-medium">{fmtMoneyDecimal(vehicle.cif_usd, "USD")}</dd>
                </div>
              ) : null}
              {vehicle.cif_exchange_rate ? (
                <div>
                  <dt className="text-muted-foreground">Tasa Banco Central</dt>
                  <dd className="font-medium">RD$ {Number(vehicle.cif_exchange_rate).toFixed(4)}</dd>
                </div>
              ) : null}
              {vehicle.co2_g_km != null ? (
                <div>
                  <dt className="text-muted-foreground">Emisiones CO2</dt>
                  <dd className="font-medium">{vehicle.co2_g_km} g/km</dd>
                </div>
              ) : null}
            </dl>

            {(vehicle.placa_amount || vehicle.marbete_amount || vehicle.co2_amount) ? (
              <div className="mt-6 rounded-md border bg-muted/20 p-4">
                <h4 className="text-xs font-semibold uppercase text-muted-foreground mb-3 tracking-wider">Tasas Regulatorias DGII</h4>
                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                  <div>
                    <span className="text-muted-foreground block">Primera Placa</span>
                    <b className="text-sm font-semibold">{fmtMoneyDecimal(vehicle.placa_amount, vehicle.placa_currency ?? "DOP")}</b>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Marbete</span>
                    <b className="text-sm font-semibold">{fmtMoneyDecimal(vehicle.marbete_amount, "DOP")}</b>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Emisiones CO2</span>
                    <b className="text-sm font-semibold">{fmtMoneyDecimal(vehicle.co2_amount, vehicle.co2_currency ?? "DOP")}</b>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Total Tasas</span>
                    <b className="text-sm font-semibold text-primary">
                      {fmtMoneyDecimal(totalTasasDop, "DOP")}
                      {totalTasasUsd > 0 ? (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          + {fmtMoneyDecimal(totalTasasUsd, "USD")}
                        </span>
                      ) : null}
                    </b>
                  </div>
                </div>
              </div>
            ) : null}

            {originTradeIn ? (
              <div className="mt-6 rounded-md border bg-muted/20 p-4 text-sm space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Origen: Recibido en permuta
                  </h4>
                  <Link href={`/sales/${originTradeIn.sale_order_id}`} className="text-xs font-medium underline underline-offset-2">
                    Ver orden {originTradeIn.sale_orders?.order_no ?? "origen"}
                  </Link>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 text-xs">
                  <div>
                    <span className="block text-muted-foreground">Compra relacionada</span>
                    <b>{originTradeIn.purchase_orders?.po_no ?? "-"} · {originTradeIn.acquisition_doc_ref}</b>
                  </div>
                  <div>
                    <span className="block text-muted-foreground">Titular</span>
                    <b>{originTradeIn.customers?.full_name ?? "-"}</b>
                    {originTradeIn.owner_authorization_ref ? (
                      <span className="block text-muted-foreground">Autorización: {originTradeIn.owner_authorization_ref}</span>
                    ) : null}
                  </div>
                  <div>
                    <span className="block text-muted-foreground">Valor pactado / recepción</span>
                    <b>{fmtMoneyDecimal(originTradeIn.agreed_value, originTradeIn.currency)}</b>
                    <span className="block text-muted-foreground">{fmtDate(originTradeIn.received_at)}</span>
                  </div>
                </div>
              </div>
            ) : null}

            {vehicle.description ? <p className="mt-4 text-sm text-muted-foreground">{vehicle.description}</p> : null}
          </CardContent>
        </Card>

        <VehiclePhotosGallery vehicleId={vehicle.id} photos={vehicle.photos ?? []} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <VehicleTrackingCard
            vehicleId={vehicle.id}
            role={session.profile.role}
            source={vehicle.source}
            events={trackingEvents}
            branches={branches ?? []}
            defaults={{
              cifUsd: vehicle.cif_usd ? Number(vehicle.cif_usd) : null,
              rate: vehicle.cif_exchange_rate ? Number(vehicle.cif_exchange_rate) : null,
              co2: vehicle.co2_g_km ?? null,
              listPrice: vehicle.list_price ? Number(vehicle.list_price) : null,
              listCurrency: vehicle.list_currency ?? "DOP",
              branchId: vehicle.branch_id,
              location: vehicle.location
            }}
          />
          <VehicleActions vehicle={{ id: vehicle.id, status: vehicle.status }} workshops={workshops ?? []} />
        </div>

        <div className="space-y-6">
          <VehicleCostComponentsCard
            vehicleId={vehicle.id}
            canValidate={canValidateFinance}
            costTypes={(costTypes ?? []).map((ct) => ({
              code: ct.code,
              name: ct.name,
              default_capitalization: ct.default_capitalization,
              is_active: ct.is_active,
            }))}
            cashBoxes={(openCashBoxes ?? []).map((b) => ({ id: b.id, name: b.name, currency: b.currency }))}
            bankAccounts={(activeBankAccounts ?? []).map((b) => ({ id: b.id, name: b.name, currency: b.currency }))}
            components={(costComponents ?? []).map((component) => ({
              id: component.id,
              concept: component.concept,
              amount: Number(component.amount),
              currency: component.currency,
              base_amount: Number(component.base_amount),
              capitalization: component.capitalization,
              validation_status: component.validation_status,
              accounting_status: component.accounting_status,
              incurred_at: component.incurred_at,
              document_ref: component.document_ref,
              ...costComponentDocumentProps(canValidateFinance, component.supplier_tax_document_id, supplierDocumentNcfById)
            }))}
          />

          <VehicleProfitabilityCard
            vehicleId={vehicle.id}
            source={vehicle.source}
            initialListPrice={Number(vehicle.list_price) || 0}
            listCurrency={(vehicle.list_currency || "DOP") as "DOP" | "USD"}
            precioCompra={Number(vehicle.purchase_price) || 0}
            monedaCompra={(vehicle.purchase_currency || "USD") as "DOP" | "USD"}
            tasaCambio={vehicle.cif_exchange_rate ? Number(vehicle.cif_exchange_rate) : undefined}
            cifUsd={vehicle.cif_usd ? Number(vehicle.cif_usd) : undefined}
            tasas={{
              placa: { amount: Number(vehicle.placa_amount) || 0, currency: (vehicle.placa_currency || "DOP") as "DOP" | "USD" },
              marbete: { amount: Number(vehicle.marbete_amount) || 0, currency: "DOP" },
              co2: { amount: Number(vehicle.co2_amount) || 0, currency: (vehicle.co2_currency || "DOP") as "DOP" | "USD" }
            }}
            costosRegistrados={profitabilityCosts}
          />

          {/* Card de Costos directos acumulados */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle>Costos directos acumulados</CardTitle>
              <Badge variant="outline" className="text-xs font-normal">
                {accumulatedCosts.length} {accumulatedCosts.length === 1 ? "registro" : "registros"}
              </Badge>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Concepto</TableHead>
                    <TableHead className="text-right">Monto</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {accumulatedCosts.map((c) => (
                    <TableRow key={c.id} className={c.capitalization === "exclude" ? "text-muted-foreground" : undefined}>
                      <TableCell className="py-2.5 text-xs">
                        <div className="flex items-center gap-1.5 font-medium text-foreground">
                          <span>{c.type}</span>
                          {c.origin === "component" ? (
                            <span className="rounded bg-muted px-1.5 py-0.2 text-[10px] font-normal text-muted-foreground">
                              {c.capitalization === "exclude" ? "Excluido" : c.validation_status === "validated" ? "Validado" : "Pendiente"}
                            </span>
                          ) : c.source_type && c.source_type !== "manual" ? (
                            <span className="rounded bg-muted px-1.5 py-0.2 text-[10px] font-normal text-muted-foreground">Auto</span>
                          ) : null}
                        </div>
                        {c.date || c.note ? (
                          <p className="text-[11px] text-muted-foreground truncate max-w-[200px]">
                            {[c.date ? fmtDate(c.date) : null, c.note].filter(Boolean).join(" · ")}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="py-2.5 text-right font-medium text-sm">
                        {fmtMoneyDecimal(c.amount, c.currency)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {!accumulatedCosts.length ? (
                    <TableRow><TableCell colSpan={2} className="text-center py-4 text-muted-foreground text-xs">Sin costos registrados</TableCell></TableRow>
                  ) : null}
                </TableBody>
              </Table>
              {totals.DOP || totals.USD ? (
                <div className="mt-3 space-y-1.5 border-t pt-3 text-sm">
                  {totals.DOP ? (
                    <p className="flex justify-between items-center text-xs">
                      <span className="text-muted-foreground">Total acumulado DOP:</span>
                      <b className="text-foreground font-semibold">{fmtMoneyDecimal(totals.DOP, "DOP")}</b>
                    </p>
                  ) : null}
                  {totals.USD ? (
                    <p className="flex justify-between items-center text-xs">
                      <span className="text-muted-foreground">Total acumulado USD:</span>
                      <b className="text-foreground font-semibold">{fmtMoneyDecimal(totals.USD, "USD")}</b>
                    </p>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>

      {openExit ? (
        <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Vehículo fuera del dealer{openExit.state === "overdue" ? " y atrasado" : ""}.</strong> Conduce {openExit.conduce_no}, salió el {fmtDateTime(openExit.out_at)} ({vehicleExitReasonLabel(openExit.reason)}
          {openExit.customer_name ? ` · ${openExit.customer_name}` : ""}). {exitWhereaboutsText(openExit)} Marca el conduce como devuelto cuando regrese.
        </div>
      ) : null}

      <SaleDossierPanel vehicleId={vehicle.id} />
      <JournalLinkPanel vehicleId={vehicle.id} />

      <Card>
        <CardHeader>
          <CardTitle>Conduces de salida</CardTitle>
        </CardHeader>
        <CardContent>
          <ExitsTable exits={exitRows} vehicleId={vehicle.id} canVoid={["owner", "admin", "manager"].includes(session.profile.role)} />
        </CardContent>
      </Card>
    </div>
  );
}
