import { Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { fmtDateTime } from "@/lib/format";
import {
  EXIT_EVIDENCE_PHASE_LABELS, MAX_EVIDENCES_PER_PHASE, type ExitEvidencePhase
} from "@/lib/vehicle-exit-evidences";
import { ExitEvidencesDialog } from "./exit-evidences-dialog";

export interface ExitEvidenceItem {
  id: string;
  phase: string;
  file_name: string;
  note: string | null;
  created_at: string;
}

function PhaseSection({
  exitId, conduceNo, phase, items, canAdd, unavailableReason
}: {
  exitId: string;
  conduceNo: string;
  phase: ExitEvidencePhase;
  items: ExitEvidenceItem[];
  canAdd: boolean;
  /** Si hay texto, no se pueden agregar fotos a esta etapa (por ejemplo, el vehículo aún no regresa). */
  unavailableReason: string | null;
}) {
  return (
    <section aria-label={`Fotos ${EXIT_EVIDENCE_PHASE_LABELS[phase].toLowerCase()}`} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {EXIT_EVIDENCE_PHASE_LABELS[phase]} <span className="font-normal text-muted-foreground">({items.length}/{MAX_EVIDENCES_PER_PHASE})</span>
        </h3>
        {canAdd && !unavailableReason && items.length < MAX_EVIDENCES_PER_PHASE ? (
          <ExitEvidencesDialog exitId={exitId} conduceNo={conduceNo} phase={phase} />
        ) : null}
      </div>
      {items.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {items.map((item) => (
            <li key={item.id} className="space-y-1">
              <a href={`/api/conduces/${exitId}/evidences/${item.id}`} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-md border bg-muted">
                {/* Foto privada servida por la ruta autenticada del conduce: next/image no aplica. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/conduces/${exitId}/evidences/${item.id}`} alt={item.note || item.file_name} loading="lazy" className="aspect-video w-full object-cover" />
              </a>
              <p className="text-xs text-muted-foreground">
                {fmtDateTime(item.created_at)}
                {item.note ? ` · ${item.note}` : ""}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{unavailableReason ?? "Todavía no hay fotos."}</p>
      )}
    </section>
  );
}

/** Fotos del conduce: las de la salida y las del regreso, cada una con su botón para agregar. */
export function ExitEvidencesCard({
  exitId, conduceNo, evidences, canAdd, returned, voided
}: {
  exitId: string;
  conduceNo: string;
  evidences: ExitEvidenceItem[];
  canAdd: boolean;
  returned: boolean;
  voided: boolean;
}) {
  const allowAdd = canAdd && !voided;
  return (
    <Card className="lg:col-span-2">
      <CardHeader><CardTitle>Fotos del conduce</CardTitle></CardHeader>
      <CardContent className="grid gap-6 md:grid-cols-2">
        <PhaseSection
          exitId={exitId}
          conduceNo={conduceNo}
          phase="out"
          items={evidences.filter((item) => item.phase === "out")}
          canAdd={allowAdd}
          unavailableReason={null}
        />
        <PhaseSection
          exitId={exitId}
          conduceNo={conduceNo}
          phase="return"
          items={evidences.filter((item) => item.phase === "return")}
          canAdd={allowAdd}
          unavailableReason={returned ? null : "Las fotos de regreso se agregan cuando el vehículo regresa."}
        />
      </CardContent>
    </Card>
  );
}
