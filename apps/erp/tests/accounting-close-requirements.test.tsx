import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AccountingCloseRequirementsPanel
} from "../src/app/(dashboard)/accounting/periods/close-requirements-panel";
import type {
  AccountingCloseRequirement,
  CloseRequirementStatus
} from "../src/lib/accounting-close-requirements";

const statusLabels: Record<CloseRequirementStatus, string> = {
  satisfied: "Cumplido",
  blocking: "Bloqueante",
  informational: "Informativo"
};

const requirements = [
  {
    id: "profile_active",
    label: "Perfil contable",
    status: "satisfied",
    message: "El perfil contable está activo."
  },
  {
    id: "auxiliary:bank",
    label: "Auxiliar de banco",
    status: "blocking",
    message: "La conciliación bancaria no coincide con el mayor.",
    detail: { type: "account", id: "bank-account-id", label: "Banco principal" }
  },
  {
    id: "pending:event",
    label: "Evento pendiente",
    status: "informational",
    message: "El evento está en proceso.",
    detail: { type: "event", id: "event-123" }
  }
] satisfies AccountingCloseRequirement[];

describe("AccountingCloseRequirementsPanel", () => {
  it("presents every status, message, and available detail without requiring detail", () => {
    const html = renderToStaticMarkup(createElement(AccountingCloseRequirementsPanel, { requirements }));

    for (const status of Object.keys(statusLabels) as CloseRequirementStatus[]) {
      expect(html).toContain(statusLabels[status]);
    }
    expect(html).toContain("El perfil contable está activo.");
    expect(html).toContain("La conciliación bancaria no coincide con el mayor.");
    expect(html).toContain("Banco principal");
    expect(html).toContain("Cuenta");
    expect(html).toContain("El evento está en proceso.");
    expect(html).toContain("event-123");
    expect(html).toContain("Evento");
  });
});
