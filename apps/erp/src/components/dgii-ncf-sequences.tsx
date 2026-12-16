import type { NcfSequenceSummary, NcfTypeSequence } from "@/lib/dgii-ncf-sequence";

function gapLabel(entry: NcfTypeSequence): string {
  const ranges = entry.gaps.map((gap) => (gap.from === gap.to ? gap.from : `${gap.from} a ${gap.to}`)).join(", ");
  return `${entry.missing} ${entry.missing === 1 ? "número falta" : "números faltan"} en la secuencia: ${ranges}${entry.gapsTruncated ? " y más tramos" : ""}.`;
}

/**
 * Rango, cantidad y huecos de la secuencia de cada tipo de comprobante en la vista previa del 607/608.
 * `showGaps` se apaga en el 608: allí solo se listan anulados, y los números entre ellos no son faltantes.
 */
export function DgiiNcfSequences({ sequences, showGaps, gapsNote, ecfExcluded = true }: { sequences?: NcfSequenceSummary; showGaps: boolean; gapsNote?: string; /** El 607/608 excluyen el e-CF; el 606 incluye los E31 aceptados. */ ecfExcluded?: boolean }) {
  if (!sequences || (!sequences.types.length && !sequences.malformed.length)) return null;
  return (
    <div className="space-y-2 rounded-md border bg-muted/30 p-3">
      <h4 className="text-sm font-semibold">Secuencias por tipo de comprobante</h4>
      {sequences.types.length ? (
        <ul className="space-y-2 text-xs">
          {sequences.types.map((entry) => (
            <li key={`${entry.issuer ?? ""}-${entry.type}`} className="space-y-0.5">
              <p>
                <span className="font-mono font-semibold">{entry.type}</span>
                {entry.issuer ? <> · Emisor <span className="font-mono">{entry.issuer}</span></> : null}
                {" "}· {entry.count} {entry.count === 1 ? "comprobante" : "comprobantes"} · del <span className="font-mono">{entry.first}</span> al <span className="font-mono">{entry.last}</span>
                {entry.electronic && ecfExcluded ? <span className="text-muted-foreground"> · e-CF: no entra al TXT</span> : null}
              </p>
              {showGaps ? (
                entry.missing ? <p className="break-words text-warning">{gapLabel(entry)}</p> : <p className="text-muted-foreground">Sin huecos en la secuencia.</p>
              ) : null}
              {entry.duplicates ? <p className="text-warning">{entry.duplicates} {entry.duplicates === 1 ? "NCF repetido" : "NCF repetidos"} en este tipo.</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {sequences.malformed.length ? (
        <p className="break-words text-xs text-warning">NCF con formato no reconocido (no entran en las secuencias): {sequences.malformed.join(", ")}.</p>
      ) : null}
      {gapsNote ? <p className="text-xs text-muted-foreground">{gapsNote}</p> : null}
    </div>
  );
}
