"use client";

import { useActionState } from "react";
import { toast } from "sonner";

export interface ActionResult {
  error?: string;
  success?: string;
}

/**
 * useActionState + toast para acciones de servidor.
 *
 * El aviso se emite en cuanto responde la acción y no desde un efecto del componente. Cuando la acción cambia lo que
 * se ve en pantalla (cerrar o abrir una caja, por ejemplo), el componente que la lanzó se desmonta con el resultado
 * y su efecto nunca corre: el usuario no veía la confirmación ni el sobrante o faltante del arqueo.
 */
export function useToastAction(action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>) {
  const [state, submit, pending] = useActionState(async (prev: ActionResult, formData: FormData) => {
    const result = await action(prev, formData);
    if (result?.error) toast.error(result.error);
    if (result?.success) toast.success(result.success);
    return result;
  }, {});
  return { state, submit, pending };
}
