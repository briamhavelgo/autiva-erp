import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Sin jsdom en el repo, los hooks se sustituyen por un dispatcher persistente:
// cada render del componente real consume este store, así las acciones de los
// formularios y los effects (ids de solicitud) se comportan como en el navegador.
const env = vi.hoisted(() => {
  const actionStates = new Map<unknown, unknown>();
  const submissions = new Map<unknown, FormData>();
  const hooks = { store: [] as unknown[], index: 0, effects: [] as Array<() => void>, dirty: false };

  const useFakeState = <T,>(initial: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] => {
    const i = hooks.index++;
    if (!(i in hooks.store)) hooks.store[i] = typeof initial === "function" ? (initial as () => T)() : initial;
    const set = (next: T | ((prev: T) => T)) => {
      const value = typeof next === "function" ? (next as (prev: T) => T)(hooks.store[i] as T) : next;
      if (!Object.is(value, hooks.store[i])) {
        hooks.store[i] = value;
        hooks.dirty = true;
      }
    };
    return [hooks.store[i] as T, set];
  };
  const useFakeRef = <T,>(initial: T): { current: T } => {
    const i = hooks.index++;
    if (!(i in hooks.store)) hooks.store[i] = { current: initial };
    return hooks.store[i] as { current: T };
  };
  const useFakeEffect = (fn: () => void, deps: unknown[] | undefined) => {
    const i = hooks.index++;
    const prev = hooks.store[i] as { deps: unknown[] } | undefined;
    const changed = !prev || !deps || prev.deps.length !== deps.length
      || deps.some((dep, j) => !Object.is(dep, prev.deps[j]));
    if (changed) {
      hooks.store[i] = { deps: deps ?? [] };
      hooks.effects.push(fn);
    }
  };
  const textOf = (node: unknown): string => {
    if (node === null || node === undefined || typeof node === "boolean") return "";
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map(textOf).join(" ");
    if (typeof node === "object") {
      const props = (node as { props?: Record<string, unknown> }).props;
      return props ? textOf(props.children) : "";
    }
    return "";
  };

  return {
    actionStates, submissions, hooks, useFakeState, useFakeRef, useFakeEffect, textOf,
    previewAction: undefined as unknown,
    previewFormAction: undefined as undefined | ((fd: FormData) => void),
    executeFormAction: undefined as undefined | ((fd: FormData) => void)
  };
});

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, useState: env.useFakeState, useRef: env.useFakeRef, useEffect: env.useFakeEffect };
});
vi.mock("@/lib/use-toast-action", () => ({
  useToastAction: (action: (previousState: unknown, formData: FormData) => Promise<unknown>) => {
    const stateKey = action.name === "previewCloseAction" ? env.previewAction : action;
    return {
      state: env.actionStates.get(stateKey) ?? {},
      submit: (formData: FormData) => {
        env.submissions.set(stateKey, formData);
        void Promise.resolve(action({}, formData)).then((result) => env.actionStates.set(stateKey, result));
      },
      pending: false
    };
  }
}));
vi.mock("../src/app/(dashboard)/accounting/actions", () => ({
  closeAccountingPeriodAction: vi.fn(),
  closeAccountingYearAction: vi.fn(),
  createAccountingPeriodAction: vi.fn(),
  createCostCenterAction: vi.fn(),
  generateFiscalYearPeriodsAction: vi.fn(),
  previewAccountingYearCloseAction: vi.fn(),
  reopenAccountingPeriodAction: vi.fn(),
  toggleCostCenterAction: vi.fn()
}));
vi.mock("@autiva/ui/components", async () => {
  const React = await import("react");
  const element = (tag: string) => ({ children, ...props }: Record<string, unknown>) =>
    React.createElement(tag, props, children as React.ReactNode);
  return {
    Badge: element("span"),
    Button: element("button"),
    Card: element("section"),
    CardContent: element("div"),
    CardHeader: element("header"),
    CardTitle: element("h2"),
    Input: element("input"),
    Label: element("label"),
    Select: element("div"),
    SelectContent: element("div"),
    SelectItem: element("div"),
    SelectTrigger: element("div"),
    SelectValue: element("span")
  };
});
vi.mock("@/lib/format", () => ({ fmtDate: (value: string) => value, fmtMoney: (value: number) => String(value) }));

import {
  closeAccountingYearAction,
  previewAccountingYearCloseAction,
  type YearClosePreview
} from "../src/app/(dashboard)/accounting/actions";
import { PeriodsClient } from "../src/app/(dashboard)/accounting/periods/periods-client";
env.previewAction = previewAccountingYearCloseAction;

