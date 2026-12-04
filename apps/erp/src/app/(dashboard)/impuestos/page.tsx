import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { fiscalSeriesView } from "@/lib/fiscal-series";
import { santoDomingoDate } from "@/lib/time-alerts";
import { ImpuestosClient } from "./impuestos-client";

export default async function ImpuestosPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: sequences } = await supabase
    .from("ncf_sequences")
    .select("id, ncf_type, prefix, current, enabled, range_start, range_end, expires_at, authorization_number")
    .order("ncf_type");

  const today = santoDomingoDate();

  return (
    <div>
      <PageHeader
        title="Impuestos"
        description="Formatos DGII (606, 607, 608, 609, IT-1 e IR-17) y la serie fiscal: secuencias NCF B01, B02, B14 y B15"
      />
      <ImpuestosClient
        sequences={(sequences ?? []).map((s) =>
          fiscalSeriesView(
            {
              id: s.id,
              ncfType: s.ncf_type,
              prefix: s.prefix,
              current: s.current,
              enabled: s.enabled,
              rangeStart: s.range_start,
              rangeEnd: s.range_end,
              expiresAt: s.expires_at,
              authorizationNumber: s.authorization_number
            },
            today
          )
        )}
      />
    </div>
  );
}
