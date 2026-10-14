/** Totales estimados del IT-1; puro para poder probarlo y reusarlo. */

export interface It1Input {
  itbisVentas: number;
  itbisComprasFacturado: number;
  itbisLlevadoAlCosto: number;
  itbisProporcionalidad: number;
  itbisPercibido: number;
  itbisRetenidoPorTerceros: number;
}

export interface It1Totals {
  itbisAdelantar: number;
  itbisAPagar: number;
}

const round = (value: number) => Math.round(value * 100) / 100;

/** ITBIS adelantar (crédito de compras) y estimado a pagar; el retenido por clientes es crédito. */
export function computeIt1Totals(input: It1Input): It1Totals {
  const itbisAdelantar = round(input.itbisComprasFacturado - input.itbisLlevadoAlCosto - input.itbisProporcionalidad);
  const itbisAPagar = round(
    input.itbisVentas - itbisAdelantar - input.itbisProporcionalidad + input.itbisPercibido - input.itbisRetenidoPorTerceros
  );
  return { itbisAdelantar, itbisAPagar };
}
