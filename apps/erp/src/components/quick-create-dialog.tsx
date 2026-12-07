"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@autiva/ui/components";
import type { ActionResult } from "@/lib/use-toast-action";

/**
 * Diálogo de alta rápida: crea el dato que falta desde el formulario que lo necesita, sin salir de la pantalla.
 *
 * - Los campos van como `children`; el diálogo se encarga del envío, del aviso, de los errores y del cierre.
 * - `getCreated` convierte la respuesta de la acción (y lo que se envió) en la opción nueva; con ella se llama a
 *   `onCreated` para que el formulario padre agregue la opción a su selector y la deje seleccionada.
 * - Es seguro montarlo dentro del `<form>` del padre: el envío del diálogo no sube por el árbol de React (ver
 *   `onSubmit`). Aun así, donde el padre sea una pantalla completa conviene montarlo al final, fuera del formulario.
 */
export function QuickCreateDialog<T, R extends ActionResult = ActionResult>({
  open,
  onOpenChange,
  title,
  description,
  submitLabel,
  action,
  getCreated,
  onCreated,
  children,
  errorExtra,
  silentError,
  showCancel = false
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  submitLabel: string;
  action: (prev: ActionResult, formData: FormData) => Promise<R>;
  /** Devuelve el dato creado, o `undefined` si la respuesta no trae uno (el diálogo se queda abierto). */
  getCreated: (result: R, submitted: FormData) => T | undefined;
  onCreated: (created: T) => void;
  children: ReactNode;
  /** Contenido extra bajo el mensaje de error, por ejemplo «Usar el proveedor que ya existe». */
  errorExtra?: (result: R, close: () => void) => ReactNode;
  /** `true` para no mostrar el aviso de error cuando el propio diálogo ya ofrece otra salida. */
  silentError?: (result: R) => boolean;
  showCancel?: boolean;
}) {
  // Las acciones de servidor se declaran como `ActionResult`; `R` es la forma real de la respuesta (con el dato creado).
  const [actionState, submit, pending] = useActionState(async (prev: ActionResult, formData: FormData): Promise<ActionResult> => {
    const result = await action(prev, formData);
    if (result?.error && !silentError?.(result)) toast.error(result.error);
    if (result?.success) toast.success(result.success);
    return result;
  }, {});
  const state = actionState as R;
  const [errorVisible, setErrorVisible] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const submitted = useRef<FormData | null>(null);
  const callbacks = useRef({ getCreated, onCreated, onOpenChange });

  useEffect(() => {
    callbacks.current = { getCreated, onCreated, onOpenChange };
  });

  // Depende del resultado completo: dos altas seguidas con el mismo mensaje deben cerrar el diálogo las dos veces.
  useEffect(() => {
    if (!submitted.current) return;
    if (state.success) {
      const created = callbacks.current.getCreated(state, submitted.current);
      if (created !== undefined) {
        callbacks.current.onCreated(created);
        callbacks.current.onOpenChange(false);
        submitted.current = null;
        setFormKey((key) => key + 1);
      }
    }
    setErrorVisible(Boolean(state.error));
  }, [state]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Al reabrir no se muestra el error del intento anterior.
        if (next) setErrorVisible(false);
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <form
          key={formKey}
          onSubmit={(event) => {
            // El diálogo se dibuja en un portal, pero sus eventos de React siguen subiendo por el árbol: sin esto, el
            // envío llegaría al formulario del padre y lo enviaría también.
            event.preventDefault();
            event.stopPropagation();
            const formData = new FormData(event.currentTarget);
            submitted.current = formData;
            startTransition(() => submit(formData));
          }}
          className="space-y-4"
        >
          {state.error && errorVisible ? (
            <div role="alert" className="space-y-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <p>{state.error}</p>
              {errorExtra?.(state, () => onOpenChange(false))}
            </div>
          ) : null}
          {children}
          <DialogFooter className="gap-2">
            {showCancel ? <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button> : null}
            <Button type="submit" disabled={pending}>{pending ? "Guardando…" : submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
