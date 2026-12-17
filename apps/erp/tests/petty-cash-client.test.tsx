import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({
  hookValues: [] as unknown[],
  hookIndex: 0,
  createDisbursement: vi.fn(),
  pending: false
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: <T,>(initial: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] => {
      const index = env.hookIndex++;
      if (!(index in env.hookValues)) {
        env.hookValues[index] = typeof initial === "function" ? (initial as () => T)() : initial;
      }
      return [
        env.hookValues[index] as T,
        (next) => {
          env.hookValues[index] = typeof next === "function"
            ? (next as (prev: T) => T)(env.hookValues[index] as T)
            : next;
        }
      ];
    },
    useEffect: () => {}
  };
});
vi.mock("@/lib/use-toast-action", () => ({
  useToastAction: (action: (previous: unknown, fd: FormData) => Promise<unknown>) => ({
    submit: (fd: FormData) => action({}, fd),
    pending: env.pending
  })
}));
vi.mock("@/app/(dashboard)/accounting/petty-cash/actions", () => ({
  configurePettyCashBoxAction: vi.fn(),
  createPettyCashDisbursementAction: env.createDisbursement,
  decidePettyCashReplenishmentAction: vi.fn(),
  formalizePettyCashDisbursementAction: vi.fn(),
  payPettyCashReplenishmentAction: vi.fn(),
  requestPettyCashReplenishmentAction: vi.fn(),
  returnPettyCashSurplusAction: vi.fn()
}));
import { PettyCashClient } from "@/app/(dashboard)/accounting/petty-cash/petty-cash-client";

const FIRST_ID = "11111111-1111-4111-8111-111111111111";
const NEXT_ID = "22222222-2222-4222-8222-222222222222";

function render(banks: Array<{ id: string; name: string; currency: string }>, replenishmentCurrency = "DOP") {
  return renderToStaticMarkup(
    <PettyCashClient
      canEdit
      initialDisbursementSubmissionId={FIRST_ID}
      boxes={[]}
      cashBoxOptions={[]}
      profileOptions={[]}
      disbursements={[]}
      replenishments={[{
        id: "rep-1",
        pettyCashBoxId: "box-1",
        date: "2026-12-09",
        totalAmount: 3300,
        currency: replenishmentCurrency,
        status: "approved",
        requestedByName: "Franco Finanzas",
        canApprove: false,
        paymentReference: null
      }]}
      conceptOptions={[]}
      accountOptions={[]}
      payable606Options={[]}
      bankOptions={banks}
    />
  );
}

describe("PettyCashClient · pago de la reposición", () => {
  it("solo ofrece bancos de la misma moneda que la reposición", () => {
    const html = render([
      { id: "bank-dop", name: "Banco Popular (DOP)", currency: "DOP" },
      { id: "bank-usd", name: "Banreservas Dólares (USD)", currency: "USD" }
    ]);

    expect(html).toContain("Banco Popular (DOP)");
    expect(html).not.toContain("Banreservas Dólares (USD)");
    expect(html).toContain("Pagar desde banco");
  });

  it("avisa y no muestra el formulario si no hay un banco en la moneda de la reposición", () => {
    const html = render([{ id: "bank-usd", name: "Banreservas Dólares (USD)", currency: "USD" }]);

    expect(html).toContain("No hay una cuenta bancaria en DOP con cuenta contable para pagar esta reposición.");
    expect(html).not.toContain("Pagar desde banco");
    expect(html).not.toContain("Banreservas Dólares (USD)");
  });
});

function renderDisbursements(kinds: Array<string | null>) {
  return renderToStaticMarkup(
    <PettyCashClient
      canEdit
      initialDisbursementSubmissionId={FIRST_ID}
      boxes={[]}
      cashBoxOptions={[]}
      profileOptions={[]}
      disbursements={kinds.map((kind, index) => ({
        id: `disb-${index}`,
        pettyCashBoxId: "box-1",
        date: "2026-12-10",
        amount: 2500,
        returnedAmount: 0,
        netAmount: 2500,
        currency: "DOP",
        beneficiary: `Beneficiario ${index}`,
        description: "Vale formalizado",
        status: "formalized",
        formalizationKind: kind
      }))}
      replenishments={[]}
      conceptOptions={[]}
      accountOptions={[]}
      payable606Options={[]}
      bankOptions={[]}
    />
  );
}

describe("PettyCashClient · Ver asiento", () => {
  it("ofrece el asiento de un gasto menor formalizado", () => {
    expect(renderDisbursements(["minor_expense"])).toContain("source_type=petty_cash_disbursement&amp;source_id=disb-0");
  });

  it("no ofrece un enlace vacío para un vale formalizado con 606 (su asiento es el pago al proveedor)", () => {
    const html = renderDisbursements(["supplier_606"]);

    expect(html).toContain("Vale formalizado");
    expect(html).not.toContain("Ver asiento");
  });
});

