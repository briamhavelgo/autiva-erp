import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@autiva/ui/components";
import { fmtDateTime } from "@/lib/format";
import type { KycChange, KycHistoryEntry } from "@/lib/kyc-history";

function ChangeLine({ change }: { change: KycChange }) {
  if (change.kind === "changed") {
    return (
      <li>
        <span className="font-medium">{change.label}:</span>{" "}
        <span className="text-muted-foreground">{change.from}</span> → {change.to}
      </li>
    );
  }
  if (change.kind === "updated") {
    return (
      <li>
        <span className="font-medium">{change.label}:</span> <span className="text-muted-foreground">se actualizó (el número no se muestra)</span>
      </li>
    );
  }
  return (
    <li>
      <span className="font-medium">{change.label}:</span> {change.detail}
    </li>
  );
}

/** Versiones guardadas de la ficha, de la más nueva a la más vieja (Norma 02-2018, art. 33). */
export function KycHistoryCard({ entries, total }: { entries: KycHistoryEntry[]; total: number }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Historial de cambios</CardTitle>
        <CardDescription>
          Cada cambio en la ficha deja una versión con la fecha y quien lo hizo. Las versiones no se editan ni se eliminan: la Norma
          exige conservar los registros de la debida diligencia 10 años.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {entries.length === 0 ? (
          <p className="text-muted-foreground">Todavía no hay cambios registrados en la ficha de este cliente.</p>
        ) : (
          <ol className="space-y-4">
            {entries.map((entry) => (
              <li key={entry.version} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">Versión {entry.version}</Badge>
                  <span className="font-medium">{entry.eventLabel}</span>
                  <span className="text-muted-foreground">
                    {fmtDateTime(entry.changedAt)} · {entry.changedByName ?? "Usuario no identificado"}
                  </span>
                </div>
                {entry.changes.length ? (
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {entry.changes.map((change, index) => <ChangeLine key={`${change.label}-${index}`} change={change} />)}
                  </ul>
                ) : (
                  <p className="mt-2 text-muted-foreground">
                    {entry.event === "initial" ? "Punto de partida del historial: la ficha ya existía." : "Sin diferencias visibles frente a la versión anterior."}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
        {total > entries.length ? (
          <p className="text-muted-foreground">Se muestran las {entries.length} versiones más recientes de {total}. Las anteriores siguen guardadas.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
