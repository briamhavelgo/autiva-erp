"use client";

import { useCallback, useMemo, useState } from "react";
import { addCreatedOption, mergeCreatedOptions, type QuickCreateOption } from "@/lib/quick-create";

/**
 * Estado de un selector con alta rápida: si el diálogo está abierto, las opciones (las de la página más las creadas) y
 * `add`, que se pasa a `onCreated` del diálogo. Quien lo usa deja seleccionado el dato nuevo con su propio estado.
 */
export function useQuickCreate<T extends QuickCreateOption>(base: readonly T[]) {
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<T[]>([]);
  const options = useMemo(() => mergeCreatedOptions(base, created), [base, created]);
  const add = useCallback((item: T) => setCreated((current) => addCreatedOption(current, item)), []);
  return { open, setOpen, options, add };
}
