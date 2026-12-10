"use client";

import { useRouter } from "next/navigation";
import { Button, Input, Label } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import { fmtMoney } from "@/lib/format";
import { computeIt1Totals } from "@/lib/it1";
import { triggerDownload } from "@/lib/templates/excel-generator";
import { saveIt1OpeningBalanceAction } from "./actions";

export interface DeclaracionesSummary {
  period: string;
  itbisVentas: number | null;
  itbisComprasFacturado: number | null;
  itbisLlevadoAlCosto: number | null;
  itbisProporcionalidad: number | null;
  itbisPercibido: number | null;
  isrPercibido: number | null;
  itbisRetenidoATerceros: number | null;
  itbisRetenidoPorTerceros: number | null;
  saldoAnterior: number;
  isrRetenidoATerceros: number | null;
  isrPorTipo: Array<{ tipo: number; count: number; total: number }>;
  it1Error: string | null;
  ir17Error: string | null;
}

function hasIt1Values(summary: DeclaracionesSummary): summary is DeclaracionesSummary & {
  itbisVentas: number;
  itbisComprasFacturado: number;
  itbisLlevadoAlCosto: number;
  itbisProporcionalidad: number;
  itbisPercibido: number;
  itbisRetenidoPorTerceros: number;
} {
  return !summary.it1Error && summary.itbisVentas !== null && summary.itbisComprasFacturado !== null &&
    summary.itbisLlevadoAlCosto !== null && summary.itbisProporcionalidad !== null &&
    summary.itbisPercibido !== null && summary.itbisRetenidoPorTerceros !== null;
}

