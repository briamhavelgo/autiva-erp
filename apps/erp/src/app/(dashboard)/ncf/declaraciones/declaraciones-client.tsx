"use client";

import { useRouter } from "next/navigation";
import { Button, Input, Label } from "@autiva/ui/components";
import { fmtMoney } from "@/lib/format";
import { computeIt1Totals } from "@/lib/it1";
import { triggerDownload } from "@/lib/templates/excel-generator";

export interface DeclaracionesSummary {
  period: string;
  itbisVentas: number;
  itbisComprasFacturado: number;
  itbisLlevadoAlCosto: number;
  itbisProporcionalidad: number;
  itbisPercibido: number;
  isrPercibido: number;
  itbisRetenidoATerceros: number;
  itbisRetenidoPorTerceros: number;
  isrRetenidoATerceros: number;
  isrPorTipo: Array<{ tipo: number; count: number; total: number }>;
}

export function DeclaracionesClient({ summary }: { summary: DeclaracionesSummary }) {
  const router = useRouter();
  const { itbisAdelantar, itbisAPagar } = computeIt1Totals(summary);

  const [year, month] = [summary.period.slice(0, 4), summary.period.slice(4, 6)];

  function exportCsv() {
    const rows: string[][] = [
      ["Resumen", "Concepto", "Monto DOP"],
      ["IT-1", "ITBIS cobrado en ventas", summary.itbisVentas.toFixed(2)],
      ["IT-1", "ITBIS facturado en compras", summary.itbisComprasFacturado.toFixed(2)],
      ["IT-1", "ITBIS adelantar", itbisAdelantar.toFixed(2)],
      ["IT-1", "ITBIS proporcionalidad", summary.itbisProporcionalidad.toFixed(2)],
      ["IT-1", "ITBIS llevado al costo", summary.itbisLlevadoAlCosto.toFixed(2)],
      ["IT-1", "ITBIS percibido", summary.itbisPercibido.toFixed(2)],
      ["IT-1", "ITBIS retenido por terceros", summary.itbisRetenidoPorTerceros.toFixed(2)],
      ["IT-1", "ITBIS estimado a pagar", itbisAPagar.toFixed(2)],
      ["IR-17", "ITBIS retenido a terceros", summary.itbisRetenidoATerceros.toFixed(2)],
      ["IR-17", "ISR retenido a terceros", summary.isrRetenidoATerceros.toFixed(2)],
      ...summary.isrPorTipo.map((row) => ["IR-17", `ISR retenido tipo ${row.tipo} (${row.count} pagos)`, row.total.toFixed(2)])
    ];
    const csv = rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\r\n") + "\r\n";
    triggerDownload(new TextEncoder().encode(csv), `declaraciones_${summary.period}.csv`, "text/csv;charset=utf-8");
  }

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-info/30 bg-info/5 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1">
            <Label htmlFor="declaraciones-period">Período</Label>
            <Input
              id="declaraciones-period"
              type="month"
              defaultValue={`${year}-${month}`}
              onChange={(event) => {
                if (event.target.value) router.push(`/ncf/declaraciones?period=${event.target.value.replace("-", "")}`);
              }}
            />
          </div>
          <Button variant="outline" onClick={exportCsv}>Descargar CSV</Button>
        </div>
        <p className="max-w-md text-xs text-muted-foreground">
          Cifras estimadas desde los datos registrados en el sistema; sirven de prellenado para IT-1 (día 20) e IR-17.
          Verifica con tu contador antes de presentar.
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <article className="space-y-3 rounded-lg border p-4">
          <h2 className="font-semibold">IT-1 · ITBIS del período</h2>
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between"><dt>ITBIS cobrado en ventas</dt><dd>{fmtMoney(summary.itbisVentas, "DOP")}</dd></div>
            <div className="flex justify-between"><dt>ITBIS facturado en compras</dt><dd>{fmtMoney(summary.itbisComprasFacturado, "DOP")}</dd></div>
            <div className="flex justify-between text-muted-foreground"><dt>ITBIS adelantar (crédito)</dt><dd>{fmtMoney(itbisAdelantar, "DOP")}</dd></div>
            <div className="flex justify-between"><dt>ITBIS proporcionalidad</dt><dd>{fmtMoney(summary.itbisProporcionalidad, "DOP")}</dd></div>
            <div className="flex justify-between"><dt>ITBIS llevado al costo</dt><dd>{fmtMoney(summary.itbisLlevadoAlCosto, "DOP")}</dd></div>
            <div className="flex justify-between"><dt>ITBIS percibido</dt><dd>{fmtMoney(summary.itbisPercibido, "DOP")}</dd></div>
            <div className="flex justify-between"><dt>ITBIS retenido por terceros</dt><dd>{fmtMoney(summary.itbisRetenidoPorTerceros, "DOP")}</dd></div>
            <div className="flex justify-between border-t pt-1 font-semibold"><dt>Estimado a pagar</dt><dd>{fmtMoney(itbisAPagar, "DOP")}</dd></div>
          </dl>
        </article>

        <article className="space-y-3 rounded-lg border p-4">
          <h2 className="font-semibold">IR-17 · Retenciones a terceros</h2>
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between"><dt>ITBIS retenido</dt><dd>{fmtMoney(summary.itbisRetenidoATerceros, "DOP")}</dd></div>
            <div className="flex justify-between"><dt>ISR retenido</dt><dd>{fmtMoney(summary.isrRetenidoATerceros, "DOP")}</dd></div>
            <div className="flex justify-between"><dt>ISR percibido</dt><dd>{fmtMoney(summary.isrPercibido, "DOP")}</dd></div>
          </dl>
          {summary.isrPorTipo.length ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground"><th className="py-1">Tipo</th><th className="py-1 text-right">Pagos</th><th className="py-1 text-right">Retenido</th></tr>
              </thead>
              <tbody>
                {summary.isrPorTipo.map((row) => (
                  <tr key={row.tipo} className="border-b last:border-0">
                    <td className="py-1">Tipo {row.tipo}</td>
                    <td className="py-1 text-right">{row.count}</td>
                    <td className="py-1 text-right">{fmtMoney(row.total, "DOP")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-muted-foreground">Sin retenciones de ISR registradas en el período.</p>
          )}
        </article>
      </section>
    </div>
  );
}
