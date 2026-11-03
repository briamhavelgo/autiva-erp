"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, Plus } from "lucide-react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea
} from "@autiva/ui/components";
import { archiveLeadAction, moveLeadStageAction } from "@/app/(app)/leads/actions";
import type { LeadStageConfig } from "@/lib/lead-pipeline";
import { LEAD_SOURCE_OPTIONS } from "@/lib/lead-pipeline";
import { fmtMoney } from "@/lib/format";

export interface KanbanLead {
  id: string;
  stage: string;
  name: string;
  phone: string | null;
  email: string | null;
  interest_make: string | null;
  interest_model: string | null;
  budget: number | null;
  budget_currency: "DOP" | "USD";
  amount: number | null;
  amount_currency: "DOP" | "USD";
  assigned_to_name: string | null;
  source: string;
}

export function KanbanBoard({ leads, stages }: { leads: KanbanLead[]; stages: LeadStageConfig[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [lossPrompt, setLossPrompt] = useState<{ leadId: string; stageKey: string } | null>(null);
  const [lossReason, setLossReason] = useState("");
  const byStage = new Map(stages.map((stage) => [stage.stage_key, [] as KanbanLead[]]));
  for (const lead of leads) byStage.get(lead.stage)?.push(lead);

  const commitMove = (leadId: string, stageKey: string, reason = "") => {
    startTransition(async () => {
      const result = await moveLeadStageAction(leadId, stageKey, reason);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      setLossPrompt(null);
      setLossReason("");
      router.refresh();
    });
  };

  const requestMove = (leadId: string, stageKey: string) => {
    const lead = leads.find((item) => item.id === leadId);
    const target = stages.find((item) => item.stage_key === stageKey);
    const current = stages.find((item) => item.stage_key === lead?.stage);
    if (!lead || !target || target.stage_key === lead.stage) return;
    if (target.category === "lost" && current?.category !== "lost") {
      setLossPrompt({ leadId, stageKey });
      setLossReason("");
      return;
    }
    commitMove(leadId, stageKey);
  };

  const archive = (leadId: string) => {
    startTransition(async () => {
      const result = await archiveLeadAction(leadId);
      if (result.error) toast.error(result.error);
      else router.refresh();
    });
  };

  const sourceLabels = new Map<string, string>(LEAD_SOURCE_OPTIONS);
  const selectedLead = lossPrompt ? leads.find(({ id }) => id === lossPrompt.leadId) : null;

  return (
    <>
      <div className="flex gap-4 overflow-x-auto pb-4">
        {stages.map(({ stage_key: key, label }) => {
          const items = byStage.get(key) ?? [];
          return (
            <section
              key={key}
              aria-label={`${label}, ${items.length} prospectos`}
              onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = "move"; }}
              onDrop={(event) => {
                event.preventDefault();
                requestMove(event.dataTransfer.getData("text/plain"), key);
              }}
              className="flex w-72 shrink-0 flex-col rounded-lg border bg-muted/40"
            >
              <div className="flex items-center justify-between px-3 py-2">
                <h2 className="text-sm font-semibold">{label}</h2>
                <Badge variant="outline">{items.length}</Badge>
              </div>
              <div className="flex flex-1 flex-col gap-2 p-2">
                {items.map((lead) => (
                  <article
                    key={lead.id}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/plain", lead.id);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    className="cursor-grab rounded-md border bg-card p-3 shadow-sm active:cursor-grabbing"
                  >
                    <Link href={`/leads/${lead.id}`} className="text-sm font-medium hover:underline">{lead.name}</Link>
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
                    {lead.budget ? <p className="mt-1 text-xs text-muted-foreground">Presupuesto: {fmtMoney(lead.budget, lead.budget_currency)}</p> : null}
                    {lead.amount ? <p className="text-xs font-semibold">Oferta: {fmtMoney(lead.amount, lead.amount_currency)}</p> : null}
                    <p className="mt-1 text-xs text-muted-foreground">
                      {lead.assigned_to_name || "Sin responsable"} · {sourceLabels.get(lead.source) ?? lead.source}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <Select value={lead.stage} onValueChange={(value) => requestMove(lead.id, value)} disabled={pending}>
                        <SelectTrigger className="h-7 w-40 text-xs" aria-label={`Etapa de ${lead.name}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {stages.map((stage) => (
                            <SelectItem key={stage.stage_key} value={stage.stage_key}>{stage.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button type="button" variant="ghost" size="iconSm" onClick={() => archive(lead.id)} disabled={pending} aria-label={`Archivar ${lead.name}`}>
                        <Archive className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </article>
                ))}
                {!items.length ? (
                  <div className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                    Vacío
                  </div>
                ) : null}
              </div>
            </section>
          );
        })}
        <Button asChild variant="outline" className="ml-2 h-10 shrink-0">
          <Link href="/leads/new"><Plus /> Nuevo lead</Link>
        </Button>
      </div>

      <Dialog open={Boolean(lossPrompt)} onOpenChange={(open) => { if (!open && !pending) setLossPrompt(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Motivo de pérdida</DialogTitle>
            <DialogDescription>
              {selectedLead ? `Indica por qué se perdió ${selectedLead.name}.` : "Indica por qué se perdió este prospecto."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="lead-loss-reason">Motivo</Label>
            <Textarea
              id="lead-loss-reason"
              value={lossReason}
              onChange={(event) => setLossReason(event.target.value)}
              maxLength={500}
              rows={3}
              required
              autoFocus
              placeholder="Ej.: Compró en otro concesionario"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setLossPrompt(null)} disabled={pending}>Cancelar</Button>
            <Button
              type="button"
              onClick={() => lossPrompt && commitMove(lossPrompt.leadId, lossPrompt.stageKey, lossReason)}
              disabled={pending || lossReason.trim().length < 3}
            >
              {pending ? "Guardando…" : "Confirmar pérdida"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
