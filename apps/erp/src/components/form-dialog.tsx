"use client";

import { startTransition, useEffect, useState, type ReactNode } from "react";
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
  defaultOpen = false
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
}) {
  const { state, submit, pending } = useToastAction(action);
  const [open, setOpen] = useState(defaultOpen);

  useEffect(() => {
    if (state.success) {
      setOpen(false);
      onSuccess?.();
    }
  }, [state.success, onSuccess]);

  useEffect(() => {
    setOpen(defaultOpen);
  }, [defaultOpen]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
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
          {state.error ? (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p>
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
