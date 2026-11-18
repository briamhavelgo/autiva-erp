import Link from "next/link";
import { redirect } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { canEditModule } from "@/lib/permissions";
import { santoDomingoDate } from "@/lib/time-alerts";
import { fmtDate } from "@/lib/format";
import { FollowupsClient, type FollowupItem } from "./followups-client";

const FOLLOWUP_SELECT =
  "id, customer_id, order_no, vehicle_label, due_date, status, attempts_count, experience_comment, had_mechanical_failure, failure_details, failure_reported, response_time_ok, suggestions";

export default async function FollowupsPage() {
  const session = await requireActiveDealer();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  const supabase = await createSupabaseServerClient();

  const [{ data: pending }, { data: closed }] = await Promise.all([
    supabase
      .from("post_sale_followups")
      .select(FOLLOWUP_SELECT)
      .eq("dealer_id", dealerId)
      .eq("status", "pending")
      .order("due_date")
      .limit(200),
    supabase
      .from("post_sale_followups")
      .select(FOLLOWUP_SELECT)
      .eq("dealer_id", dealerId)
      .neq("status", "pending")
      .order("updated_at", { ascending: false })
      .limit(50)
  ]);

  const rows = [...(pending ?? []), ...(closed ?? [])];
  const customerIds = [...new Set(rows.map((row) => row.customer_id).filter((id): id is string => Boolean(id)))];
  const followupIds = rows.map((row) => row.id);
  const [{ data: customers }, { data: attempts }] = await Promise.all([
    customerIds.length ? supabase.from("customers").select("id, full_name, phone").in("id", customerIds) : Promise.resolve({ data: [] }),
    followupIds.length
      ? supabase.from("post_sale_followup_attempts").select("followup_id, attempt_no, outcome, notes, attempted_at").eq("dealer_id", dealerId).in("followup_id", followupIds).order("attempt_no")
      : Promise.resolve({ data: [] })
  ]);
  const customerById = new Map((customers ?? []).map((customer) => [customer.id, customer]));

  const toItem = (row: (typeof rows)[number]): FollowupItem => {
    const customer = row.customer_id ? customerById.get(row.customer_id) : undefined;
    return {
      id: row.id,
      status: row.status,
      due_date: row.due_date,
      due_label: fmtDate(row.due_date),
      attempts_count: row.attempts_count,
      order_no: row.order_no,
      customer_name: customer?.full_name ?? "Sin cliente",
      customer_phone: customer?.phone ?? null,
      vehicle_label: row.vehicle_label,
      attempts: (attempts ?? []).filter((attempt) => attempt.followup_id === row.id),
      survey: row.experience_comment
        ? {
            experience_comment: row.experience_comment,
            had_mechanical_failure: row.had_mechanical_failure,
            failure_details: row.failure_details,
            failure_reported: row.failure_reported,
            response_time_ok: row.response_time_ok,
            suggestions: row.suggestions
          }
        : null
    };
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Seguimiento post-entrega"
          description="Contacto con el cliente a los 30 días de la entrega: encuesta de satisfacción y hasta 2 reintentos si no contesta."
        />
        <Button asChild variant="outline" size="sm"><Link href="/claims">Reclamaciones</Link></Button>
      </div>
      <FollowupsClient
        pending={(pending ?? []).map(toItem)}
        closed={(closed ?? []).map(toItem)}
        canEdit={canEditModule(session.profile.role, "claims")}
        today={santoDomingoDate()}
      />
    </div>
  );
}
