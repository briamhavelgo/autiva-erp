"use client";

import { Button } from "@autiva/ui/components";

export function PrintButton() {
  return (
    <Button onClick={() => window.print()} className="print:hidden">Imprimir</Button>
  );
}

export function DownloadPdfButton({ href }: { href: string }) {
  return <Button asChild variant="outline" className="print:hidden"><a href={href}>Descargar PDF</a></Button>;
}
