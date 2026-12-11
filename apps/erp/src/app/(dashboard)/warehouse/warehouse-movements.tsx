"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge, Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { DataTable, type Column } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { fmtDateTime } from "@/lib/format";
import {
  MOVEMENT_DEFAULT_PAGE_SIZE, MOVEMENT_FILTER_PARAMS, sanitizeMovementVin, type MovementFilterParam, type MovementType
} from "@/lib/warehouse-movement-filters";
import { MOVEMENT_TYPES, MOVEMENT_TYPE_LABELS, MOVEMENT_TYPE_VARIANTS } from "@/lib/warehouse-parts";

export interface MovementRow {
  id: string;
  part_id: string;
  part_name: string;
  part_number: string | null;
  warehouse_id: string;
  warehouse_name: string;
  movement_type: string;
  quantity: number;
  balance_after: number;
  original_vin: string | null;
  destination_vin: string | null;
  destination_vehicle_id: string | null;
  vin_differs: boolean;
  reason: string | null;
  notes: string | null;
  performed_by_name: string;
  performed_at: string;
}

/** Filtros del historial ya limpios, tal como los aplicó el servidor. */
export interface MovementFilterValues {
  q: string | null;
  vin: string | null;
  warehouseId: string | null;
  type: MovementType | null;
  userId: string | null;
  from: string | null;
  to: string | null;
}

interface Props {
  /** La página del historial que devolvió el servidor con los filtros de la URL. */
  movements: MovementRow[];
  /** Movimientos que coinciden con los filtros, en todas las páginas. */
  totalCount: number;
  filters: MovementFilterValues;
  warehouses: { id: string; name: string }[];
  users: { id: string; name: string }[];
  /** Pieza cuyo historial se está viendo (`?part=`). */
  partFilter: { id: string; name: string } | null;
}

/** Filtros de la barra. La búsqueda (`q`) queda fuera: la escribe y la lee la caja de la propia tabla. */
const TOOLBAR_PARAMS = MOVEMENT_FILTER_PARAMS.filter((key) => key !== "q");
/** Parámetros que, al cambiar, devuelven la tabla a la primera página. */
const TABLE_RESET_PARAMS = ["part", ...TOOLBAR_PARAMS];

export function VinText({ vin, vehicleId }: { vin: string | null; vehicleId?: string | null }) {
  if (!vin) return <span className="text-muted-foreground">Sin chasis</span>;
  return vehicleId
    ? <Link href={`/inventory/${vehicleId}`} className="font-mono text-xs underline-offset-2 hover:underline">{vin}</Link>
    : <span className="font-mono text-xs">{vin}</span>;
}

