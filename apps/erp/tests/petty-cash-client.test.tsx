import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PettyCashClient } from "@/app/(dashboard)/accounting/petty-cash/petty-cash-client";

function render(banks: Array<{ id: string; name: string; currency: string }>, replenishmentCurrency = "DOP") {
  return renderToStaticMarkup(
    <PettyCashClient
      canEdit
      currentUserId="user-1"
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
      currentUserId="user-1"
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
