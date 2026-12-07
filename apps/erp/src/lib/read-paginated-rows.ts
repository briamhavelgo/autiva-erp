type PageResponse<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

export function splitIntoChunks<T>(values: T[], size: number): T[][] {
  if (!Number.isInteger(size) || size < 1) throw new Error("size debe ser un entero positivo");
  const chunks: T[][] = [];
  for (let index = 0; index < values.length; index += size) chunks.push(values.slice(index, index + size));
  return chunks;
}

export async function readPaginatedRows<T>(
  readPage: (from: number, to: number) => PromiseLike<PageResponse<T>>,
  pageSize = 1000,
  maxRows = 10_000,
  options: { failOnIncomplete?: boolean } = {}
): Promise<T[]> {
  if (!Number.isInteger(pageSize) || pageSize < 1 || !Number.isInteger(maxRows) || maxRows < 1) {
    throw new Error("pageSize y maxRows deben ser enteros positivos");
  }

  const rows: T[] = [];
  for (let offset = 0; offset <= maxRows; offset += pageSize) {
    const limit = Math.min(pageSize, maxRows + 1 - offset);
    const { data, error } = await readPage(offset, offset + limit - 1);
    if (error) throw new Error(error.message);
    if (data === null && options.failOnIncomplete) throw new Error("No se pudo completar la lectura paginada.");
    const page = data ?? [];
    rows.push(...page);
    if (options.failOnIncomplete && rows.length > maxRows) throw new Error(`La consulta supera el máximo de ${maxRows} filas.`);
    if (page.length < limit) return rows;
  }
  return rows;
}

export const CXC_STRICT_MAX_ROWS = 100_000;

/**
 * Lee hasta `cap` filas por páginas (PostgREST corta cada respuesta en 1000) y avisa si había más. Lee una fila de
 * más para saber si hubo recorte sin contarlas todas; rechaza respuestas nulas o con error para no ocultar fallos.
 */
export async function readCappedRows<T>(
  readPage: (from: number, to: number) => PromiseLike<PageResponse<T>>,
  cap: number,
  pageSize = 1000
): Promise<{ data: T[]; truncated: boolean }> {
  const rows = await readPaginatedRows(
    async (from, to) => {
      const response = await readPage(from, to);
      if (!response.error && response.data === null) {
        throw new Error("No se pudo completar la lectura paginada.");
      }
      return response;
    },
    Math.min(pageSize, cap + 1),
    cap
  );
  return rows.length > cap ? { data: rows.slice(0, cap), truncated: true } : { data: rows, truncated: false };
}

/** Tope de filas de cada listado de Finanzas (movimientos, cuentas por cobrar y por pagar). */
export const FINANCE_LIST_CAP = 1000;