type Props = Parameters<typeof PeriodsClient>[0];

const accountA = "e6111111-1111-4111-8111-000000000101";
const accountB = "e6111111-1111-4111-8111-000000000102";
const year = new Date().getFullYear();

function makePreview(overrides: Partial<YearClosePreview> = {}): YearClosePreview {
  return {
    fiscal_year: year,
    starts_on: `${year}-01-01`,
    ends_on: `${year}-12-31`,
    start_month: 1,
    total_income: 100,
    total_expense: 40,
    net_income: 60,
    draft_count: 0,
    pending_outbox_count: 0,
    open_periods_count: 0,
    has_open_closing_period: true,
    existing_close_entry_id: null,
    can_close: true,
    blocking_reasons: [],
    result_account_id: accountA,
    lines: [],
    ...overrides
  };
}
const previewResponse = (preview: YearClosePreview) => ({ success: "preview", preview });
const previewResponseForRequest = (preview: YearClosePreview, request: FormData | undefined) => ({
  ...previewResponse(preview),
  uiRequestId: Number(request?.get("ui_request_id"))
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const flushActions = async () => { await Promise.resolve(); await Promise.resolve(); };

function collectActions(node: unknown) {
  if (node === null || node === undefined || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) collectActions(child);
    return;
  }
  const el = node as { type?: unknown; props?: Record<string, unknown> };
  if (!el.props) return;
  if (el.type === "form" && typeof el.props.action === "function") {
    const label = env.textOf(el);
    const action = el.props.action as (fd: FormData) => void;
    if (label.includes("Vista previa")) env.previewFormAction = action;
    if (label.includes("Ejecutar cierre anual")) env.executeFormAction = action;
  }
  collectActions(el.props.children);
}

function render(overrides: Partial<Props> = {}, options: { flushEffects?: boolean } = {}) {
  const props: Props = {
    periods: [],
    configuredResultAccount: { id: accountA, code: "3000", name: "Resultado acumulado" },
    resultAccountOptions: [
      { id: accountA, code: "3000", name: "Resultado acumulado" },
      { id: accountB, code: "3001", name: "Resultados de ejercicios anteriores" }
    ],
    costCenters: [],
    fiscalYearStartMonth: 1,
    baseCurrency: "DOP",
    canEdit: true,
    ...overrides
  };
  env.executeFormAction = undefined;
  let element: ReturnType<typeof PeriodsClient>;
  for (let attempt = 0; attempt < 5; attempt++) {
    env.hooks.index = 0;
    env.hooks.effects = [];
    env.hooks.dirty = false;
    element = PeriodsClient(props);
    collectActions(element);
    if (options.flushEffects !== false) {
      const effects = env.hooks.effects.splice(0);
      for (const effect of effects) effect();
    }
    if (!env.hooks.dirty) break;
  }
  return renderToStaticMarkup(element!);
}

function submitPreview() {
  if (!env.previewFormAction) throw new Error("formulario de vista previa no presente");
  const data = new FormData();
  data.set("fiscal_year", String(year));
  env.previewFormAction(data);
}
function submitClose(expectedAccountId: string) {
  if (!env.executeFormAction) throw new Error("formulario de cierre no presente");
  const data = new FormData();
  data.set("fiscal_year", String(year));
  data.set("expected_result_account_id", expectedAccountId);
  env.executeFormAction(data);
}

describe("PeriodsClient: preview del cierre anual", () => {
  beforeEach(() => {
    env.actionStates.clear();
    env.submissions.clear();
    env.hooks.store = [];
    env.hooks.index = 0;
    env.hooks.effects = [];
    env.hooks.dirty = false;
    env.previewFormAction = undefined;
    env.executeFormAction = undefined;
    vi.mocked(previewAccountingYearCloseAction).mockReset();
    vi.mocked(closeAccountingYearAction).mockReset();
  });

  it("renderiza preview bloqueado sin líneas y muestra el motivo sin habilitar ejecución", () => {
    env.actionStates.set(previewAccountingYearCloseAction, previewResponse(makePreview({
      can_close: false,
      blocking_reasons: ["No existe período de ajuste abierto"]
    })));
    const html = render();

    expect(html).toContain("No existe período de ajuste abierto");
    expect(html).not.toContain("Ejecutar cierre anual");
  });

  it("incluye la cuenta del preview como precondición para ejecutar", () => {
    env.actionStates.set(previewAccountingYearCloseAction, previewResponse(makePreview()));
    const html = render();

    expect(html).toContain(`name="expected_result_account_id" value="${accountA}"`);
  });

  it("no permite ejecutar un preview de otro año y pide generarlo de nuevo", () => {
    env.actionStates.set(previewAccountingYearCloseAction, previewResponse(makePreview({ fiscal_year: year - 1 })));
    const html = render();

    expect(html).not.toContain("Ejecutar cierre anual");
    expect(html).toContain("Genera una nueva vista previa");
  });

  it("no permite reutilizar la vista previa tras un error del cierre", () => {
    env.actionStates.set(closeAccountingYearAction, { error: "No se pudo cerrar" });
    env.actionStates.set(previewAccountingYearCloseAction, previewResponse(makePreview()));
    const html = render();

    expect(html).toContain("No se pudo cerrar");
    expect(html).not.toContain("Ejecutar cierre anual");
  });
});

describe("PeriodsClient: interacción de solicitudes de cierre anual", () => {
  beforeEach(() => {
    env.actionStates.clear();
    env.submissions.clear();
    env.hooks.store = [];
    env.hooks.index = 0;
    env.hooks.effects = [];
    env.hooks.dirty = false;
    env.previewFormAction = undefined;
    env.executeFormAction = undefined;
    vi.mocked(previewAccountingYearCloseAction).mockReset();
    vi.mocked(closeAccountingYearAction).mockReset();
  });

  it("la vista previa A habilita el cierre con la cuenta A", () => {
    render();
    submitPreview();
    env.actionStates.set(previewAccountingYearCloseAction, previewResponseForRequest(
      makePreview(),
      env.submissions.get(previewAccountingYearCloseAction)
    ));

    const html = render();
    expect(html).toContain("Listo para cerrar");
    expect(html).toContain("Ejecutar cierre anual");
    expect(html).toContain(`name="expected_result_account_id" value="${accountA}"`);
    expect(env.submissions.get(previewAccountingYearCloseAction)).toBeInstanceOf(FormData);
  });

  it("el cierre A falla: muestra el error y deshabilita la ejecución", () => {
    render();
    submitPreview();
    env.actionStates.set(previewAccountingYearCloseAction, previewResponseForRequest(
      makePreview(),
      env.submissions.get(previewAccountingYearCloseAction)
    ));
    render();

    submitClose(accountA);
    env.actionStates.set(closeAccountingYearAction, { error: "No se pudo cerrar" });
    const html = render();

    expect(html).toContain("No se pudo cerrar");
    expect(html).not.toContain("Ejecutar cierre anual");
  });

  it("ignora la respuesta tardía A y acepta la respuesta vigente B después del error", async () => {
    const responseA = deferred<Awaited<ReturnType<typeof previewAccountingYearCloseAction>>>();
    const responseB = deferred<Awaited<ReturnType<typeof previewAccountingYearCloseAction>>>();
    vi.mocked(previewAccountingYearCloseAction)
      .mockReturnValueOnce(responseA.promise)
      .mockReturnValueOnce(responseB.promise);
    vi.mocked(closeAccountingYearAction).mockResolvedValue({ error: "No se pudo cerrar" });
    env.actionStates.set(previewAccountingYearCloseAction, previewResponse(makePreview()));

    render();
    submitPreview();
    const requestA = env.submissions.get(previewAccountingYearCloseAction);
    submitClose(accountA);
    await flushActions();
    render();
    submitPreview();
    const requestB = env.submissions.get(previewAccountingYearCloseAction);

    responseA.resolve(previewResponse(makePreview({ net_income: 61 })));
    await flushActions();
    const lateHtml = render();

    expect(lateHtml).toContain("No se pudo cerrar");
    expect(lateHtml).not.toContain("Ejecutar cierre anual");
    expect(requestB?.get("ui_request_id")).not.toBe(requestA?.get("ui_request_id"));

    responseB.resolve(previewResponse(makePreview({ result_account_id: accountB })));
    await flushActions();
    const currentHtml = render();
    expect(currentHtml).not.toContain("No se pudo cerrar");
    expect(currentHtml).toContain(`name="expected_result_account_id" value="${accountB}"`);
  });

  it("no muestra A si B respondió primero, incluso antes de ejecutar effects", async () => {
    const responseA = deferred<Awaited<ReturnType<typeof previewAccountingYearCloseAction>>>();
    const responseB = deferred<Awaited<ReturnType<typeof previewAccountingYearCloseAction>>>();
    vi.mocked(previewAccountingYearCloseAction)
      .mockReturnValueOnce(responseA.promise)
      .mockReturnValueOnce(responseB.promise);
    vi.mocked(closeAccountingYearAction).mockResolvedValue({ error: "No se pudo cerrar" });
    env.actionStates.set(previewAccountingYearCloseAction, previewResponse(makePreview()));

    render();
    submitPreview();
    const requestA = env.submissions.get(previewAccountingYearCloseAction);
    submitClose(accountA);
    await flushActions();
    render();
    submitPreview();
    const requestB = env.submissions.get(previewAccountingYearCloseAction);

    responseB.resolve(previewResponse(makePreview({ result_account_id: accountB })));
    await flushActions();
    render();
    responseA.resolve(previewResponse(makePreview({ result_account_id: accountA })));
    await flushActions();
    const lateHtml = render({}, { flushEffects: false });

    expect(requestB?.get("ui_request_id")).not.toBe(requestA?.get("ui_request_id"));
    expect(lateHtml).toContain("No se pudo cerrar");
    expect(lateHtml).not.toContain("Ejecutar cierre anual");
    expect(lateHtml).not.toContain(`name="expected_result_account_id" value="${accountA}"`);
  });

  it("una vista previa nueva B habilita la cuenta B aunque SSR siga en A y oculta el error recuperado", () => {
    render();
    submitPreview();
    env.actionStates.set(previewAccountingYearCloseAction, previewResponseForRequest(
      makePreview(),
      env.submissions.get(previewAccountingYearCloseAction)
    ));
    render();
    submitClose(accountA);
    env.actionStates.set(closeAccountingYearAction, { error: "No se pudo cerrar" });
    render();

    submitPreview();
    env.actionStates.set(previewAccountingYearCloseAction, previewResponseForRequest(
      makePreview({ result_account_id: accountB }),
      env.submissions.get(previewAccountingYearCloseAction)
    ));

    const html = render();
    expect(html).toContain("Ejecutar cierre anual");
    expect(html).toContain(`name="expected_result_account_id" value="${accountB}"`);
    expect(html).not.toContain(`name="expected_result_account_id" value="${accountA}"`);
    expect(html).toContain("Cuenta de la vista previa: 3001 · Resultados de ejercicios anteriores");
    expect(html).not.toContain(`Cuenta de la vista previa: ${accountB}`);
    expect(html).not.toContain("No se pudo cerrar");
  });

  it("tras el éxito invalida A y acepta solo la nueva vista previa B del mismo año", async () => {
    const latePreviewA = deferred<Awaited<ReturnType<typeof previewAccountingYearCloseAction>>>();
    const previewB = deferred<Awaited<ReturnType<typeof previewAccountingYearCloseAction>>>();
    vi.mocked(previewAccountingYearCloseAction)
      .mockResolvedValueOnce(previewResponse(makePreview()))
      .mockReturnValueOnce(latePreviewA.promise)
      .mockReturnValueOnce(previewB.promise);
    vi.mocked(closeAccountingYearAction).mockResolvedValue({ success: "Cierre realizado" });

    render();
    submitPreview();
    await flushActions();
    render();

    // A is a valid arrived preview, while another A request is already in flight.
    submitPreview();
    const requestA = env.submissions.get(previewAccountingYearCloseAction);
    submitClose(accountA);
    await flushActions();
    expect(render()).not.toContain("Ejecutar cierre anual");

    submitPreview();
    const submittedB = env.submissions.get(previewAccountingYearCloseAction);

    latePreviewA.resolve(previewResponse(makePreview()));
    await flushActions();
    const lateHtml = render();
    expect(lateHtml).not.toContain("Ejecutar cierre anual");
    expect(lateHtml).not.toContain(`name="expected_result_account_id" value="${accountA}"`);

    previewB.resolve(previewResponse(makePreview({ result_account_id: accountB })));
    await flushActions();
    const html = render();

    expect(submittedB?.get("ui_request_id")).not.toBe(requestA?.get("ui_request_id"));
    expect(html).toContain(`Ejercicio ${year}`);
    expect(html).toContain("Ejecutar cierre anual");
    expect(html).toContain(`name="expected_result_account_id" value="${accountB}"`);
    expect(html).not.toContain(`name="expected_result_account_id" value="${accountA}"`);
    expect(env.actionStates.get(closeAccountingYearAction)).toEqual({ success: "Cierre realizado" });
  });
});
