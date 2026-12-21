import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@autiva/ui/components";
import { PermissionsProvider } from "@/components/permissions-context";
import { VEHICLE_TRACKING_STAGES, trackingStageFormValues } from "../src/lib/vehicle-tracking";

vi.mock("@/app/(dashboard)/inventory/actions", () => ({
  recordVehicleTrackingStageAction: vi.fn()
}));

vi.mock("@/lib/use-toast-action", () => ({
  useToastAction: () => ({ state: {}, submit: () => {}, pending: false })
}));

import {
  TrackingStageForm,
  VehicleTrackingCard,
  type TrackingEvent
} from "@/app/(dashboard)/inventory/[id]/vehicle-tracking-card";

const branches = [{ id: "branch-1", name: "Principal", is_main: true }];
const defaults = {
  cifUsd: null,
  rate: null,
  co2: null,
  listPrice: null,
  listCurrency: "DOP",
  branchId: "branch-1",
  location: "Patio"
};

const events: TrackingEvent[] = [
  {
    stage: "acquisition",
    occurred_at: "2026-12-10",
    reference: "BL-001",
    notes: "Llegó con rayón en la puerta",
    cost: { amount: 1250.5, currency: "USD", type: "Flete marítimo" }
  }
];

function renderCard(permissions: string[]) {
  return renderToStaticMarkup(
    <TooltipProvider>
      <PermissionsProvider permissions={permissions}>
        <VehicleTrackingCard
          vehicleId="vehicle-1"
          source="purchase"
          events={events}
          branches={branches}
          defaults={defaults}
        />
      </PermissionsProvider>
    </TooltipProvider>
  );
}

function renderForm(editing: boolean) {
  const event = editing ? events[0]! : null;
  return renderToStaticMarkup(
    <TooltipProvider>
      <TrackingStageForm
        vehicleId="vehicle-1"
        stage="acquisition"
        editing={editing}
        stages={VEHICLE_TRACKING_STAGES}
        branches={branches}
        defaults={defaults}
        values={trackingStageFormValues(event, "2026-12-21")}
        pending={false}
        onStageChange={() => {}}
        onSubmit={() => {}}
      />
    </TooltipProvider>
  );
}

describe("VehicleTrackingCard", () => {
  it("muestra un botón para editar cada etapa registrada", () => {
    const html = renderCard(["inventory.view", "inventory.tracking"]);

    expect(html).toContain('aria-label="Editar etapa: Adquisición"');
    expect(html).not.toContain("Editar etapa: Embarque / tránsito");
  });

  it("no muestra botones de edición sin permiso de trazabilidad", () => {
    const html = renderCard(["inventory.view"]);

    expect(html).not.toContain("Editar etapa:");
    expect(html).not.toContain("Registrar etapa");
  });
});

describe("TrackingStageForm", () => {
  it("al editar precarga fecha, referencia, notas y costo guardados y pide guardar cambios", () => {
    const html = renderForm(true);

    expect(html).toMatch(/name="stage"[^>]*value="acquisition"|value="acquisition"[^>]*name="stage"/);
    expect(html).toContain('value="2026-12-10"');
    expect(html).toContain('value="BL-001"');
    expect(html).toContain("Llegó con rayón en la puerta");
    expect(html).toContain('value="1250.5"');
    expect(html).toContain('value="Flete marítimo"');
    expect(html).toContain("Guardar cambios");
  });

  it("una etapa nueva arranca hoy, vacía y con el botón de registrar", () => {
    const html = renderForm(false);

    expect(html).toContain('value="2026-12-21"');
    expect(html).toMatch(/name="reference"[^>]*value=""/);
    expect(html).toMatch(/name="cost_amount"[^>]*value=""/);
    expect(html).toMatch(/name="cost_concept"[^>]*value=""/);
    expect(html).toContain("Registrar etapa");
  });
});
