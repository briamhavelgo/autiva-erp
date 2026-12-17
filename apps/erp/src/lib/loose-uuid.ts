/**
 * Valida que un texto tenga forma de UUID (8-4-4-4-12 hex), sin exigir los bits
 * de versión/variante RFC 4122. `z.string().uuid()` de Zod 4 rechaza UUIDs
 * determinísticos como los del catálogo contable del seed
 * (`d0000000-0000-0000-0001-000000005101`), que la base acepta sin problema.
 * La existencia y pertenencia real del registro se comprueban siempre aparte.
 */
const UUID_SHAPE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function isLooseUuid(value: string): boolean {
  return UUID_SHAPE.test(value);
}
