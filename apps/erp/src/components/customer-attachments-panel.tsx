"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { createSupabaseBrowserClient } from "@autiva/database/supabase-browser";
import { fmtDate } from "@/lib/format";
import { REMOVAL_REASON_MAX, RETENTION_NOTICE } from "@/lib/retention";
import {
  CUSTOMER_ATTACHMENT_BUCKET,
  CUSTOMER_ATTACHMENT_KINDS,
  CUSTOMER_ATTACHMENT_KIND_LABELS,
  formatAttachmentSize,
  isCustomerAttachmentKind
} from "@/lib/customer-attachments";
import {
  completeCustomerAttachmentUploadAction,
  prepareCustomerAttachmentUploadAction,
  removeCustomerAttachmentAction
} from "@/app/(dashboard)/customers/attachment-actions";

export interface CustomerAttachmentRow {
  id: string;
  kind: string;
  file_name: string;
  description: string | null;
  size_bytes: number;
  created_at: string;
}

export interface RemovedAttachmentRow extends CustomerAttachmentRow {
  removed_at: string;
  removal_reason: string | null;
}

// Documentos del cliente (identidad y autorizaciones): se adjuntan una vez y sirven para todas sus ventas.
// La carga va directo al almacenamiento con una URL firmada; el servidor valida el archivo antes de registrarlo.
export function CustomerAttachmentsPanel({
  customerId,
  attachments,
  removed = [],
  canUpload,
  canRemove,
  manageHref
}: {
  customerId: string;
  attachments: CustomerAttachmentRow[];
  /** Documentos retirados: se conservan 10 años y solo se consultan. */
  removed?: RemovedAttachmentRow[];
  canUpload: boolean;
  canRemove: boolean;
  /** En una venta el panel es de consulta: enlaza a la ficha del cliente, donde se administran. */
  manageHref?: string;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<string>("identity");
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});
  const [pending, setPending] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [askingId, setAskingId] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      setMessage({ error: "Selecciona un archivo" });
      return;
    }
    if (!isCustomerAttachmentKind(kind)) {
      setMessage({ error: "Elige el tipo de documento" });
      return;
    }
    const input = { kind, fileName: file.name, contentType: file.type, size: file.size, description: String(formData.get("description") ?? "") };
    setPending(true);
    setMessage({});
    try {
      const prepared = await prepareCustomerAttachmentUploadAction(customerId, input);
      if (prepared.error || !prepared.path || !prepared.token) {
        setMessage({ error: prepared.error ?? "No se pudo preparar la carga del archivo" });
        return;
      }
      const { error: uploadError } = await createSupabaseBrowserClient()
        .storage.from(CUSTOMER_ATTACHMENT_BUCKET)
        .uploadToSignedUrl(prepared.path, prepared.token, file, { contentType: file.type });
      if (uploadError) {
        setMessage({ error: "No se pudo guardar el archivo" });
        return;
      }
      const result = await completeCustomerAttachmentUploadAction(customerId, { ...input, path: prepared.path });
      setMessage(result);
      if (result.success) {
        form.reset();
        router.refresh();
      }
    } catch {
      setMessage({ error: "No se pudo guardar el archivo" });
    } finally {
      setPending(false);
    }
  };

  const handleRemove = async (attachment: CustomerAttachmentRow) => {
    setRemovingId(attachment.id);
    setMessage({});
    try {
      const result = await removeCustomerAttachmentAction(attachment.id, reason);
      setMessage(result);
      if (result.success) {
        setAskingId(null);
        setReason("");
        router.refresh();
      }
    } catch {
      setMessage({ error: "No se pudo retirar el documento" });
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <Card>
      <CardHeader><CardTitle>Documentos del cliente</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Se adjuntan una vez al cliente y sirven para todas sus ventas.
          {manageHref ? <> Se administran desde la <a href={manageHref} className="text-primary underline-offset-2 hover:underline">ficha del cliente</a>.</> : null}
        </p>
        {attachments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Este cliente no tiene documentos adjuntos.</p>
        ) : (
          <ul className="divide-y rounded-md border px-3 text-sm">
            {attachments.map((attachment) => (
              <li key={attachment.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div className="min-w-0">
                  <a
                    href={`/api/customers/attachments/${attachment.id}`}
                    className="text-primary underline-offset-2 hover:underline [overflow-wrap:anywhere]"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {attachment.file_name}
                  </a>
                  <span className="text-xs text-muted-foreground"> · {formatAttachmentSize(attachment.size_bytes)} · {fmtDate(attachment.created_at)}</span>
                  {attachment.description ? <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">{attachment.description}</span> : null}
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{CUSTOMER_ATTACHMENT_KIND_LABELS[attachment.kind as keyof typeof CUSTOMER_ATTACHMENT_KIND_LABELS] ?? attachment.kind}</Badge>
                  {canRemove ? (
                    <Button type="button" variant="ghost" size="sm" disabled={removingId === attachment.id} onClick={() => { setAskingId(askingId === attachment.id ? null : attachment.id); setReason(""); setMessage({}); }}>
                      Retirar
                    </Button>
                  ) : null}
                </div>
                {askingId === attachment.id ? (
                  <div className="w-full basis-full">
                  <div className="grid gap-2 rounded-md bg-muted/40 p-3 sm:max-w-md">
                    <Label htmlFor={`removal-reason-${attachment.id}`}>Motivo del retiro *</Label>
                    <Input
                      id={`removal-reason-${attachment.id}`}
                      value={reason}
                      maxLength={REMOVAL_REASON_MAX}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder="Ej.: se cargó el archivo equivocado"
                    />
                    <p className="text-xs text-muted-foreground">{RETENTION_NOTICE}</p>
                    {message.error ? <p role="alert" className="text-sm text-destructive">{message.error}</p> : null}
                    <div className="flex gap-2">
                      <Button type="button" size="sm" disabled={removingId === attachment.id} onClick={() => handleRemove(attachment)}>
                        {removingId === attachment.id ? "Retirando…" : "Confirmar retiro"}
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => { setAskingId(null); setReason(""); }}>Cancelar</Button>
                    </div>
                  </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {removed.length > 0 ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">Retirados (se conservan 10 años)</p>
            <ul className="divide-y rounded-md border px-3 text-sm text-muted-foreground">
              {removed.map((attachment) => (
                <li key={attachment.id} className="py-2">
                  <a
                    href={`/api/customers/attachments/${attachment.id}`}
                    className="underline-offset-2 hover:underline [overflow-wrap:anywhere]"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {attachment.file_name}
                  </a>
                  <span className="text-xs"> · {CUSTOMER_ATTACHMENT_KIND_LABELS[attachment.kind as keyof typeof CUSTOMER_ATTACHMENT_KIND_LABELS] ?? attachment.kind} · retirado el {fmtDate(attachment.removed_at)}</span>
                  {attachment.removal_reason ? <span className="block text-xs [overflow-wrap:anywhere]">Motivo: {attachment.removal_reason}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {canUpload ? (
          <form onSubmit={handleSubmit} className="grid gap-2 sm:max-w-md">
            <Label htmlFor="customer-attachment-kind">Tipo de documento</Label>
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger id="customer-attachment-kind"><SelectValue /></SelectTrigger>
              <SelectContent>
                {CUSTOMER_ATTACHMENT_KINDS.map((value) => (
                  <SelectItem key={value} value={value}>{CUSTOMER_ATTACHMENT_KIND_LABELS[value]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Label htmlFor="customer-attachment-file">Archivo (PDF, JPEG, PNG o WEBP, máx. 10 MB)</Label>
            <Input id="customer-attachment-file" name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required />
            <Label htmlFor="customer-attachment-description">Descripción (opcional)</Label>
            <Input id="customer-attachment-description" name="description" maxLength={300} placeholder="Ej.: Cédula, ambos lados" />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" size="sm" disabled={pending}>{pending ? "Subiendo…" : "Adjuntar documento"}</Button>
            </div>
          </form>
        ) : null}
        {message.error && !askingId ? <p role="alert" className="text-sm text-destructive">{message.error}</p> : null}
        {message.success ? <p role="status" className="text-sm text-success">{message.success}</p> : null}
      </CardContent>
    </Card>
  );
}
