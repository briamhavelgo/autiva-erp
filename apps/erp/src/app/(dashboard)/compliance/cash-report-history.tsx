import { fmtDate, fmtDateTime, fmtMoneyDecimal } from "@/lib/format";
import { CASH_REPORT_EVENT_LABELS, CASH_REPORT_STATUS_LABELS, pendingReopen, type CashReportEvent } from "@/lib/compliance-panel";

function EventLine({ event }: { event: CashReportEvent }) {
  return (
    <li className="space-y-0.5">
      <p>
        <span className="font-medium">{CASH_REPORT_EVENT_LABELS[event.event]}</span>
        <span className="text-muted-foreground"> · {fmtDateTime(event.createdAt)} · {event.actorName ?? "Usuario no identificado"}</span>
      </p>
      <p className="text-muted-foreground">
        {CASH_REPORT_STATUS_LABELS[event.status]}
        {event.status === "sent" && event.reportedOn ? ` el ${fmtDate(event.reportedOn)}` : ""}
        {event.reference ? ` · acuse ${event.reference}` : ""}
        {event.amountUsd !== null ? ` · ${fmtMoneyDecimal(event.amountUsd, "USD")}` : ""}
      </p>
      {event.note ? <p>{event.status === "not_required" ? "Análisis: " : "Nota: "}{event.note}</p> : null}
      {event.reason ? <p>Motivo de la reapertura: {event.reason}</p> : null}
    </li>
  );
}

/**
 * Historial del registro de una operación (Norma 02-2018, art. 33). Si la operación se reabrió y sigue pendiente,
 * muestra arriba el análisis que tenía y por qué se reabrió.
 */
export function CashReportHistory({ events }: { events: readonly CashReportEvent[] }) {
  const reopened = pendingReopen(events);
  return (
    <div className="mt-1 space-y-1 text-xs">
      {reopened ? (
        <div className="max-w-64 rounded-md border border-warning/40 bg-warning/10 p-2">
          <p className="font-medium">Reabierta el {fmtDate(reopened.createdAt)}{reopened.actorName ? ` por ${reopened.actorName}` : ""}</p>
          <p className="text-muted-foreground">Motivo: {reopened.reason}</p>
          {reopened.note ? <p className="text-muted-foreground">Antes se había revisado así: {reopened.note}</p> : null}
        </div>
      ) : null}
      {events.length > 1 ? (
        <details>
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Historial ({events.length})</summary>
          <ol className="mt-2 max-w-72 space-y-2 border-l pl-3">
            {events.map((event) => <EventLine key={`${event.createdAt}-${event.event}`} event={event} />)}
          </ol>
        </details>
      ) : null}
    </div>
  );
}
