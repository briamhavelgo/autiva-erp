"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Input, Label } from "@autiva/ui/components";
import type { ExitVehicleOption } from "@/lib/vehicle-exit-search";

type Status = "loading" | "ready" | "error";

/**
 * Selector de vehículo con búsqueda en el servidor por stock, VIN (completo o un fragmento), marca o modelo.
 * Envía el vehículo elegido en el campo `vehicle_id` del formulario.
 */
export function VehiclePicker({ idPrefix }: { idPrefix: string }) {
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<ExitVehicleOption[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [selected, setSelected] = useState<ExitVehicleOption | null>(null);
  const request = useRef(0);

  useEffect(() => {
    if (selected) return;
    const current = ++request.current;
    setStatus("loading");
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/conduces/vehicles?q=${encodeURIComponent(query)}`, { cache: "no-store" });
        if (!response.ok) throw new Error("search failed");
        const body = (await response.json()) as { vehicles: ExitVehicleOption[] };
        if (current !== request.current) return;
        setOptions(body.vehicles);
        setStatus("ready");
      } catch {
        if (current === request.current) setStatus("error");
      }
    }, query ? 250 : 0);
    return () => clearTimeout(timer);
  }, [query, selected]);

  return (
    <div className="grid gap-2 md:col-span-2">
      <Label htmlFor={`${idPrefix}-vehicle-search`}>Vehículo *</Label>
      <input type="hidden" name="vehicle_id" value={selected?.id ?? ""} />
      {selected ? (
        <div className="flex items-center justify-between gap-2 rounded-md border p-2 text-sm">
          <span><strong>{selected.label}</strong> · VIN {selected.vin}</span>
          <Button type="button" size="sm" variant="ghost" onClick={() => { setSelected(null); setQuery(""); }}>Cambiar</Button>
        </div>
      ) : (
        <>
          <Input
            id={`${idPrefix}-vehicle-search`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Busca por VIN, stock, marca o modelo"
            autoComplete="off"
            maxLength={60}
          />
          <ul className="max-h-48 overflow-y-auto rounded-md border text-sm" aria-live="polite">
            {status === "error" ? <li className="p-2 text-destructive">No se pudo buscar. Intenta de nuevo.</li> : null}
            {status === "loading" && !options.length ? <li className="p-2 text-muted-foreground">Buscando…</li> : null}
            {status === "ready" && !options.length ? <li className="p-2 text-muted-foreground">No hay vehículos que coincidan.</li> : null}
            {options.map((option) => (
              <li key={option.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={option.busy}
                  onClick={() => setSelected(option)}
                >
                  <span>{option.label}<span className="ml-2 text-xs text-muted-foreground">{option.vin}</span></span>
                  {option.busy ? <span className="text-xs text-amber-700">Ya está fuera</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
