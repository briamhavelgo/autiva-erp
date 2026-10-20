"use client";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from "@autiva/ui/components";
import { formatAuditAction, formatAuditEntity, formatAuditSummary } from "./audit-format";

export function AuditEventDetail({
  action,
  entity,
  entityId,
  metadata
}: {
  action: string;
  entity: string | null;
  entityId: string | null;
  metadata: unknown;
}) {
  const actionLabel = formatAuditAction(action, metadata);
  const entityLabel = formatAuditEntity(entity);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="link" size="sm" className="h-auto max-w-full justify-start whitespace-normal px-0 py-1 text-left text-xs">
          {formatAuditSummary(metadata, entityId)}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{actionLabel}</DialogTitle>
          <DialogDescription>
            {entityLabel}{entityId ? ` · ID ${entityId}` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Metadatos del evento</h3>
          {metadata === null ? (
            <p className="text-sm text-muted-foreground">Sin metadatos asociados.</p>
          ) : (
            <pre className="max-h-[55vh] overflow-auto rounded-md bg-muted p-3 text-xs leading-relaxed">
              {JSON.stringify(metadata, null, 2)}
            </pre>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
