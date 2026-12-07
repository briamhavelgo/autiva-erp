"use client";

import { useActionState } from "react";
import { retryDocumentAccountingEventAction } from "@/app/(dashboard)/accounting/actions";

export function RetryAccountingEventButton({
  eventId,
  sourceType,
  sourceId
}: {
  eventId: string;
  sourceType: string;
  sourceId: string;
}) {
  const [state, action, pending] = useActionState(retryDocumentAccountingEventAction, {});
  return (
    <form action={action} className="inline-flex items-center gap-2">
      <input type="hidden" name="event_id" value={eventId} />
      <input type="hidden" name="source_type" value={sourceType} />
      <input type="hidden" name="source_id" value={sourceId} />
      <button type="submit" disabled={pending} className="underline underline-offset-4 disabled:opacity-50">
        {pending ? "Reintentando…" : "Reintentar"}
      </button>
      {state.error ? <span role="alert">{state.error}</span> : null}
      {state.success ? <span role="status">{state.success}</span> : null}
    </form>
  );
}
