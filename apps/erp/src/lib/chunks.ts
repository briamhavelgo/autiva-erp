/** PostgREST limita el largo de la URL: las listas de ids se consultan por partes. */
export const QUERY_CHUNK = 100;

export function chunks<T>(items: readonly T[], size = QUERY_CHUNK): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size));
  return out;
}
