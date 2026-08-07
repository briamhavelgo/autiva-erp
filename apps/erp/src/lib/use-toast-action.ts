"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";

export interface ActionResult {
  error?: string;
  success?: string;
}

/** useActionState + toast para acciones de servidor. */
export function useToastAction(action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>) {
  const [state, submit, pending] = useActionState(action, {});
  useEffect(() => {
    if (state.error) toast.error(state.error);
    if (state.success) toast.success(state.success);
  }, [state]);
  return { state, submit, pending };
}