export function DeclaracionesClient({ summary }: { summary: DeclaracionesSummary }) {
  const router = useRouter();
  const it1ValuesAvailable = hasIt1Values(summary);
  const it1Totals = it1ValuesAvailable ? computeIt1Totals(summary) : null;
  const formatDop = (amount: number | null) => amount === null ? "—" : fmtMoney(amount, "DOP");

  const [year, month] = [summary.period.slice(0, 4), summary.period.slice(4, 6)];

  function exportCsv() {
    if (!it1Totals || summary.itbisRetenidoATerceros === null || summary.isrPercibido === null || summary.isrRetenidoATerceros === null || summary.ir17Error) return;
    const amount = (value: number | null) => value === null ? "" : value.toFixed(2);
    const rows: string[][] = [
      ["Resumen", "Concepto", "Monto DOP"],
      ["IT-1", "ITBIS cobrado en ventas", amount(summary.itbisVentas)],
      ["IT-1", "ITBIS facturado en compras", amount(summary.itbisComprasFacturado)],
      ["IT-1", "ITBIS adelantar", amount(it1Totals.itbisAdelantar)],
      ["IT-1", "ITBIS proporcionalidad", amount(summary.itbisProporcionalidad)],
      ["IT-1", "ITBIS llevado al costo", amount(summary.itbisLlevadoAlCosto)],
      ["IT-1", "ITBIS percibido", amount(summary.itbisPercibido)],
      ["IT-1", "ITBIS retenido por terceros", amount(summary.itbisRetenidoPorTerceros)],
      ["IT-1", "Saldo a favor anterior", summary.saldoAnterior.toFixed(2)],
      ["IT-1", "ITBIS estimado a pagar", amount(it1Totals.itbisAPagar)],
      ["IT-1", "Saldo a favor resultante", amount(it1Totals.saldoAFavor)],
      ["IR-17", "ITBIS retenido a terceros", amount(summary.itbisRetenidoATerceros)],
      ["IR-17", "ISR retenido a terceros", amount(summary.isrRetenidoATerceros)],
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
                if (event.target.value) router.push(`/impuestos/declaraciones?period=${event.target.value.replace("-", "")}`);
              }}
            />
          </div>
          <Button variant="outline" onClick={exportCsv} disabled={!it1Totals || summary.itbisRetenidoATerceros === null || summary.isrPercibido === null || summary.isrRetenidoATerceros === null || Boolean(summary.ir17Error)}>Descargar CSV</Button>
          <FormDialog
            title="Saldo a favor del IT-1"
            description="Registra el crédito de ITBIS arrastrado desde el período anterior. Se aplicará una sola vez en esta liquidación."
            action={saveIt1OpeningBalanceAction}
            submitLabel="Guardar saldo"
            hiddenInputs={[{ name: "period", value: summary.period }]}
            trigger={<Button variant="outline">Configurar saldo anterior</Button>}
          >
            <div className="grid gap-2">
              <Label htmlFor="it1-opening-balance">Saldo a favor anterior (DOP)</Label>
              <Input id="it1-opening-balance" name="balance" type="number" min="0" step="0.01" defaultValue={summary.saldoAnterior} required />
            </div>
          </FormDialog>
        </div>
        <p className="max-w-md text-xs text-muted-foreground">
          Cifras estimadas desde los datos registrados en el sistema; sirven de prellenado para IT-1 (día 20) e IR-17.
          Verifica con tu contador antes de presentar.
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <article className="space-y-3 rounded-lg border p-4">
          <h2 className="font-semibold">IT-1 · ITBIS del período</h2>
          {summary.it1Error ? <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">No se puede calcular el IT-1: {summary.it1Error}</p> : null}
          {it1Totals ? (
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between"><dt>ITBIS cobrado en ventas<span className="block text-xs text-muted-foreground">Neto de notas de crédito; sin e-CF rechazados</span></dt><dd>{formatDop(summary.itbisVentas)}</dd></div>
              <div className="flex justify-between"><dt>ITBIS facturado en compras<span className="block text-xs text-muted-foreground">Neto de notas de crédito de proveedores</span></dt><dd>{formatDop(summary.itbisComprasFacturado)}</dd></div>
              <div className="flex justify-between text-muted-foreground"><dt>ITBIS adelantar (crédito)</dt><dd>{formatDop(it1Totals.itbisAdelantar)}</dd></div>
              <div className="flex justify-between"><dt>ITBIS proporcionalidad</dt><dd>{formatDop(summary.itbisProporcionalidad)}</dd></div>
              <div className="flex justify-between"><dt>ITBIS llevado al costo</dt><dd>{formatDop(summary.itbisLlevadoAlCosto)}</dd></div>
              <div className="flex justify-between"><dt>ITBIS percibido</dt><dd>{formatDop(summary.itbisPercibido)}</dd></div>
              <div className="flex justify-between"><dt>ITBIS retenido por terceros</dt><dd>{formatDop(summary.itbisRetenidoPorTerceros)}</dd></div>
              <div className="flex justify-between"><dt>Saldo a favor anterior</dt><dd>{fmtMoney(summary.saldoAnterior, "DOP")}</dd></div>
              <div className="flex justify-between border-t pt-1 font-semibold"><dt>Estimado a pagar</dt><dd>{formatDop(it1Totals.itbisAPagar)}</dd></div>
              <div className="flex justify-between font-semibold text-success"><dt>Saldo a favor resultante</dt><dd>{formatDop(it1Totals.saldoAFavor)}</dd></div>
            </dl>
          ) : null}
        </article>

        <article className="space-y-3 rounded-lg border p-4">
          <h2 className="font-semibold">IR-17 · Retenciones a terceros</h2>
          {summary.ir17Error ? <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">No se puede calcular el IR-17: {summary.ir17Error}</p> : null}
          {!summary.ir17Error ? <dl className="space-y-1 text-sm">
            <div className="flex justify-between"><dt>ITBIS retenido</dt><dd>{formatDop(summary.itbisRetenidoATerceros)}</dd></div>
            <div className="flex justify-between"><dt>ISR retenido</dt><dd>{formatDop(summary.isrRetenidoATerceros)}</dd></div>
            <div className="flex justify-between"><dt>ISR percibido</dt><dd>{formatDop(summary.isrPercibido)}</dd></div>
          </dl> : null}
          {!summary.ir17Error && summary.isrPorTipo.length ? (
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
          ) : !summary.ir17Error ? (
            <p className="text-xs text-muted-foreground">Sin retenciones de ISR registradas en el período.</p>
          ) : null}
        </article>
      </section>
    </div>
  );
}
