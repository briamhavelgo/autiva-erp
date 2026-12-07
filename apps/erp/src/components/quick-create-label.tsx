"use client";

import type { ReactNode } from "react";
import { Button, Label } from "@autiva/ui/components";

/**
 * Etiqueta de un campo con el acceso «＋ Nuevo» al lado: abre el diálogo de alta del dato que falta. Es un botón visible
 * y no el texto de la etiqueta, para que se vea que existe y se pueda usar con teclado y lector de pantalla.
 */
export function QuickCreateLabel({
  htmlFor,
  children,
  onCreate,
  createLabel = "Nuevo",
  disabled
}: {
  htmlFor?: string;
  children: ReactNode;
  onCreate: () => void;
  /** Lo que se crea, en una palabra: «Nuevo», «Nueva». Se lee junto con el nombre del campo. */
  createLabel?: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <Label htmlFor={htmlFor}>{children}</Label>
      <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" disabled={disabled} onClick={onCreate}>
        ＋ {createLabel}
      </Button>
    </div>
  );
}
