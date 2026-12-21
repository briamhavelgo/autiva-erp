import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { ExitStateBadge, ReturnExitDialog, VoidExitDialog } from "@/components/vehicle-exit-dialogs";
import { fmtDateTime } from "@/lib/format";
import { fuelLevelLabel, vehicleExitReasonLabel, vehicleExitState } from "@/lib/vehicle-exits";
import { ExitEvidencesCard } from "../exit-evidences-card";
import { SignedConduceDialog } from "../signed-conduce-dialog";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm font-medium">{children ?? "-"}</dd>
    </div>
  );
}

export default async function ConduceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("inventory.view")) notFound();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const { data: exit } = await supabase
    .from("vehicle_exits")
    .select("*, vehicles(id, stock_no, vin, make, model, year, color)")
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!exit) notFound();

  const state = vehicleExitState(exit);
  const vehicle = exit.vehicles;
  const canEdit = permissions.has("inventory.exits");
  const canVoid = ["owner", "admin", "manager"].includes(session.profile.role);

  const [creator, voider, signer, saleOrder] = await Promise.all([
    exit.created_by ? supabase.from("profiles").select("full_name").eq("id", exit.created_by).maybeSingle() : Promise.resolve({ data: null }),
    exit.voided_by ? supabase.from("profiles").select("full_name").eq("id", exit.voided_by).maybeSingle() : Promise.resolve({ data: null }),
    exit.signed_by ? supabase.from("profiles").select("full_name").eq("id", exit.signed_by).maybeSingle() : Promise.resolve({ data: null }),
    exit.sale_order_id ? supabase.from("sale_orders").select("order_no").eq("id", exit.sale_order_id).eq("dealer_id", dealerId).maybeSingle() : Promise.resolve({ data: null })
  ]);

  const { data: evidences } = await supabase
    .from("vehicle_exit_evidences")
    .select("id, phase, file_name, note, created_at")
    .eq("exit_id", id)
    .eq("dealer_id", dealerId)
    .order("created_at");

  return (
    <div className="space-y-6">
      <PageHeader title={`Conduce ${exit.conduce_no}`} description={vehicleExitReasonLabel(exit.reason)} backHref="/conduces" backLabel="Conduces" />

      <div className="flex flex-wrap items-center gap-3">
        <ExitStateBadge state={state} voidReason={exit.void_reason} />
        {exit.signed_at ? <Badge variant="success">Firmado</Badge> : state !== "voided" ? <Badge variant="outline">Sin firma</Badge> : null}
        <Button asChild size="sm" variant="outline">
          <a href={`/api/conduces/${exit.id}/pdf`} target="_blank" rel="noopener noreferrer">Imprimir conduce</a>
        </Button>
        {canEdit && (state === "open" || state === "overdue") && !exit.sale_order_id ? <ReturnExitDialog exit={{ ...exit, state }} vehicleId={exit.vehicle_id} /> : null}
        {canEdit && canVoid && state !== "voided" ? <VoidExitDialog exit={{ ...exit, state }} vehicleId={exit.vehicle_id} /> : null}
      </div>

      {state === "voided" ? (
        <div role="status" className="rounded-lg border p-3 text-sm text-muted-foreground">
          <strong>Conduce anulado</strong> el {fmtDateTime(exit.voided_at)}{voider.data?.full_name ? ` por ${voider.data.full_name}` : ""}. Motivo: {exit.void_reason}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Conduce firmado</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            {exit.signed_at ? (
              <p className="text-sm">
                <strong>{exit.signed_file_name}</strong> · adjuntado el {fmtDateTime(exit.signed_at)}{signer.data?.full_name ? ` por ${signer.data.full_name}` : ""}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {state === "voided" ? "El conduce está anulado." : "Imprime el conduce, hazlo firmar y adjunta aquí el papel o una foto."}
              </p>
            )}
            <div className="flex gap-2">
              {exit.signed_at ? (
                <Button asChild size="sm" variant="outline">
                  <a href={`/api/conduces/${exit.id}/signed`} target="_blank" rel="noopener noreferrer">Ver archivo firmado</a>
                </Button>
              ) : null}
              {canEdit && state !== "voided" ? <SignedConduceDialog exitId={exit.id} conduceNo={exit.conduce_no} replacing={Boolean(exit.signed_at)} /> : null}
            </div>
          </CardContent>
        </Card>

        <ExitEvidencesCard
          exitId={exit.id}
          conduceNo={exit.conduce_no}
          evidences={evidences ?? []}
          canAdd={canEdit}
          returned={Boolean(exit.returned_at)}
          voided={state === "voided"}
        />

        <Card>
          <CardHeader><CardTitle>Vehículo</CardTitle></CardHeader>
          <CardContent>
            {vehicle ? (
              <dl className="grid gap-4 sm:grid-cols-2">
                <Field label="Stock"><Link href={`/inventory/${vehicle.id}`} className="text-primary hover:underline">{vehicle.stock_no}</Link></Field>
                <Field label="VIN">{vehicle.vin}</Field>
                <Field label="Marca y modelo">{vehicle.make} {vehicle.model}</Field>
                <Field label="Año y color">{[vehicle.year, vehicle.color].filter(Boolean).join(" · ") || "-"}</Field>
              </dl>
            ) : <p className="text-sm text-muted-foreground">Vehículo no disponible.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Cliente y chofer</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Field label="Cliente">{exit.customer_name}</Field>
              <Field label="Teléfono">{exit.customer_phone}</Field>
              <Field label="Chofer">{exit.driver_name}</Field>
              <Field label="Licencia">{exit.driver_license}</Field>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Salida</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2">
              {exit.sale_order_id ? (
                <Field label="Venta"><Link href={`/sales/${exit.sale_order_id}`} className="text-primary hover:underline">{saleOrder.data?.order_no ?? "Ver venta"}</Link></Field>
              ) : null}
              <Field label="Fecha y hora">{fmtDateTime(exit.out_at)}</Field>
              <Field label="Regreso esperado">{exit.expected_return_at ? fmtDateTime(exit.expected_return_at) : "-"}</Field>
              <Field label="Kilometraje">{exit.odometer_out != null ? exit.odometer_out.toLocaleString("en-US") : "-"}</Field>
              <Field label="Combustible">{fuelLevelLabel(exit.fuel_out)}</Field>
              <Field label="Ubicación de salida">{exit.from_location}</Field>
              <Field label="Destino">{exit.to_location}</Field>
              <Field label="Entrega">{exit.handed_over_by}</Field>
              <Field label="Recibe">{exit.received_by}</Field>
              <div className="sm:col-span-2"><Field label="Condición al salir">{exit.condition_out ? <span className="whitespace-pre-line">{exit.condition_out}</span> : null}</Field></div>
              <Field label="Registrado por">{creator.data?.full_name}</Field>
              <Field label="Notas">{exit.notes}</Field>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Regreso</CardTitle></CardHeader>
          <CardContent>
            {exit.returned_at ? (
              <dl className="grid gap-4 sm:grid-cols-2">
                <Field label="Fecha y hora">{fmtDateTime(exit.returned_at)}</Field>
                <Field label="Kilometraje">
                  {exit.odometer_in != null ? exit.odometer_in.toLocaleString("en-US") : "-"}
                  {exit.odometer_in != null && exit.odometer_out != null ? ` (${(exit.odometer_in - exit.odometer_out).toLocaleString("en-US")} km recorridos)` : ""}
                </Field>
                <Field label="Combustible">{fuelLevelLabel(exit.fuel_in)}</Field>
                <Field label="Recibido por">{exit.return_received_by}</Field>
                <div className="sm:col-span-2"><Field label="Condición al regresar">{exit.return_condition ? <span className="whitespace-pre-line">{exit.return_condition}</span> : null}</Field></div>
                <Field label="Notas">{exit.return_notes}</Field>
              </dl>
            ) : (
              <p className="text-sm text-muted-foreground">
                {exit.sale_order_id ? "Este conduce se cierra solo cuando el administrador autoriza la entrega de la venta." : "El vehículo todavía no ha regresado."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
