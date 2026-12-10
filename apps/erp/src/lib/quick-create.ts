// Alta rápida: crear el dato que falta (proveedor, cuenta, concepto, motivo…) desde el formulario que lo necesita, sin
// salir de la pantalla. Las piezas de pantalla están en `components/quick-create-dialog.tsx` y
// `components/quick-create-label.tsx`; el patrón completo se explica en `docs/alta-rapida.md`.

export interface QuickCreateOption {
  id: string;
}

/**
 * Opciones del selector: las que ya cargó la página más las que se crearon desde el diálogo. La página no se vuelve a
 * leer al crear, así que el dato nuevo se agrega aquí; si la página ya lo trae (porque se recargó), no se duplica.
 */
export function mergeCreatedOptions<T extends QuickCreateOption>(base: readonly T[], created: readonly T[]): T[] {
  const known = new Set(base.map((option) => option.id));
  return [...base, ...created.filter((option) => !known.has(option.id))];
}

/** Agrega o reemplaza (por `id`) un dato recién creado en la lista de creados. */
export function addCreatedOption<T extends QuickCreateOption>(current: readonly T[], item: T): T[] {
  return [...current.filter((option) => option.id !== item.id), item];
}

/** Motivos y otros catálogos de texto no tienen id propio en pantalla: la clave es el nombre. */
export function mergeCreatedNames(base: readonly string[], created: readonly string[]): string[] {
  const known = new Set(base.map((name) => name.toLowerCase()));
  return [...base, ...created.filter((name) => !known.has(name.toLowerCase()))];
}
