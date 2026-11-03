"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Archive, ArchiveRestore } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@autiva/ui/components";
import { archiveLeadAction, restoreLeadAction } from "@/app/(app)/leads/actions";

type ArchivedLead = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  stageLabel: string;
  archivedAtLabel: string;
};

export function ArchivedLeads({ leads }: { leads: ArchivedLead[] }) {
  if (!leads.length) {
    return <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No hay prospectos archivados.</p>;
  }

  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {leads.map((lead) => (
        <li key={lead.id} className="flex min-w-0 items-center justify-between gap-3 rounded-lg border bg-card p-4">
          <div className="min-w-0">
            <Link href={`/leads/${lead.id}`} className="truncate text-sm font-medium underline-offset-4 hover:underline">
              {lead.name}
            </Link>
            <p className="truncate text-xs text-muted-foreground">
              {[lead.phone, lead.email].filter(Boolean).join(" · ") || "Sin contacto"}
            </p>
            <p className="text-xs text-muted-foreground">
              Archivado {lead.archivedAtLabel} · {lead.stageLabel}
            </p>
          </div>
          <LeadArchiveControl leadId={lead.id} archived />
        </li>
      ))}
    </ul>
  );
}

export function LeadArchiveControl({ leadId, archived = false }: { leadId: string; archived?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const action = archived ? restoreLeadAction : archiveLeadAction;

  const update = () => {
    startTransition(async () => {
      const result = await action(leadId);
      if (result.error) toast.error(result.error);
      else toast.success(result.success ?? (archived ? "Prospecto restaurado" : "Prospecto archivado"));
      router.refresh();
    });
  };

  return (
    <Button type="button" variant={archived ? "outline" : "destructive"} size="sm" disabled={pending} onClick={update}>
      {archived ? <ArchiveRestore /> : <Archive />}
      {archived ? "Restaurar" : "Archivar"}
    </Button>
  );
}
