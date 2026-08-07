"use client";

import { Button } from "@autiva/ui/components";

export function PrintButton() {
  return (
    <Button onClick={() => window.print()} className="print:hidden">
      Imprimir / PDF
    </Button>
  );
}
