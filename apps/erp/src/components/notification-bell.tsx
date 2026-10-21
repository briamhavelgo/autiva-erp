"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { Button, Popover, PopoverContent, PopoverTrigger, Separator } from "@autiva/ui/components";
import { createSupabaseBrowserClient } from "@autiva/database/supabase-browser";
import { fmtDate } from "@/lib/format";
import { markNotificationsReadAction } from "@/app/(dashboard)/notifications/actions";

interface NotificationItem {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  app: string;
  read_at: string | null;
  created_at: string;
}

const CRM_URL = process.env.NEXT_PUBLIC_CRM_URL ?? "http://localhost:3001";

export function NotificationBell({ dealerId }: { dealerId?: string }) {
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
      // Sin red: se sincroniza al volver a la pestaña o con Realtime.
    }
  }, []);

  useEffect(() => {
    void load();
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("focus", refreshWhenVisible);
    return () => {
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("focus", refreshWhenVisible);
    };
  }, [load]);

  useEffect(() => {
    if (!dealerId) return;
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(`notifications:${dealerId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `dealer_id=eq.${dealerId}` },
        () => void load()
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "notifications", filter: `dealer_id=eq.${dealerId}` },
        () => void load()
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void load();
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [dealerId, load]);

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
            <span
              aria-hidden
              className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground"
            >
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
          ) : (
            items.map((item) => {
              const href = item.link ? (item.app === "crm" ? `${CRM_URL}${item.link}` : item.link) : null;
              const body = (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <p className={`text-sm ${item.read_at ? "font-medium" : "font-semibold"}`}>{item.title}</p>
                    {!item.read_at ? <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand" aria-hidden /> : null}
                  </div>
                  {item.body ? <p className="mt-1 text-xs text-muted-foreground">{item.body}</p> : null}
                  <p className="mt-1 text-[11px] text-muted-foreground">{fmtDate(item.created_at)}</p>
                </>
              );

              return (
                <div key={item.id} className="border-b last:border-b-0">
                  {href ? (
                    item.app === "crm" ? (
                      <a
                        href={href}
                        className="block px-4 py-3 hover:bg-muted/50 active:bg-muted/70"
                        onClick={() => void markNotificationsReadAction([item.id])}
                      >
                        {body}
                      </a>
                    ) : (
                      <Link
                        href={href}
                        className="block px-4 py-3 hover:bg-muted/50 active:bg-muted/70"
                        onClick={() => void markNotificationsReadAction([item.id])}
                      >
                        {body}
                      </Link>
                    )
                  ) : (
                    <div className="px-4 py-3">{body}</div>
                  )}
                </div>
              );
            })
          )}
        </div>
        <Separator />
        <Link
          href="/notifications"
          className="block px-4 py-3 text-center text-sm font-medium text-brand hover:bg-muted/50 active:bg-muted/70"
          onClick={() => setOpen(false)}
        >
          Ver todas
        </Link>
      </PopoverContent>
    </Popover>
  );
}
