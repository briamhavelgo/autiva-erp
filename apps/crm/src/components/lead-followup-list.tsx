"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, Card, CardContent } from "@autiva/ui/components";
import { updateLeadFollowupStatusAction } from "@/app/(app)/leads/actions";
import { FOLLOWUP_STATUS_LABELS, FOLLOWUP_TYPE_LABELS, FOLLOWUP_TYPES, isFollowupOverdue } from "@/lib/lead-followups";
import { LeadFollowupForm } from "@/components/lead-followup-form";

type Followup = {
  id: string;
  lead_id: string;
  lead_name?: string;
  followup_type: (typeof FOLLOWUP_TYPES)[number];
  assigned_to: string | null;
  scheduled_at: string;
  status: "pending" | "completed" | "cancelled";
  note: string | null;
};

type Assignee = { id: string; full_name: string; role: string; is_active: boolean };

function FollowupStatusActions({ followup }: { followup: Followup }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function updateStatus(status: "completed" | "cancelled") {
    startTransition(async () => {
      const result = await updateLeadFollowupStatusAction(followup.id, status);
      if (result.error) toast.error(result.error);
      else {
        toast.success(result.success);
        router.refresh();
      }
    });
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => updateStatus("completed")}>Completar</Button>
      <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => updateStatus("cancelled")}>Cancelar</Button>
    </div>
  );
}

export function LeadFollowupList({
  followups,
  profiles,
  now,
  showLead = false,
  allowActions = true,
  emptyMessage = "No hay seguimientos en este periodo."
}: {
  followups: Followup[];
  profiles: Assignee[];
  now: string;
  showLead?: boolean;
  allowActions?: boolean;
  emptyMessage?: string;
}) {
  const profileNames = new Map(profiles.map(({ id, full_name }) => [id, full_name]));
  if (!followups.length) return <p className="text-sm text-muted-foreground">{emptyMessage}</p>;

  return (
    <div className="space-y-3">
      {followups.map((followup) => {
        const overdue = isFollowupOverdue(followup.status, followup.scheduled_at, now);
        const date = new Intl.DateTimeFormat("es-DO", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "America/Santo_Domingo"
        }).format(new Date(followup.scheduled_at));

        return (
          <Card key={followup.id} className={overdue ? "border-warning/50" : undefined}>
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">
                    {FOLLOWUP_TYPE_LABELS[followup.followup_type]} · {date}
                    {overdue ? <span className="ml-2 rounded bg-warning/10 px-2 py-0.5 text-xs text-warning">Vencido</span> : null}
                  </p>
                  {showLead ? <Link className="text-sm underline underline-offset-2" href={`/leads/${followup.lead_id}`}>{followup.lead_name ?? "Ver prospecto"}</Link> : null}
                  <p className="text-sm text-muted-foreground">
                    {profileNames.get(followup.assigned_to ?? "") ?? "Sin responsable"} · {FOLLOWUP_STATUS_LABELS[followup.status]}
                  </p>
                  {followup.note ? <p className="whitespace-pre-wrap text-sm">{followup.note}</p> : null}
                </div>
                {allowActions && followup.status === "pending" ? <FollowupStatusActions followup={followup} /> : null}
              </div>
              {allowActions && followup.status === "pending" ? (
                <details className="text-sm">
                  <summary className="w-fit cursor-pointer underline underline-offset-2">Reprogramar o editar</summary>
                  <div className="mt-3">
                    <LeadFollowupForm leadId={followup.lead_id} followup={followup} assignees={profiles} />
                  </div>
                </details>
              ) : null}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
