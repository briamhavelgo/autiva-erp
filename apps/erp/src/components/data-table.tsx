"use client";

import { useMemo, useState, useEffect, type ReactNode } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@autiva/ui/components";
import { ArrowDown, ArrowUp, ChevronsUpDown, ChevronLeft, ChevronRight, Search, Inbox } from "lucide-react";
import { cn } from "@autiva/ui/lib/utils";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number;
  className?: string;
}

interface DataTableProps<T> {
  data: T[];
  columns: Column<T>[];
  searchKeys?: string[];
  searchPlaceholder?: string;
  toolbar?: ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyIcon?: ReactNode;
  emptyAction?: ReactNode;
  pageSize?: number;
  serverPagination?: boolean;
  totalServerCount?: number;
  tableScrollLabel?: string;
}

type AnyRow = object;

export function DataTable<T extends AnyRow>({
  data,
  columns,
  searchKeys,
  searchPlaceholder = "Buscar…",
  toolbar,
  emptyTitle = "Sin resultados",
  emptyDescription,
  emptyIcon,
  emptyAction,
  pageSize = 10,
  serverPagination = false,
  totalServerCount = 0,
  tableScrollLabel
}: DataTableProps<T>) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const urlPage = Number(searchParams?.get("page") ?? 1) - 1;
  const urlSize = Number(searchParams?.get("size") ?? pageSize);
  const urlQuery = searchParams?.get("q") ?? "";

  const [query, setQuery] = useState(serverPagination ? urlQuery : "");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(serverPagination ? Math.max(0, urlPage) : 0);
  const [size, setSize] = useState(serverPagination ? urlSize : pageSize);

  useEffect(() => {
    if (!serverPagination) return;

    const currentPage = Math.max(0, urlPage);
    const currentQuery = searchParams?.get("q") ?? "";
    const currentSize = urlSize;
    if (query === currentQuery && page === currentPage && size === currentSize) return;

    const timeout = window.setTimeout(() => {
      const p = new URLSearchParams(searchParams?.toString());
      if (query) p.set("q", query); else p.delete("q");
      p.set("page", String(page + 1));
      p.set("size", String(size));
      router.replace(`${pathname}?${p.toString()}`);
    }, 250);

    return () => window.clearTimeout(timeout);
  }, [query, page, size, serverPagination, pathname, router, searchParams, urlPage, urlSize]);

  const filtered = useMemo(() => {
    if (serverPagination) return data;
    const q = query.trim().toLowerCase();
    let rows = data;
    if (q) {
      rows = rows.filter((row) => {
        const keys = searchKeys ?? columns.map((c) => c.key);
        return keys.some((k) => {
          const v = (row as Record<string, unknown>)[k];
          return v != null && String(v).toLowerCase().includes(q);
        });
      });
    }
    if (sortKey) {
      const col = columns.find((c) => c.key === sortKey);
      const get = col?.sortValue ?? ((r: T) => String((r as Record<string, unknown>)[sortKey] ?? ""));
      rows = [...rows].sort((a, b) => {
        const av = get(a);
        const bv = get(b);
        const cmp = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv));
        return sortDir === "asc" ? cmp : -cmp;
      });
    }
    return rows;
  }, [data, query, sortKey, sortDir, searchKeys, columns, serverPagination]);

  const totalLength = serverPagination ? totalServerCount : filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalLength / size));
  const current = serverPagination ? page : Math.min(page, totalPages - 1);
  const rows = serverPagination ? data : filtered.slice(current * size, current * size + size);

  const toggleSort = (key: string) => {
    if (serverPagination) return; // Basic server support: skip sorting for now unless handled via URL
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input 
            value={query} 
            onChange={(e) => { 
              setQuery(e.target.value); 
              setPage(0); 
            }} 
            placeholder={searchPlaceholder} 
            className="pl-8" 
          />
        </div>
        {toolbar}
      </div>

      <div className="rounded-lg border">
        {tableScrollLabel ? (
          <p className="px-3 pt-2 text-xs text-muted-foreground sm:hidden">Desliza horizontalmente para consultar todas las columnas.</p>
        ) : null}
        <Table scrollRegionLabel={tableScrollLabel}>
          <TableHeader>
            <TableRow>
              {columns.map((col) => (
                <TableHead key={col.key} className={col.className}>
                  {col.sortValue && !serverPagination ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className="inline-flex items-center gap-1 hover:text-foreground"
                    >
                      {col.header}
                      {sortKey === col.key ? (
                        sortDir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
                      ) : (
                        <ChevronsUpDown className="h-3 w-3 opacity-50" />
                      )}
                    </button>
                  ) : (
                    col.header
                  )}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length ? (
              rows.map((row, i) => (
                <TableRow key={i}>
                  {columns.map((col) => (
                    <TableCell key={col.key} className={col.className}>
                      {col.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-44 text-center py-8">
                  <div className="flex flex-col items-center justify-center max-w-sm mx-auto space-y-2.5">
                    <div className="rounded-full bg-muted/60 p-3 text-muted-foreground border shadow-xs">
                      {emptyIcon ?? <Inbox className="h-6 w-6" />}
                    </div>
                    <p className="text-sm font-semibold text-foreground">{emptyTitle}</p>
                    {emptyDescription ? (
                      <p className="text-xs text-muted-foreground max-w-xs">{emptyDescription}</p>
                    ) : null}
                    {emptyAction ? <div className="pt-1">{emptyAction}</div> : null}
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <Select value={String(size)} onValueChange={(v) => { setSize(Number(v)); setPage(0); }}>
          <SelectTrigger className="h-8 w-[110px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[10, 20, 50, 100].map((n) => (
              <SelectItem key={n} value={String(n)}>
                {n} filas
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p>
          {totalLength} registro{totalLength === 1 ? "" : "s"}
        </p>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" disabled={current <= 0} onClick={() => setPage(current - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className={cn("px-2")}>
            {current + 1} / {totalPages}
          </span>
          <Button variant="outline" size="sm" disabled={current >= totalPages - 1} onClick={() => setPage(current + 1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
