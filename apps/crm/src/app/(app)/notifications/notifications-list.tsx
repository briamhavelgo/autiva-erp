"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, CardContent, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { CRM_TIME_ZONE } from "@/lib/lead-followups";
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

const ERP_URL = process.env.NEXT_PUBLIC_ERP_URL ?? "http://localhost:3002";

function notificationHref(item: NotificationRow): string | null {
  if (!item.link) return null;
  return item.type === "crm-post-sale-followup" ? `${ERP_URL}${item.link}` : item.link;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeStyle: "short", timeZone: CRM_TIME_ZONE })
    .format(new Date(value));
}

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

  async function markOne(id: string) {
    await markNotificationsReadAction([id]);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">{unread > 0 ? `${unread} sin leer` : "Todo leído"}</p>
        <Button type="button" variant="outline" onClick={markAll} disabled={pending || unread === 0}>
          {pending ? "Marcando…" : "Marcar todas como leídas"}
        </Button>
      </div>
      {items.length === 0 ? (
        <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">Sin notificaciones todavía.</CardContent></Card>
      ) : (
        <Table scrollRegionLabel="Notificaciones CRM">
          <TableHeader>
            <TableRow>
              <TableHead>Notificación</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead>Estado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => {
              const href = notificationHref(item);
              const content = (
                <>
                  <span className={item.read_at ? "font-medium" : "font-semibold"}>{item.title}</span>
                  {item.body ? <span className="mt-1 block text-sm text-muted-foreground">{item.body}</span> : null}
                </>
              );
              return (
                <TableRow key={item.id}>
                  <TableCell>
                    {href ? (
                      item.type === "crm-post-sale-followup" ? (
                        <a href={href} onClick={() => void markOne(item.id)}>{content}</a>
                      ) : (
                        <Link href={href} onClick={() => void markOne(item.id)}>{content}</Link>
                      )
                    ) : content}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(item.created_at)}</TableCell>
                  <TableCell>{item.read_at ? "Leída" : "Sin leer"}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
