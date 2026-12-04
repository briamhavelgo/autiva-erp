import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { canEditFiscalSeries, fiscalSeriesView } from "@/lib/fiscal-series";
import { santoDomingoDate } from "@/lib/time-alerts";
import { FiscalSeriesClient } from "./serie-fiscal-client";

export default async function FiscalSeriesPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const [{ data: sequences, error }, { data: isSuperadmin }] = await Promise.all([
    supabase
      .from("ncf_sequences")
      .select("id, ncf_type, prefix, current, enabled, range_start, range_end, expires_at, authorization_number")
      .eq("dealer_id", session.profile.dealer_id!)
      .order("ncf_type"),
    supabase.rpc("is_superadmin")
  ]);
  if (error) throw new Error("No se pudo cargar la serie fiscal.");

  const today = santoDomingoDate();
  const rows = (sequences ?? []).map((sequence) =>
    fiscalSeriesView(
      {
        id: sequence.id,
        ncfType: sequence.ncf_type,
        prefix: sequence.prefix,
        current: sequence.current,
        enabled: sequence.enabled,
        rangeStart: sequence.range_start,
        rangeEnd: sequence.range_end,
        expiresAt: sequence.expires_at,
        authorizationNumber: sequence.authorization_number
      },
      today
    )
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Serie fiscal"
        description="Secuencias de comprobantes B01, B02, B14 y B15: rango autorizado por DGII, vencimiento y siguiente número. La emisión se detiene si el rango se agota o la serie vence."
        backHref="/impuestos"
        backLabel="Impuestos"
      />
      <FiscalSeriesClient rows={rows} canEdit={canEditFiscalSeries(session.profile.role, Boolean(isSuperadmin))} />
    </div>
  );
}
