"use client";

import { Button } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { markPayable609ReportableAction } from "./actions";

export function MarkPayable609Button({ payableId }: { payableId: string }) {
  const { submit, pending } = useToastAction(markPayable609ReportableAction);

  return (
    <form action={submit}>
      <input type="hidden" name="payable_id" value={payableId} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "Marcando..." : "Marcar para 609"}
      </Button>
    </form>
  );
}
