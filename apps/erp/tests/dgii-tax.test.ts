import { describe, expect, it, vi } from "vitest";
import { calcularFacturaDgii, calcularImpuestosVehiculo, calcularMarbete, calcularPrecioCompraDealer, calcularRentabilidadVehiculo } from "@/lib/dgii-tax";

describe("calcularMarbete", () => {
  it("aplica el corte fijo por año de fabricación de la temporada 2026–2027", () => {
    expect(calcularMarbete(2020)).toBe(2000);
    expect(calcularMarbete(2021)).toBe(2000);
    expect(calcularMarbete(2022)).toBe(4000);
    expect(calcularMarbete(null)).toBe(0);
  });

  it.each([
    ["2026-12-17T12:00:00-04:00", 2026, 2021, 2000],
    ["2026-12-17T12:00:00-04:00", 2026, 2022, 4000],
    ["2027-01-01T12:00:00-04:00", 2027, 2021, 2000],
    ["2027-01-01T12:00:00-04:00", 2027, 2022, 4000]
  ])("mantiene el corte en %s para el año de fabricación %i/%i", (fecha, anioActual, anioFabricacion, esperado) => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(fecha));
      const input = { cifUsd: 10000, tasaCambio: 60, co2GPerKm: 150, anioFabricacion };
      expect(calcularImpuestosVehiculo(input).marbete).toBe(esperado);
      expect(calcularFacturaDgii({ ...input, anioActual, precioVenta: 1000000, moneda: "DOP" }).marbete).toBe(esperado);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("calcularImpuestosVehiculo", () => {
  it("calcula correctamente los impuestos de importación en DOP", () => {
    const result = calcularImpuestosVehiculo({
      cifUsd: 10000,
      tasaCambio: 60.0,
      co2GPerKm: 150, // 1%
      anioFabricacion: 2022,
      anioActual: 2026,
      precioLista: 1000000,
      monedaLista: "DOP"
    });

    // CIF DOP = 10,000 * 60 = 600,000 DOP
    expect(result.cifDop).toBe(600000);
    // Placa = 600,000 * 17% = 102,000 DOP
    expect(result.placa).toBe(102000);
    // Fabricado a partir de 2022: marbete de 4,000 DOP
    expect(result.marbete).toBe(4000);
    // CO2 (150 g/km -> 1%) = 600,000 * 1% = 6,000 DOP
    expect(result.co2).toBe(6000);
    // Total tasas = 102,000 + 4,000 + 6,000 = 112,000 DOP
    expect(result.totalTasasDop).toBe(112000);
    expect(result.totalTasasMoneda).toBe(112000);

    // Precio limpio del vehículo (con ITBIS) = 1,000,000 - 112,000 = 888,000 DOP
    expect(result.precioLimpioConItbis).toBe(888000);
    // Base imponible sin ITBIS = 888,000 / 1.18 = 752542.37
    expect(result.baseImponibleSinItbis).toBe(752542.37);
    // ITBIS 18% = 752542.37 * 0.18 = 135457.63
    expect(result.itbisVehiculo).toBe(135457.63);
    expect(Math.round((result.baseImponibleSinItbis + result.itbisVehiculo) * 100) / 100).toBe(888000);
  });

  it("calcula correctamente la escala de CO2 y marbete antiguo", () => {
    // CO2 > 380 g/km -> 3%
    const r1 = calcularImpuestosVehiculo({
      cifUsd: 20000,
      tasaCambio: 60.0,
      co2GPerKm: 400,
      anioFabricacion: 2018,
      anioActual: 2026,
      precioLista: 2000000,
      monedaLista: "DOP"
    });
    // CIF DOP = 1,200,000
    expect(r1.co2).toBe(36000); // 3% de 1,200,000
    expect(r1.pctCo2).toBe(0.03);
    expect(r1.marbete).toBe(2000);

    // CO2 221-380 g/km -> 2%
    const r2 = calcularImpuestosVehiculo({
      cifUsd: 20000,
      tasaCambio: 60.0,
      co2GPerKm: 250,
      anioFabricacion: 2024,
      anioActual: 2026
    });
    expect(r2.co2).toBe(24000); // 2% de 1,200,000
    expect(r2.pctCo2).toBe(0.02);

    // CO2 120-220 g/km -> 1%
    const r3 = calcularImpuestosVehiculo({
      cifUsd: 20000,
      tasaCambio: 60.0,
      co2GPerKm: 150,
      anioFabricacion: 2024,
      anioActual: 2026
    });
    expect(r3.co2).toBe(12000); // 1% de 1,200,000
    expect(r3.pctCo2).toBe(0.01);

    // CO2 < 120 g/km -> 0%
    const r4 = calcularImpuestosVehiculo({
      cifUsd: 20000,
      tasaCambio: 60.0,
      co2GPerKm: 100,
      anioFabricacion: 2024,
      anioActual: 2026
    });
    expect(r4.co2).toBe(0);
    expect(r4.pctCo2).toBe(0);
  });

  it("convierte tasas de DOP a USD cuando la moneda de lista es USD", () => {
    const result = calcularImpuestosVehiculo({
      cifUsd: 10000,
      tasaCambio: 60.0,
      co2GPerKm: 150,
      anioFabricacion: 2022,
      anioActual: 2026,
      precioLista: 25000,
      monedaLista: "USD"
    });

    // Total tasas DOP = 102,000 + 4,000 + 6,000 = 112,000
    expect(result.totalTasasDop).toBe(112000);
    // Total tasas USD = 112,000 / 60 = 1,866.67 USD
    expect(result.totalTasasMoneda).toBe(1866.67);
    // Precio limpio USD = 25,000 - 1,866.67 = 23,133.33 USD
    expect(result.precioLimpioConItbis).toBe(23133.33);
  });
});

describe("calcularFacturaDgii", () => {
  it("extrae la base imponible y el ITBIS correctamente a partir del precio de venta", () => {
    const factura = calcularFacturaDgii({
      cifUsd: 10000,
      tasaCambio: 60.0,
      co2GPerKm: 150,
      anioFabricacion: 2022,
      anioActual: 2026,
      precioVenta: 889000,
      moneda: "DOP"
    });

    expect(factura.placa).toBe(102000);
    expect(factura.marbete).toBe(4000);
    expect(factura.co2).toBe(6000);
    expect(factura.vehicleSubtotal).toBe(753389.83);
    expect(factura.vehicleItbis).toBe(135610.17);
    // Total factura = 753389.83 + 135610.17 + 102000 + 4000 + 6000 = 1,001,000
    expect(factura.totalRedondo).toBe(1001000);
  });

  it("usa las tasas guardadas de una compra a dealer sin recalcular por CIF", () => {
    const factura = calcularFacturaDgii({
      cifUsd: null,
      tasaCambio: 60,
      co2GPerKm: null,
      anioFabricacion: 2022,
      anioActual: 2026,
      precioVenta: 889000,
      moneda: "DOP",
      tasasGuardadas: {
        placa: { amount: 2000, currency: "USD" },
        marbete: { amount: 3000, currency: "DOP" },
        co2: { amount: 500, currency: "USD" }
      }
    });

    expect(factura.placa).toBe(120000);
    expect(factura.marbete).toBe(3000);
    expect(factura.co2).toBe(30000);
    expect(factura.totalRedondo).toBe(1042000);
  });

  it("cobra las tasas DGII de un importado como líneas exentas y el total cuadra con el precio de lista", () => {
    const input = {
      cifUsd: 12000,
      tasaCambio: 62.2227,
      co2GPerKm: 150,
      anioFabricacion: 2023,
      anioActual: 2026,
      precioLista: 1250000,
      monedaLista: "DOP" as const
    };
    const impuestos = calcularImpuestosVehiculo(input);
    expect(impuestos.placa).toBe(126934.31);
    expect(impuestos.marbete).toBe(4000);
    expect(impuestos.co2).toBe(7466.72);
    expect(impuestos.totalTasasDop).toBe(138401.03);
    expect(impuestos.precioLimpioConItbis).toBe(1111598.97);
    expect(impuestos.baseImponibleSinItbis).toBe(942033.03);
    expect(impuestos.itbisVehiculo).toBe(169565.94);

    const factura = calcularFacturaDgii({
      ...input,
      precioVenta: impuestos.precioLimpioConItbis,
      moneda: "DOP",
      feeModes: { placa: "additional", marbete: "additional", co2: "additional" }
    });
    expect(factura.placa).toBe(126934.31);
    expect(factura.marbete).toBe(4000);
    expect(factura.co2).toBe(7466.72);
    expect(factura.vehicleSubtotal).toBe(942033.03);
    expect(factura.vehicleItbis).toBe(169565.94);
    expect(factura.totalRedondo).toBe(1250000);
  });

  it("respeta cargos informativos e incluidos sin sumarlos al total", () => {
    const factura = calcularFacturaDgii({
      cifUsd: 10000,
      tasaCambio: 60,
      co2GPerKm: 150,
      anioFabricacion: 2022,
      anioActual: 2026,
      precioVenta: 889000,
      moneda: "DOP",
      feeModes: { placa: "informational", marbete: "included", co2: "additional" }
    });

    expect(factura.placa).toBe(0);
    expect(factura.marbete).toBe(0);
    expect(factura.co2).toBe(6000);
    expect(factura.totalRedondo).toBe(895000);
    expect(factura.feeLines).toEqual([
      { concept: "placa", amount: "102000.00", currency: "DOP", mode: "informational" },
      { concept: "marbete", amount: "4000.00", currency: "DOP", mode: "included" },
      { concept: "co2", amount: "6000.00", currency: "DOP", mode: "additional" }
    ]);
  });

  it("rechaza una conversión de cargos si falta la tasa de cambio", () => {
    expect(() => calcularFacturaDgii({
      cifUsd: null,
      tasaCambio: null,
      co2GPerKm: null,
      anioFabricacion: 2022,
      anioActual: 2026,
      precioVenta: 1000,
      moneda: "USD",
      tasasGuardadas: {
        placa: { amount: 100, currency: "DOP" },
        marbete: { amount: 0, currency: "DOP" },
        co2: { amount: 0, currency: "DOP" }
      }
    })).toThrow(/tasa de cambio/i);
  });
});

describe("calcularPrecioCompraDealer", () => {
  it("resta las tasas de la factura y separa precio base e ITBIS", () => {
    const result = calcularPrecioCompraDealer({
      precioCompra: 1000000,
      monedaCompra: "DOP",
      tasaCambio: 0,
      tasas: {
        placa: { amount: 102000, currency: "DOP" },
        marbete: { amount: 3000, currency: "DOP" },
        co2: { amount: 6000, currency: "DOP" }
      }
    });

    expect(result.tasasEnMonedaCompra).toBe(111000);
    expect(result.precioLimpioConItbis).toBe(889000);
    // Base imponible e ITBIS restando tasas (889,000 / 1.18 = 753,389.83)
    expect(result.baseImponibleSinItbis).toBe(753389.83);
    expect(result.itbisVehiculo).toBe(135610.17);
    expect(result.requiereTasaCambio).toBe(false);
    expect(result.conversionValida).toBe(true);
  });

  it("calcula base imponible e ITBIS a partir de un precio de lista explícito restando tasas", () => {
    const result = calcularPrecioCompraDealer({
      precioCompra: 1000000,
      precioLista: 1200000,
      monedaCompra: "DOP",
      tasaCambio: 0,
      tasas: {
        placa: { amount: 102000, currency: "DOP" },
        marbete: { amount: 3000, currency: "DOP" },
        co2: { amount: 6000, currency: "DOP" }
      }
    });

    expect(result.tasasEnMonedaCompra).toBe(111000);
    expect(result.precioLimpioConItbis).toBe(1089000);
    // (1,200,000 - 111,000) / 1.18 = 1,089,000 / 1.18 = 922,881.36
    expect(result.baseImponibleSinItbis).toBe(922881.36);
    expect(result.itbisVehiculo).toBe(166118.64);
  });

  it("permite compra a dealer en USD cuando todas las tasas están en USD sin tasa de cambio", () => {
    const result = calcularPrecioCompraDealer({
      precioCompra: 20000,
      monedaCompra: "USD",
      tasaCambio: 0,
      tasas: {
        placa: { amount: 2000, currency: "USD" },
        marbete: { amount: 50, currency: "USD" },
        co2: { amount: 400, currency: "USD" }
      }
    });

    expect(result.tasasEnMonedaCompra).toBe(2450);
    expect(result.precioLimpioConItbis).toBe(17550);
    // (20,000 - 2,450) / 1.18 = 17,550 / 1.18 = 14,872.88
    expect(result.baseImponibleSinItbis).toBe(14872.88);
    expect(result.itbisVehiculo).toBe(2677.12);
    expect(result.conversionValida).toBe(true);
  });
});

describe("calcularRentabilidadVehiculo", () => {
  it("calcula la ganancia y margen neto sin ITBIS para compra a otro dealer", () => {
    // Factura compra: 1,000,000 DOP (Tasas: 102k placa + 3k marbete + 6k co2 = 111k)
    // Compra sin ITBIS = (1,000,000 - 111,000) / 1.18 = 889,000 / 1.18 = 753,389.83
    // Precio lista: 1,250,000 DOP (Tasas: 111k)
    // Venta sin ITBIS = (1,250,000 - 111,000) / 1.18 = 1,139,000 / 1.18 = 965,254.24
    // Otros costos directos (Taller): 20,000 DOP
    // Total costos sin ITBIS = 753,389.83 + 20,000 = 773,389.83
    // Ganancia neta = 965,254.24 - 773,389.83 = 191,864.41 DOP
    // Margen % = (191,864.41 / 965,254.24) * 100 = 19.88%
    const rentabilidad = calcularRentabilidadVehiculo({
      precioLista: 1250000,
      monedaLista: "DOP",
      precioCompra: 1000000,
      monedaCompra: "DOP",
      source: "dealer_purchase",
      tasas: {
        placa: { amount: 102000, currency: "DOP" },
        marbete: { amount: 3000, currency: "DOP" },
        co2: { amount: 6000, currency: "DOP" }
      },
      costosAdicionales: [
        { amount: 753389.83, currency: "DOP", source_type: "vehicle_purchase" }, // excluido de otros
        { amount: 102000, currency: "DOP", source_type: "vehicle_tax_placa" },   // excluido de otros
        { amount: 3000, currency: "DOP", source_type: "vehicle_tax_marbete" },     // excluido de otros
        { amount: 6000, currency: "DOP", source_type: "vehicle_tax_co2" },         // excluido de otros
        { amount: 20000, currency: "DOP", source_type: "repair_order" }            // incluido
      ]
    });

    expect(rentabilidad.moneda).toBe("DOP");
    expect(rentabilidad.precioListaBruto).toBe(1250000);
    expect(rentabilidad.tasasVenta).toBe(111000);
    expect(rentabilidad.precioVentaLimpioConItbis).toBe(1139000);
    expect(rentabilidad.ventaSinItbis).toBe(965254.24);
    expect(rentabilidad.itbisVenta).toBe(173745.76);

    expect(rentabilidad.isDealerPurchase).toBe(true);
    expect(rentabilidad.costoCompraBruto).toBe(1000000);
    expect(rentabilidad.compraSinItbis).toBe(753389.83);
    expect(rentabilidad.itbisCompra).toBe(135610.17);
    expect(rentabilidad.otrosCostosDirectos).toBe(20000);
    expect(rentabilidad.totalCostosSinItbis).toBe(773389.83);

    expect(rentabilidad.gananciaNeta).toBe(191864.41);
    expect(rentabilidad.isProfitable).toBe(true);
    expect(rentabilidad.margenPct).toBe(19.88);
    expect(rentabilidad.itbisDiferencial).toBe(38135.59);
  });

  it("calcula la ganancia y margen neto sin ITBIS para importación directa", () => {
    // Compra FOB: 15,000 USD * 60 = 900,000 DOP (sin ITBIS)
    // Taller: 35,000 DOP
    // Total costos sin ITBIS = 900,000 + 35,000 = 935,000 DOP
    // Precio lista: 1,400,000 DOP
    // Venta sin ITBIS = (1,400,000 - 165,000) / 1.18 = 1,235,000 / 1.18 = 1,046,610.17 DOP
    // Ganancia neta = 1,046,610.17 - 935,000 = 111,610.17 DOP
    // Margen % = (111,610.17 / 1,046,610.17) * 100 = 10.66%
    const rentabilidad = calcularRentabilidadVehiculo({
      precioLista: 1400000,
      monedaLista: "DOP",
      precioCompra: 15000,
      monedaCompra: "USD",
      tasaCambio: 60.0,
      source: "purchase",
      tasas: {
        placa: { amount: 153000, currency: "DOP" },
        marbete: { amount: 3000, currency: "DOP" },
        co2: { amount: 9000, currency: "DOP" }
      },
      costosAdicionales: [
        { amount: 35000, currency: "DOP", source_type: "repair_order" }
      ]
    });

    expect(rentabilidad.ventaSinItbis).toBe(1046610.17);
    expect(rentabilidad.compraSinItbis).toBe(900000);
    expect(rentabilidad.itbisCompra).toBe(0);
    expect(rentabilidad.totalCostosSinItbis).toBe(935000);
    expect(rentabilidad.gananciaNeta).toBe(111610.17);
    expect(rentabilidad.isProfitable).toBe(true);
    expect(rentabilidad.margenPct).toBe(10.66);
  });
});

