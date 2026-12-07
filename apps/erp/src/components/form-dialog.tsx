"use client";

import { startTransition, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from "@autiva/ui/components";
import { useToastAction, type ActionResult } from "@/lib/use-toast-action";

export function FormDialog({
  trigger,
  title,
  description,
  action,
  children,
  submitLabel = "Guardar",
  onSuccess,
  hiddenInputs = [],
  encType,
  defaultOpen = false,
  onOpenChange,
  contentClassName = "sm:max-w-md"
}: {
  trigger: ReactNode;
  title: string;
  description?: string;
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
  children: ReactNode;
  submitLabel?: string;
  onSuccess?: () => void;
  hiddenInputs?: { name: string; value: string }[];
  encType?: "multipart/form-data";
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Ancho del diálogo en pantallas grandes; por defecto el de un formulario corto. */
  contentClassName?: string;
}) {
  const { state, submit, pending } = useToastAction(action);
  const [open, setOpen] = useState(defaultOpen);
  const [errorVisible, setErrorVisible] = useState(false);
  const onSuccessRef = useRef(onSuccess);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
  });

  // Depende del resultado completo, no solo del texto: dos envíos seguidos con el mismo mensaje de éxito (registrar
  // dos piezas, dos reservas) deben cerrar el diálogo las dos veces.
  useEffect(() => {
    if (state.success) {
      setOpen(false);
      onSuccessRef.current?.();
    }
    setErrorVisible(Boolean(state.error));
  }, [state]);

  useEffect(() => {
    setOpen(defaultOpen);
  }, [defaultOpen]);

  // Al reabrir no se muestra el error del intento anterior.
  const handleOpenChange = (next: boolean) => {
    if (next) setErrorVisible(false);
    setOpen(next);
    onOpenChange?.(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className={`max-h-[calc(100dvh-2rem)] overflow-y-auto ${contentClassName}`}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            startTransition(() => submit(formData));
          }}
          className="space-y-4"
          encType={encType}
        >
          {hiddenInputs.map((h) => (
            <input key={h.name} type="hidden" name={h.name} value={h.value} />
          ))}
          {state.error && errorVisible ? (
            <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p>
          ) : null}
          {children}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Guardando…" : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
