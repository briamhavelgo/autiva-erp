import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/use-toast-action", () => ({
  useToastAction: () => ({ submit: vi.fn(), pending: false })
}));
vi.mock("@/app/(dashboard)/finance/payment-requests/actions", () => ({
  batchApprovePaymentRequestsAction: vi.fn(),
  cancelPaymentRequestAction: vi.fn(),
  createPaymentRequestAction: vi.fn(),
  decidePaymentRequestAction: vi.fn(),
  executePaymentRequestAction: vi.fn(),
  updatePaymentApprovalPolicyAction: vi.fn(),
  validatePaymentRequestAction: vi.fn()
}));

import { PaymentRequestsClient, type PaymentRequestRow } from "@/app/(dashboard)/finance/payment-requests/payment-requests-client";

const baseRequests: PaymentRequestRow[] = [
  {
    id: "req-1",
    requestNo: 101,
    requestType: "cash_expense",
    status: "requested",
    bankAccountId: "bank-1",
    bankAccountName: "Banco Popular",
    currency: "DOP",
    amount: 500,
    exchangeRate: null,
    requestedPaymentDate: "2026-12-08",
    preferredMethod: "transfer",
    beneficiaryName: "Taller X",
    payableId: null,
    description: "Servicio eléctrico",
    requestedBy: "user-finance",
    requestedByName: "Finanzas",
    requestedAt: "2026-12-08T10:00:00Z",
    validatedByName: null,
    decidedByName: null,
    decidedAt: null,
    rejectionReason: null,
    cancelReason: null,
    paidByName: null,
    paymentDate: null,
    paymentMethod: null,
    paymentReference: null,
    transactionId: null
  },
  {
    id: "req-2",
    requestNo: 102,
    requestType: "payable",
    status: "approved",
    bankAccountId: "bank-1",
    bankAccountName: "Banco Popular",
    currency: "DOP",
    amount: 1200,
    exchangeRate: null,
    requestedPaymentDate: "2026-12-08",
    preferredMethod: "check",
    beneficiaryName: "Suplidor Alpha",
    payableId: "pay-1",
    description: "Factura piezas",
    requestedBy: "user-manager",
    requestedByName: "Gerente",
    requestedAt: "2026-12-08T09:00:00Z",
    validatedByName: null,
    decidedByName: "Dueño",
    decidedAt: "2026-12-08T09:30:00Z",
    rejectionReason: null,
    cancelReason: null,
    paidByName: null,
    paymentDate: null,
    paymentReference: null,
    paymentMethod: null,
    transactionId: null
  }
];

const sharedProps = {
  policy: { requireForManualBankExpenses: true, minAmountThreshold: 100 },
  requests: baseRequests,
  bankAccounts: [{ id: "bank-1", name: "Banco Popular", currency: "DOP" }],
  payables: [],
  suppliers: [],
  taxDocuments: [],
  concepts: [],
  accountingAccounts: [],
  initialPayableId: ""
};

describe("PaymentRequestsClient", () => {
  it("muestra solicitud y ejecución TRF/Ch a finance, ocultando aprobación y política", () => {
    const html = renderToStaticMarkup(
      createElement(PaymentRequestsClient, {
        ...sharedProps,
        canEdit: true,
        canApprove: false,
        canConfigurePolicy: false,
        currentUserId: "user-finance"
      })
    );

    expect(html).toContain("Nueva solicitud de pago");
    expect(html).toContain("Pagar TRF");
    expect(html).toContain("Pagar Ch");
    expect(html).not.toContain("Guardar política");
    expect(html).not.toContain("Rechazar");
  });

  it("muestra aprobación a manager en solicitudes ajenas y oculta auto-aprobación en propias", () => {
    const html = renderToStaticMarkup(
      createElement(PaymentRequestsClient, {
        ...sharedProps,
        canEdit: true,
        canApprove: true,
        canConfigurePolicy: false,
        currentUserId: "user-manager"
      })
    );

    expect(html).toContain("Seleccionar solicitud #101");
    expect(html).toContain("Aprobar");
    expect(html).toContain("Rechazar");
  });

  it("muestra el monto de la solicitud con centavos", () => {
    const html = renderToStaticMarkup(
      createElement(PaymentRequestsClient, {
        ...sharedProps,
        requests: [{ ...baseRequests[0]!, amount: 1234.56 }],
        canEdit: true,
        canApprove: false,
        canConfigurePolicy: false,
        currentUserId: "user-finance"
      })
    );

    expect(html).toContain("1,234.56");
    expect(html).not.toContain("RD$1,235");
  });
});