describe("PettyCashClient · intención de vale", () => {
  const props = {
    canEdit: true,
    initialDisbursementSubmissionId: FIRST_ID,
    boxes: [{
      id: "pc-1",
      cashBoxId: "cash-1",
      name: "Caja chica",
      currency: "DOP",
      balance: 1000,
      permanentFundAmount: 1000,
      maxDisbursementAmount: null,
      replenishmentThresholdAmount: null,
      custodianName: "Custodio",
      supervisorName: null,
      isActive: true
    }],
    cashBoxOptions: [],
    profileOptions: [],
    disbursements: [],
    replenishments: [],
    conceptOptions: [],
    accountOptions: [],
    payable606Options: [],
    bankOptions: []
  };

  beforeEach(() => {
    env.hookValues = [];
    env.hookIndex = 0;
    env.createDisbursement.mockReset();
    vi.stubGlobal("window", {
      crypto: { randomUUID: () => NEXT_ID }
    });
  });

  function renderTree(initialDisbursementSubmissionId = FIRST_ID) {
    env.hookIndex = 0;
    return PettyCashClient({ ...props, initialDisbursementSubmissionId });
  }

  function find(node: unknown, predicate: (el: { type?: unknown; props?: Record<string, unknown> }) => boolean): {
    type?: unknown;
    props?: Record<string, unknown>;
  } | undefined {
    if (node === null || typeof node !== "object") return undefined;
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = find(child, predicate);
        if (found) return found;
      }
      return undefined;
    }
    const el = node as { type?: unknown; props?: Record<string, unknown> };
    if (predicate(el)) return el;
    return find(el.props?.children, predicate);
  }

  function disbursementForm() {
    const form = find(renderTree(), (el) => el.type === "form"
      && Boolean(find(el.props?.children, (child) => child.type === "input" && child.props?.name === "submission_id")));
    if (!form) throw new Error("formulario de vale no presente");
    return form;
  }

  function submissionId() {
    const input = find(disbursementForm().props?.children, (el) => el.type === "input" && el.props?.name === "submission_id");
    return input?.props?.value;
  }

  function field(name: string) {
    return find(disbursementForm().props?.children, (el) =>
      el.props?.name === name
    );
  }

  function changeField(name: string, value: string) {
    const onChange = field(name)?.props?.onChange as ((event: { target: { value: string } }) => void) | undefined;
    if (!onChange) throw new Error(`campo ${name} no permite edición`);
    onChange({ target: { value } });
  }

  async function submit() {
    const form = disbursementForm();
    const action = form.props?.action as (fd: FormData) => Promise<unknown>;
    const data = new FormData();
    for (const name of ["submission_id", "petty_cash_box_id", "amount", "disbursement_date", "beneficiary", "description"]) {
      data.set(name, String(field(name)?.props?.value ?? ""));
    }
    return action(data);
  }

  it("deshabilita los campos del vale mientras la acción está pendiente", () => {
    env.pending = true;
    try {
      const fieldset = find(disbursementForm().props?.children, (el) => el.type === "fieldset");
      expect(fieldset?.props?.disabled).toBe(true);
    } finally {
      env.pending = false;
    }
  });

  it("conserva la clave y valores ante rechazo; permite corregir y rota solo tras éxito", async () => {
    env.createDisbursement
      .mockResolvedValueOnce({ error: "Monto inválido" })
      .mockResolvedValueOnce({ error: "Monto inválido" })
      .mockResolvedValueOnce({ success: "Vale creado" });

    changeField("petty_cash_box_id", "pc-1");
    changeField("amount", "10");
    changeField("beneficiary", "Beneficiario");
    changeField("description", "Compra inicial");
    expect(submissionId()).toBe(FIRST_ID);
    await submit();
    expect(submissionId()).toBe(FIRST_ID);

    expect(env.createDisbursement.mock.calls[0]?.[1].get("submission_id")).toBe(FIRST_ID);
    expect(field("amount")?.props?.value).toBe("10");
    expect(field("beneficiary")?.props?.value).toBe("Beneficiario");
    expect(field("description")?.props?.value).toBe("Compra inicial");

    await submit();
    expect(env.createDisbursement.mock.calls[1]?.[1].get("submission_id")).toBe(FIRST_ID);
    expect(env.createDisbursement.mock.calls[1]?.[1].get("description")).toBe("Compra inicial");

    changeField("amount", "12");
    changeField("description", "Compra corregida");
    await submit();
    expect(env.createDisbursement.mock.calls[2]?.[1].get("submission_id")).toBe(FIRST_ID);
    expect(env.createDisbursement.mock.calls[2]?.[1].get("amount")).toBe("12");
    expect(env.createDisbursement.mock.calls[2]?.[1].get("description")).toBe("Compra corregida");
    expect(submissionId()).toBe(NEXT_ID);
    expect(field("amount")?.props?.value).toBe("");
    expect(field("beneficiary")?.props?.value).toBe("");
  });

  it("mantiene la clave ante timeout, advierte revisar vales y un remount crea una intención nueva sin storage", async () => {
    env.createDisbursement.mockRejectedValueOnce(new Error("network timeout"));
    const result = await submit() as { error: string };
    expect(submissionId()).toBe(FIRST_ID);
    expect(env.createDisbursement.mock.calls[0]?.[1].get("submission_id")).toBe(FIRST_ID);
    expect(result.error).toContain("Revisa los vales antes de reenviar");
    // Simulate a fresh mount after navigation; the server supplies a new initial intent.
    env.hookValues = [];
    expect(submissionIdForRender(NEXT_ID)).toBe(NEXT_ID);
  });

  function submissionIdForRender(initialId: string) {
    const input = find(renderTree(initialId), (el) => el.type === "input" && el.props?.name === "submission_id");
    return input?.props?.value;
  }

  it("incluye la clave UUID en el formulario renderizado", () => {
    env.hookIndex = 0;
    const html = renderToStaticMarkup(<PettyCashClient {...props} />);
    expect(html).toContain(`name="submission_id" value="${FIRST_ID}"`);
  });
});
