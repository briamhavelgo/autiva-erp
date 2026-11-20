"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { Button, Popover, PopoverContent, PopoverTrigger, Separator } from "@autiva/ui/components";
import { markNotificationsReadAction } from "@/app/(app)/notifications/actions";
import { CRM_TIME_ZONE } from "@/lib/lead-followups";

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

const ERP_URL = process.env.NEXT_PUBLIC_ERP_URL ?? "http://localhost:3002";

function href(item: NotificationItem): string | null {
  if (!item.link) return null;
  return item.type === "crm-post-sale-followup" ? `${ERP_URL}${item.link}` : item.link;
}

export function NotificationBell() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { items: NotificationItem[]; unreadCount: number };
      setItems(data.items);
      setUnread(data.unreadCount);
    } catch {
      // Se vuelve a intentar en el siguiente ciclo.
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 60000);
    return () => clearInterval(timer);
  }, [load]);

  async function markAll() {
    await markNotificationsReadAction();
    await load();
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unread > 0 ? `Notificaciones, ${unread} sin leer` : "Notificaciones"}
        >
          <Bell className="h-4 w-4" />
          {unread > 0 ? (
            <span aria-hidden className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} collisionPadding={12} className="w-[min(20rem,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center justify-between px-4 py-3">
          <p className="text-sm font-semibold">Notificaciones</p>
          {unread > 0 ? (
            <Button type="button" variant="ghost" size="sm" className="-mr-2 h-8 px-2 text-xs" onClick={markAll}>
              Marcar todas
            </Button>
          ) : null}
        </div>
        <Separator />
        <div className="max-h-[min(20rem,55dvh)] overflow-y-auto overscroll-contain">
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">Sin notificaciones todavía.</p>
          ) : items.map((item) => {
            const target = href(item);
            const content = (
              <>
                <div className="flex items-start justify-between gap-2">
                  <p className={`text-sm ${item.read_at ? "font-medium" : "font-semibold"}`}>{item.title}</p>
                  {!item.read_at ? <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand" aria-hidden /> : null}
                </div>
                {item.body ? <p className="mt-1 text-xs text-muted-foreground">{item.body}</p> : null}
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeZone: CRM_TIME_ZONE }).format(new Date(item.created_at))}
                </p>
              </>
            );
            return (
              <div key={item.id} className="border-b last:border-b-0">
                {target ? item.type === "crm-post-sale-followup" ? (
                  <a href={target} className="block px-4 py-3 hover:bg-muted/50" onClick={() => void markNotificationsReadAction([item.id])}>{content}</a>
                ) : (
                  <Link href={target} className="block px-4 py-3 hover:bg-muted/50" onClick={() => void markNotificationsReadAction([item.id])}>{content}</Link>
                ) : <div className="px-4 py-3">{content}</div>}
              </div>
            );
          })}
        </div>
        <Separator />
        <Link href="/notifications" className="block px-4 py-3 text-center text-sm font-medium text-brand hover:bg-muted/50" onClick={() => setOpen(false)}>
          Ver todas
        </Link>
      </PopoverContent>
    </Popover>
  );
}