/** Caja del VIN: filtra mientras se escribe, con una pausa para no consultar en cada tecla. */
function VinFilterInput({ value, onCommit }: { value: string; onCommit: (vin: string | null) => void }) {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  // Último valor enviado a la URL o recibido de ella.
  const [committed, setCommitted] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setCommitted(value);
    // La URL cambió (Limpiar filtros, otro enlace): la caja lo refleja, salvo que el usuario siga escribiendo en ella.
    if (!focused) setText(value);
  }
  const pending = sanitizeMovementVin(text) ?? "";

  useEffect(() => {
    if (pending === committed) return;
    const timeout = window.setTimeout(() => {
      setCommitted(pending);
      onCommit(pending || null);
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [pending, committed, onCommit]);

  return (
    <Input
      value={text}
      onChange={(event) => setText(event.target.value)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      placeholder="VIN original o de destino"
      aria-label="Filtrar por VIN original o de destino"
      maxLength={40}
      autoCapitalize="characters"
      autoComplete="off"
      className="h-9 w-56 font-mono uppercase placeholder:font-sans placeholder:normal-case"
    />
  );
}

export function WarehouseMovements({ movements, totalCount, filters, warehouses, users, partFilter }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Cambiar un filtro conserva los demás y vuelve a la primera página.
  const setFilter = (key: MovementFilterParam, value: string | null) => {
    const next = new URLSearchParams(searchParams?.toString());
    if (value) next.set(key, value); else next.delete(key);
    next.set("page", "1");
    router.push(`/warehouse?${next.toString()}`, { scroll: false });
  };

  // Quita los filtros indicados y conserva la búsqueda, que vive en la caja de la tabla, y el tamaño de página.
  const hrefWithout = (keys: readonly string[]) => {
    const next = new URLSearchParams(searchParams?.toString());
    for (const key of keys) next.delete(key);
    next.set("page", "1");
    return `/warehouse?${next.toString()}`;
  };

  // `DataTable` guarda la página en su propio estado y la escribe en la URL. Al cambiar un filtro se vuelve a montar
  // para que lea la primera página de la URL en vez de reponer la página en la que estaba.
  const tableKey = TABLE_RESET_PARAMS.map((key) => searchParams?.get(key) ?? "").join("|");

  const hasToolbarFilters = Boolean(filters.vin || filters.warehouseId || filters.type || filters.userId || filters.from || filters.to);
  const hasFilters = hasToolbarFilters || Boolean(filters.q);

  const columns: Column<MovementRow>[] = [
    { key: "performed_at", header: "Fecha", cell: (row) => fmtDateTime(row.performed_at) },
    {
      key: "movement_type",
      header: "Movimiento",
      cell: (row) => <StatusBadge value={row.movement_type} labels={MOVEMENT_TYPE_LABELS} variants={MOVEMENT_TYPE_VARIANTS} />
    },
    {
      key: "part_name",
      header: "Pieza",
      cell: (row) => (
        <div className="space-y-0.5 text-sm">
          <p className="font-medium">{row.part_name}</p>
          <p className="text-xs text-muted-foreground">{row.warehouse_name}</p>
        </div>
      )
    },
    {
      key: "part_number",
      header: "Código",
      cell: (row) => row.part_number
        ? <span className="font-mono text-xs [overflow-wrap:anywhere]">{row.part_number}</span>
        : <span className="text-muted-foreground">-</span>
    },
    {
      key: "quantity",
      header: "Cantidad",
      className: "text-right",
      cell: (row) => row.movement_type === "reassignment"
        ? <span className="text-muted-foreground">-</span>
        : <span className="tabular-nums">{row.movement_type === "exit" ? "−" : "+"}{row.quantity} <span className="text-xs text-muted-foreground">(queda {row.balance_after})</span></span>
    },
    { key: "original_vin", header: "VIN original", cell: (row) => <VinText vin={row.original_vin} /> },
    {
      key: "destination_vin",
      header: "VIN de destino",
      cell: (row) => (
        <div className="flex flex-col items-start gap-1">
          {row.movement_type === "entry" ? <span className="text-muted-foreground">-</span> : <VinText vin={row.destination_vin} vehicleId={row.destination_vehicle_id} />}
          {row.vin_differs ? <Badge variant="warning">Difiere del asignado</Badge> : null}
        </div>
      )
    },
    {
      key: "reason",
      header: "Motivo",
      cell: (row) => row.reason
        ? <span className="block max-w-[240px] text-sm [overflow-wrap:anywhere]">{row.reason}</span>
        : <span className="text-muted-foreground">-</span>
    },
    { key: "performed_by_name", header: "Usuario", hideOnMobile: true, cell: (row) => row.performed_by_name },
    {
      key: "notes",
      header: "Notas",
      hideOnMobile: true,
      cell: (row) => row.notes ? <span className="line-clamp-2 max-w-[200px]" title={row.notes}>{row.notes}</span> : <span className="text-muted-foreground">-</span>
    }
  ];

  return (
    <>
      {partFilter ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted px-3 py-2 text-sm">
          <p>Historial de <span className="font-medium">{partFilter.name}</span></p>
          <Button asChild variant="outline" size="sm">
            <Link href={hrefWithout(["part"])} scroll={false}>Ver todos los movimientos</Link>
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-end gap-2">
        <Select value={filters.warehouseId ?? "all"} onValueChange={(value) => setFilter("warehouse", value === "all" ? null : value)}>
          <SelectTrigger className="h-9 w-[200px]" aria-label="Filtrar por almacén"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los almacenes</SelectItem>
            {warehouses.map((warehouse) => <SelectItem key={warehouse.id} value={warehouse.id}>{warehouse.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filters.type ?? "all"} onValueChange={(value) => setFilter("type", value === "all" ? null : value)}>
          <SelectTrigger className="h-9 w-[190px]" aria-label="Filtrar por tipo de movimiento"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los movimientos</SelectItem>
            {MOVEMENT_TYPES.map((type) => <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filters.userId ?? "all"} onValueChange={(value) => setFilter("user", value === "all" ? null : value)}>
          <SelectTrigger className="h-9 w-[200px]" aria-label="Filtrar por usuario"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los usuarios</SelectItem>
            {users.map((user) => <SelectItem key={user.id} value={user.id}>{user.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <VinFilterInput value={filters.vin ?? ""} onCommit={(vin) => setFilter("vin", vin)} />
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          Desde
          <Input
            type="date" className="h-9 w-40 text-foreground" value={filters.from ?? ""} max={filters.to ?? undefined}
            onChange={(event) => setFilter("from", event.target.value || null)}
          />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          Hasta
          <Input
            type="date" className="h-9 w-40 text-foreground" value={filters.to ?? ""} min={filters.from ?? undefined}
            onChange={(event) => setFilter("to", event.target.value || null)}
          />
        </label>
        {hasToolbarFilters ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => router.push(hrefWithout(TOOLBAR_PARAMS), { scroll: false })}>
            Limpiar filtros
          </Button>
        ) : null}
      </div>

      <p role="status" className="text-sm text-muted-foreground">
        <span className="font-medium text-foreground">{totalCount.toLocaleString("es-DO")}</span>{" "}
        {totalCount === 1 ? "registro" : "registros"}{hasFilters ? " con estos filtros" : ""}
      </p>

      <DataTable
        key={tableKey}
        data={movements}
        columns={columns}
        searchPlaceholder="Buscar por pieza o código…"
        pageSize={MOVEMENT_DEFAULT_PAGE_SIZE}
        serverPagination
        totalServerCount={totalCount}
        emptyTitle="Sin movimientos"
        emptyDescription={hasFilters || partFilter
          ? "No hay movimientos con estos filtros."
          : "Las entradas, salidas y cambios de chasis aparecen aquí con su usuario y fecha."}
      />
    </>
  );
}
