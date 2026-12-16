import { describe, expect, it, vi } from "vitest";
import { submitFormInTransition } from "@/lib/form-submit";

describe("submitFormInTransition", () => {
  it("previene el envío nativo y manda el FormData dentro de startTransition (H-05)", () => {
    const preventDefault = vi.fn();
    const submit = vi.fn();
    let transitionCallback: (() => void) | null = null;
    const startTransition = vi.fn((callback: () => void) => {
      transitionCallback = callback;
    });
    const formData = new FormData();
    formData.set("ncf", "B0100000997");

    submitFormInTransition({ preventDefault }, formData, submit, startTransition);

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(startTransition).toHaveBeenCalledTimes(1);
    expect(submit).not.toHaveBeenCalled();

    transitionCallback?.();

    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(formData);
  });
});
