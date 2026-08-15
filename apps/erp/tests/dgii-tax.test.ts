import { describe, expect, it } from "vitest";
import { calcularFacturaDgii, calcularImpuestosVehiculo } from "@/lib/dgii-tax";

describe("calcularImpuestosVehiculo", () => {
  it("calcula correctamente los impuestos de importación en DOP", () => {
    const result = calcularImpuestosVehiculo({
      cifUsd: 10000,
      tasaCambio: 60.0,
      co2GPerKm: 150, // 1%
      anioFabricacion: 2022,
      anioActual: 2026, // 4 años -> 3,000 DOP
      precioLista: 1000000,
      monedaLista: "DOP"
    });

    // CIF DOP = 10,000 * 60 = 600,000 DOP
    expect(result.cifDop).toBe(600000);
    // Placa = 600,000 * 17% = 102,000 DOP
    expect(result.placa).toBe(102000);
    // Marbete <= 5 años = 3,000 DOP
    expect(result.marbete).toBe(3000);
    // CO2 (150 g/km -> 1%) = 600,000 * 1% = 6,000 DOP
    expect(result.co2).toBe(6000);
    // Total tasas = 102,000 + 3,000 + 6,000 = 111,000 DOP
    expect(result.totalTasasDop).toBe(111000);
    expect(result.totalTasasMoneda).toBe(111000);

    // Precio limpio del vehículo (con ITBIS) = 1,000,000 - 111,000 = 889,000 DOP
    expect(result.precioLimpioConItbis).toBe(889000);
    // Base imponible sin ITBIS = 889,000 / 1.18 = 753389.83
    expect(result.baseImponibleSinItbis).toBe(753389.83);
    // ITBIS 18% = 753389.83 * 0.18 = 135610.17
    expect(result.itbisVehiculo).toBe(135610.17);
    expect(Math.round((result.baseImponibleSinItbis + result.itbisVehiculo) * 100) / 100).toBe(889000);
  });

  it("calcula correctamente la escala de CO2 y marbete antiguo", () => {
    // CO2 > 380 g/km -> 3%
    const r1 = calcularImpuestosVehiculo({
      cifUsd: 20000,
      tasaCambio: 60.0,
      co2GPerKm: 400,
      anioFabricacion: 2018,
      anioActual: 2026, // 8 años -> 1,500 DOP
      precioLista: 2000000,
      monedaLista: "DOP"
    });
    // CIF DOP = 1,200,000
    expect(r1.co2).toBe(36000); // 3% de 1,200,000
    expect(r1.pctCo2).toBe(0.03);
    expect(r1.marbete).toBe(1500);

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

    // Total tasas DOP = 111,000
    expect(result.totalTasasDop).toBe(111000);
    // Total tasas USD = 111,000 / 60 = 1,850 USD
    expect(result.totalTasasMoneda).toBe(1850);
    // Precio limpio USD = 25,000 - 1,850 = 23,150 USD
    expect(result.precioLimpioConItbis).toBe(23150);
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
    expect(factura.marbete).toBe(3000);
    expect(factura.co2).toBe(6000);
    expect(factura.vehicleSubtotal).toBe(753389.83);
    expect(factura.vehicleItbis).toBe(135610.17);
    // Total factura = 753389.83 + 135610.17 + 102000 + 3000 + 6000 = 1,000,000
    expect(factura.totalRedondo).toBe(1000000);
  });
});
