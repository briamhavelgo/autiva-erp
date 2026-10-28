"use client";

import { useRouter } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";

export function AuditFilter({ dealers, current }: { dealers: { id: string; name: string }[]; current: string }) {
  const router = useRouter();

  return (
    <Select value={current || "__all"} onValueChange={(v) => router.push(v === "__all" ? "/admin/audit" : `/admin/audit?dealer=${v}`)}>
      <SelectTrigger className="w-full sm:w-56">
        <SelectValue placeholder="Filtrar por dealer" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all">Todos</SelectItem>
        <SelectItem value="platform">Plataforma (sin dealer)</SelectItem>
        {dealers.map((d) => (
          <SelectItem key={d.id} value={d.id}>
            {d.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
