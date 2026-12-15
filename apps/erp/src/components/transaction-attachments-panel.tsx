"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, FileText, Trash2, Upload } from "lucide-react";
import { createSupabaseBrowserClient } from "@autiva/database/supabase-browser";
import { Button } from "@autiva/ui/components";
import { Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { Input } from "@autiva/ui/components";
import { Label } from "@autiva/ui/components";
import { fmtDate } from "@/lib/format";
import {
  FINANCE_ATTACHMENTS_BUCKET,
  MAX_FINANCE_ATTACHMENT_BYTES,
} from "@/lib/transaction-attachments";
import {
  completeTransactionAttachmentUploadAction,
  prepareTransactionAttachmentUploadAction,
  removeTransactionAttachmentAction,
} from "@/app/(dashboard)/finance/attachment-actions";

export type TransactionAttachmentItem = {
  id: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  description: string | null;
  created_at: string;
};

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TransactionAttachmentsPanel({
  transactionId,
  attachments,
  canEdit,
}: {
  transactionId: string;
  attachments: TransactionAttachmentItem[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const handleUpload = (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError("Selecciona un archivo PDF o imagen.");
      return;
    }
    if (file.size > MAX_FINANCE_ATTACHMENT_BYTES) {
      setError("El archivo supera el límite de 10 MB.");
      return;
    }
    setError(null);

    startTransition(async () => {
      const prepData = new FormData();
      prepData.set("transactionId", transactionId);
      prepData.set("fileName", file.name);
      prepData.set("contentType", file.type);
      prepData.set("sizeBytes", String(file.size));

      const prep = (await prepareTransactionAttachmentUploadAction({}, prepData)) as {
        error?: string;
        path?: string;
        token?: string;
      };
      if (prep.error) {
        setError(prep.error);
        return;
      }
      if (!prep.path || !prep.token) {
        setError("No se pudo iniciar la carga.");
        return;
      }

      const browser = createSupabaseBrowserClient();
      const { error: uploadError } = await browser.storage
        .from(FINANCE_ATTACHMENTS_BUCKET)
        .uploadToSignedUrl(prep.path, prep.token, file, { contentType: file.type });

      if (uploadError) {
        setError(uploadError.message);
        return;
      }

      const compData = new FormData();
      compData.set("transactionId", transactionId);
      compData.set("path", prep.path);
      compData.set("fileName", file.name);
      compData.set("contentType", file.type);
      compData.set("sizeBytes", String(file.size));
      if (description.trim()) compData.set("description", description.trim());

      const comp = await completeTransactionAttachmentUploadAction({}, compData);
      if ("error" in comp && comp.error) {
        setError(comp.error);
        return;
      }

      setFile(null);
      setDescription("");
      router.refresh();
    });
  };

  const handleRemove = (attachmentId: string) => {
    setError(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("attachmentId", attachmentId);
      fd.set("transactionId", transactionId);
      const res = await removeTransactionAttachmentAction({}, fd);
      if ("error" in res && res.error) {
        setError(res.error);
        return;
      }
      router.refresh();
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          Soportes adjuntos ({attachments.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {canEdit ? (
          <form onSubmit={handleUpload} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="finance-attachment-file" className="text-xs">
                Archivo (PDF, JPG, PNG, WEBP · máx. 10 MB)
              </Label>
              <Input
                id="finance-attachment-file"
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="finance-attachment-desc" className="text-xs">
                Descripción (opcional)
              </Label>
              <Input
                id="finance-attachment-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={300}
                placeholder="Ej: Comprobante de transferencia"
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" size="sm" disabled={pending || !file}>
                <Upload className="mr-1.5 h-4 w-4" />
                {pending ? "Subiendo..." : "Adjuntar soporte"}
              </Button>
            </div>
          </form>
        ) : null}

        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        {attachments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin soportes adjuntos.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {attachments.map((att) => (
              <li key={att.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-medium">
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{att.file_name}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {fmtSize(att.size_bytes)} · {fmtDate(att.created_at)}
                    {att.description ? ` · ${att.description}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button asChild variant="outline" size="sm">
                    <a
                      href={`/api/finance/attachments/${att.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink className="mr-1 h-3.5 w-3.5" />
                      Abrir
                    </a>
                  </Button>
                  {canEdit ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={pending}
                      onClick={() => handleRemove(att.id)}
                      title="Eliminar soporte"
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
