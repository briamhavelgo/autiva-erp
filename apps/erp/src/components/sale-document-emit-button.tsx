"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { emitSaleDocumentAction } from "@/app/(dashboard)/sales/document-actions";
import { useToastAction } from "@/lib/use-toast-action";

export function SaleDocumentEmitButton({ orderId, code, label }: { orderId: string; code: string; label: string }) {
  const router = useRouter();
  const { state, submit, pending } = useToastAction(emitSaleDocumentAction);

  useEffect(() => {
    if (state.success) router.refresh();
  }, [router, state]);

  return (
    <form action={submit}>
      <input type="hidden" name="order_id" value={orderId} />
      <input type="hidden" name="document_code" value={code} />
      <button type="submit" disabled={pending} className="underline underline-offset-4 disabled:opacity-50">
        {pending ? "Emitiendo…" : label}
      </button>
    </form>
  );
}
