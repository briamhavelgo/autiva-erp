import { describe, expect, it } from "vitest";
import {
  exitDestinationLabel, exitResponsibleLabel, fetchOpenExits, isOpenExitOverdue, openExitNotice, openExitOptionSuffix,
  type OpenExitInfo
} from "@/lib/vehicle-out";

const exit: OpenExitInfo = {
  id: "e1",
  vehicle_id: "v1",
  conduce_no: "CD-2026-0007",
  reason: "test_drive",
  customer_name: "María Pérez",
  driver_name: "Juan Díaz",
  to_location: null,
  received_by: null,
  out_at: "2026-12-11T15:00:00Z",
  expected_return_at: null
};

describe("exitDestinationLabel y exitResponsibleLabel", () => {
  it("une el motivo y el cliente, y toma el chofer como responsable", () => {
    expect(exitDestinationLabel(exit)).toBe("Prueba de manejo · María Pérez");
    expect(exitResponsibleLabel(exit)).toBe("Juan Díaz");
  });

  it("sin cliente ni chofer solo queda el motivo", () => {
    const bare = { ...exit, customer_name: "  ", driver_name: null, to_location: " ", received_by: "" };
    expect(exitDestinationLabel(bare)).toBe("Prueba de manejo");
    expect(exitResponsibleLabel(bare)).toBeNull();
  });

  it("un traslado interno muestra su destino y quién lo recibe, antes que el chofer", () => {
    const transfer = {
      ...exit, reason: "internal_transfer", customer_name: null, to_location: "  Taller El Rápido ", received_by: "Luis Peña"
    };
    expect(exitDestinationLabel(transfer)).toBe("Traslado interno · Taller El Rápido");
    expect(exitResponsibleLabel(transfer)).toBe("Luis Peña");
  });

  it("si nadie lo recibe, el responsable sigue siendo el chofer", () => {
    expect(exitResponsibleLabel({ ...exit, to_location: "Pintura", received_by: null })).toBe("Juan Díaz");
  });
});

describe("isOpenExitOverdue", () => {
  const now = new Date("2026-12-11T16:00:00Z");
  it("solo está atrasado si hay hora esperada y ya pasó", () => {
    expect(isOpenExitOverdue({ expected_return_at: null }, now)).toBe(false);
    expect(isOpenExitOverdue({ expected_return_at: "2026-12-11T17:00:00Z" }, now)).toBe(false);
    expect(isOpenExitOverdue({ expected_return_at: "2026-12-11T15:00:00Z" }, now)).toBe(true);
  });
});

describe("avisos", () => {
  it("el aviso nombra el conduce, el destino y el chofer, y no bloquea", () => {
    const notice = openExitNotice(exit);
    expect(notice).toContain("CD-2026-0007");
    expect(notice).toContain("Prueba de manejo · María Pérez");
    expect(notice).toContain("chofer: Juan Díaz");
    expect(notice).toContain("Puedes continuar");
  });

  it("el aviso de un traslado nombra el destino y a quien lo tiene", () => {
    const notice = openExitNotice({
      ...exit, reason: "internal_transfer", customer_name: null, to_location: "Taller El Rápido", received_by: "Luis Peña"
    });
    expect(notice).toContain("Traslado interno · Taller El Rápido");
    expect(notice).toContain("; lo tiene Luis Peña");
    expect(notice).not.toContain("chofer");
  });

  it("el sufijo de las listas es corto", () => {
    expect(openExitOptionSuffix(exit)).toBe(" · Fuera (CD-2026-0007, prueba de manejo)");
  });
});

describe("fetchOpenExits", () => {
  it("no consulta si se pide una lista vacía de vehículos", async () => {
    const supabase = { from: () => { throw new Error("no debe consultar"); } };
    const result = await fetchOpenExits(supabase as never, "dealer-1", []);
    expect(result.failed).toBe(false);
    expect(result.byVehicle.size).toBe(0);
  });

  it("filtra por dealer, sin regreso y sin anular, y agrupa por vehículo", async () => {
    const calls: string[] = [];
    const rows = [exit, { ...exit, id: "e0", conduce_no: "CD-2026-0001" }];
    const builder: Record<string, unknown> = {};
    for (const name of ["select", "eq", "is", "order", "limit", "in"]) {
      builder[name] = (...args: unknown[]) => { calls.push(`${name}:${args.map(String).join(",")}`); return builder; };
    }
    builder.then = (resolve: (value: unknown) => void) => resolve({ data: rows, error: null });
    const supabase = { from: () => builder };
    const result = await fetchOpenExits(supabase as never, "dealer-1", ["v1"]);
    expect(calls).toContain("eq:dealer_id,dealer-1");
    expect(calls).toContain("is:returned_at,null");
    expect(calls).toContain("is:voided_at,null");
    expect(calls).toContain("in:vehicle_id,v1");
    expect(result.byVehicle.get("v1")?.id).toBe("e1");
    expect(result.byVehicle.size).toBe(1);
  });

  it("avisa cuando la consulta falla", async () => {
    const builder: Record<string, unknown> = {};
    for (const name of ["select", "eq", "is", "order", "limit", "in"]) builder[name] = () => builder;
    builder.then = (resolve: (value: unknown) => void) => resolve({ data: null, error: { message: "boom" } });
    const result = await fetchOpenExits({ from: () => builder } as never, "dealer-1");
    expect(result.failed).toBe(true);
  });
});
