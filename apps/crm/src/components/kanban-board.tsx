"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import type { LeadStage } from "@autiva/database";
import { Badge, Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { moveLeadStageAction, deleteLeadAction } from "@/app/(app)/leads/actions";
import { fmtMoney } from "@/lib/format";

export const LEAD_STAGES: { key: LeadStage; label: string }[] = [
  { key: "new", label: "Nuevo" },
  { key: "contacted", label: "Contactado" },
  { key: "qualified", label: "Calificado" },
  { key: "proposal", label: "Propuesta" },
  { key: "negotiation", label: "Negociación" },
  { key: "won", label: "Ganado" },
  { key: "lost", label: "Perdido" }
];

export interface KanbanLead {
  id: string;
  stage: LeadStage;
  name: string;
  phone: string | null;
  email: string | null;
  interest_make: string | null;
  interest_model: string | null;
  budget: number | null;
  amount: number | null;
}

export function KanbanBoard({ leads }: { leads: KanbanLead[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const byStage = new Map<LeadStage, KanbanLead[]>();
  for (const s of LEAD_STAGES) byStage.set(s.key, []);
  for (const l of leads) byStage.get(l.stage)?.push(l);

  const move = (id: string, stage: string) => {
    startTransition(async () => {
      const res = await moveLeadStageAction(id, stage as LeadStage);
      if (res.error) toast.error(res.error);
      router.refresh();
    });
  };

  const remove = (id: string) => {
    startTransition(async () => {
      const res = await deleteLeadAction(id);
      if (res.error) toast.error(res.error);
      router.refresh();
    });
  };

  return (
    <div className="flex gap-4 overflow-x-auto pb-4">
      {LEAD_STAGES.map(({ key, label }) => {
        const items = byStage.get(key) ?? [];
        return (
          <div key={key} className="flex w-72 shrink-0 flex-col rounded-lg border bg-muted/40">
            <div className="flex items-center justify-between px-3 py-2">
              <p className="text-sm font-semibold">{label}</p>
              <Badge variant="outline">{items.length}</Badge>
            </div>
            <div className="flex flex-1 flex-col gap-2 p-2">
              {items.map((lead) => (
                <div key={lead.id} className="rounded-md border bg-card p-3 shadow-sm">
                  <p className="text-sm font-medium">{lead.name}</p>
                  <p className="mt-0.5 break-words text-xs text-muted-foreground" title={lead.email ?? undefined}>
                    {[lead.phone, lead.email].filter(Boolean).join(" · ") || "Sin contacto"}
                  </p>
                  {lead.interest_make || lead.interest_model ? (
                    <div className="mt-1 text-xs">
                      <Badge variant="secondary" className="mr-1">
                        {[lead.interest_make, lead.interest_model].filter(Boolean).join(" ")}
                      </Badge>
                    </div>
                  ) : null}
                  {lead.budget ? <p className="mt-1 text-xs text-muted-foreground">Presupuesto: {fmtMoney(lead.budget)}</p> : null}
                  {lead.amount ? <p className="text-xs font-semibold">Oferta: {fmtMoney(lead.amount)}</p> : null}
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <Select value={lead.stage} onValueChange={(v) => move(lead.id, v)} disabled={pending}>
                      <SelectTrigger className="h-7 w-32 text-xs" aria-label={`Etapa de ${lead.name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LEAD_STAGES.map((s) => (
                          <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button variant="ghost" size="iconSm" onClick={() => remove(lead.id)} disabled={pending} aria-label="Eliminar lead">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
              {!items.length ? (
                <div className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                  Vacío
                </div>
              ) : null}
            </div>
          </div>
        );
      })}
      <Button asChild variant="outline" className="ml-2 h-10 shrink-0">
        <a href="/leads/new"><Plus /> Nuevo lead</a>
      </Button>
    </div>
  );
}
