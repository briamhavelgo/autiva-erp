"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { Button, Card, CardContent } from "@autiva/ui/components";
import { fmtDate } from "@/lib/format";
import { markNotificationsReadAction } from "./actions";

export interface NotificationRow {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  app: string;
  read_at: string | null;
  created_at: string;
}

const CRM_URL = process.env.NEXT_PUBLIC_CRM_URL ?? "http://localhost:3001";

export function NotificationsList({ items }: { items: NotificationRow[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const unread = items.filter((item) => !item.read_at).length;

  async function markAll() {
    setPending(true);
    await markNotificationsReadAction();
    setPending(false);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">{unread > 0 ? `${unread} sin leer` : "Todo leído"}</p>
        <Button
          type="button"
          size="default"
          variant="outline"
          className="w-full sm:w-auto"
          onClick={markAll}
          disabled={pending || unread === 0}
        >
          {pending ? "Marcando…" : "Marcar todas como leídas"}
        </Button>
      </div>

      {items.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">Sin notificaciones todavía.</CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const external = item.app === "crm" && item.link;
            const content = (
              <>
                <div className="flex items-start justify-between gap-3">
                  <p className={`text-sm ${item.read_at ? "font-medium" : "font-semibold"}`}>{item.title}</p>
                  {!item.read_at ? <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand" aria-hidden /> : null}
                </div>
                {item.body ? <p className="mt-1 text-sm text-muted-foreground">{item.body}</p> : null}
                <p className="mt-2 text-xs text-muted-foreground">{fmtDate(item.created_at)}</p>
              </>
            );

            return (
              <Card
                key={item.id}
                className={
                  item.read_at
                    ? "transition-colors hover:border-brand/30 hover:bg-muted/30 active:bg-muted/40"
                    : "border-brand/30 bg-brand/5 transition-colors hover:bg-brand/10 active:bg-brand/15"
                }
              >
                <CardContent className="py-4">
                  {!item.link ? (
                    content
                  ) : external ? (
                    <a
                      href={`${CRM_URL}${item.link}`}
                      className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    >
                      {content}
                    </a>
                  ) : (
                    <Link
                      href={item.link}
                      className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    >
                      {content}
                    </Link>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
