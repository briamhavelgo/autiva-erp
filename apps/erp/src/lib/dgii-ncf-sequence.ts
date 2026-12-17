/**
 * Resumen de secuencias de comprobantes (NCF / e-CF) por tipo para la vista previa
 * de los formatos 607 y 608. Puro y determinístico; sin acceso a DB ni red.
 *
 * Formato del NCF:
 * - Impreso:    `B` + tipo de 2 dígitos + secuencia de 8 dígitos  (p. ej. B0100000012).
 * - Electrónico: `E` + tipo de 2 dígitos + secuencia de 10 dígitos (p. ej. E310000000012).
 * El «tipo de comprobante» es el prefijo de 3 caracteres (B01, E31…). Cualquier otro
 * texto se reporta como mal formado y no entra en el cálculo de huecos.
 */

export type NcfSequenceGap = {
  /** Primer NCF que falta del tramo. */
  from: string;
  /** Último NCF que falta del tramo (igual a `from` si falta uno solo). */
  to: string;
  /** Cuántos números faltan en el tramo. */
  count: number;
};

export type NcfTypeSequence = {
  /** Prefijo de 3 caracteres: B01, B02, E31… */
  type: string;
  /** Emisor (RNC/cédula) cuando las secuencias se agrupan por proveedor, como en el 606. */
  issuer?: string;
  /** `true` para e-CF (prefijo E). */
  electronic: boolean;
  first: string;
  last: string;
  /** Comprobantes distintos de este tipo. */
  count: number;
  /** Total de números que faltan entre el primero y el último. */
  missing: number;
  /** Tramos que faltan, del menor al mayor; se limita a `MAX_GAP_RANGES`. */
  gaps: NcfSequenceGap[];
  /** `true` si hay más tramos de los que se listan en `gaps` (`missing` sigue siendo el total real). */
  gapsTruncated: boolean;
  /** NCF repetidos (apariciones sobrantes) dentro del mismo tipo. */
  duplicates: number;
};

export type NcfSequenceSummary = {
  types: NcfTypeSequence[];
  /** NCF que no tienen el formato B+10 dígitos ni E+12 dígitos; no entran en los tipos. */
  malformed: string[];
};

/** Máximo de tramos de huecos que se devuelven por tipo para no inflar la respuesta. */
export const MAX_GAP_RANGES = 50;

const PRINTED_NCF = /^(B\d{2})(\d{8})$/;
const ELECTRONIC_NCF = /^(E\d{2})(\d{10})$/;

type ParsedNcf = { type: string; sequence: number; width: number };

function parseNcf(value: string): ParsedNcf | null {
  const printed = PRINTED_NCF.exec(value);
  if (printed) return { type: printed[1]!, sequence: Number(printed[2]), width: 8 };
  const electronic = ELECTRONIC_NCF.exec(value);
  if (electronic) return { type: electronic[1]!, sequence: Number(electronic[2]), width: 10 };
  return null;
}

function formatNcf(type: string, sequence: number, width: number): string {
  return `${type}${String(sequence).padStart(width, "0")}`;
}

export function summarizeNcfSequences(ncfs: readonly string[]): NcfSequenceSummary {
  const malformed: string[] = [];
  const byType = new Map<string, { width: number; sequences: number[] }>();

  for (const raw of ncfs) {
    const ncf = String(raw ?? "").trim();
    const parsed = parseNcf(ncf);
    if (!parsed) {
      malformed.push(String(raw ?? ""));
      continue;
    }
    const bucket = byType.get(parsed.type) ?? { width: parsed.width, sequences: [] };
    bucket.sequences.push(parsed.sequence);
    byType.set(parsed.type, bucket);
  }

  const types: NcfTypeSequence[] = [...byType.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([type, { width, sequences }]) => {
      const sorted = [...sequences].sort((a, b) => a - b);
      const distinct = sorted.filter((value, index) => index === 0 || value !== sorted[index - 1]);

      const allGaps: NcfSequenceGap[] = [];
      let missing = 0;
      for (let index = 1; index < distinct.length; index += 1) {
        const previous = distinct[index - 1]!;
        const current = distinct[index]!;
        const hole = current - previous - 1;
        if (hole <= 0) continue;
        missing += hole;
        allGaps.push({
          from: formatNcf(type, previous + 1, width),
          to: formatNcf(type, current - 1, width),
          count: hole
        });
      }

      return {
        type,
        electronic: type.startsWith("E"),
        first: formatNcf(type, distinct[0]!, width),
        last: formatNcf(type, distinct[distinct.length - 1]!, width),
        count: distinct.length,
        missing,
        gaps: allGaps.slice(0, MAX_GAP_RANGES),
        gapsTruncated: allGaps.length > MAX_GAP_RANGES,
        duplicates: sorted.length - distinct.length
      };
    });

  return { types, malformed };
}

/**
 * Igual que `summarizeNcfSequences` pero agrupando por emisor: en el 606 dos proveedores
 * pueden usar legalmente el mismo NCF (el TXT los distingue por la columna del RNC), así que
 * los huecos y repetidos se calculan dentro de cada emisor y no entre proveedores distintos.
 */
export function summarizeNcfSequencesByIssuer(rows: readonly { issuer: string; ncf: string }[]): NcfSequenceSummary {
  const byIssuer = new Map<string, string[]>();
  for (const row of rows) {
    const issuer = row.issuer.trim();
    const list = byIssuer.get(issuer) ?? [];
    list.push(row.ncf);
    byIssuer.set(issuer, list);
  }
  const types: NcfTypeSequence[] = [];
  const malformed: string[] = [];
  for (const [issuer, ncfs] of [...byIssuer.entries()].sort(([left], [right]) => left.localeCompare(right))) {
    const summary = summarizeNcfSequences(ncfs);
    types.push(...summary.types.map((entry) => ({ ...entry, issuer })));
    malformed.push(...summary.malformed);
  }
  return { types, malformed };
}
