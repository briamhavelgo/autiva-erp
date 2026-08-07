"use client";

import { type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from "@autiva/ui/components";
import { cn } from "@autiva/ui/lib/utils";

export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel = "Confirmar",
  destructive = false,
  action,
  hiddenInputs = []
}: {
  trigger: ReactNode;
  title: string;
  description?: string;
  confirmLabel?: string;
  destructive?: boolean;
  action: (formData: FormData) => void | Promise<void>;
  hiddenInputs?: { name: string; value: string }[];
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <form action={action}>
            {hiddenInputs.map((h) => (
              <input key={h.name} type="hidden" name={h.name} value={h.value} />
            ))}
            <AlertDialogAction
              type="submit"
              className={cn(
                destructive &&
                  "bg-destructive text-destructive-foreground hover:bg-destructive/90 shadow-none"
              )}
            >
              {confirmLabel}
            </AlertDialogAction>
          </form>
        </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
  );
}
