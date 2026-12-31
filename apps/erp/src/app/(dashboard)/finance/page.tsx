import { randomUUID } from "node:crypto";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { CXC_STRICT_MAX_ROWS, FINANCE_LIST_CAP, readCappedRows, readPaginatedRows, splitIntoChunks } from "@/lib/read-paginated-rows";
import { installmentSettlement } from "@/lib/receivable-installments";
import { summarizeMovementOrigin, type MovementOriginRow } from "@/lib/movement-origin";
import { FinanceClient } from "./finance-client";
import type { PayablePaymentRow } from "./finance-forms";
import type { AdvancePayableOption, SupplierAdvanceRow } from "./supplier-advances-section";
import type { SupplierCreditNoteRow } from "./supplier-credit-notes-section";
import { advanceAvailable, advanceStatus, fetchAllPages } from "@/lib/supplier-advance";
import { creditNoteStatus } from "@/lib/supplier-credit-note";
import { documentsForPayable } from "@/lib/supplier-payment";
import { financeTabFromParam, summarizeOpenPayablesBySupplier } from "@/lib/supplier-open-payables";
import type { PayableBatchOption } from "./finance-forms";

export default async function FinancePage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const params = (await searchParams) ?? {};
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const origin = params.origin === "bank" || params.origin === "cash" ? params.origin : "all";
  const bankAccountId = origin === "bank" && typeof params.bank_account_id === "string" &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(params.bank_account_id)
    ? params.bank_account_id : "";

  const [{ data: accounts }, { data: txns, truncated: txnsTruncated }, { data: boxes }, { data: receivables, truncated: receivablesTruncated }, { data: payables, truncated: payablesTruncated }, { data: costCenters }, { data: suppliers }, { data: taxDocuments }, { data: commissions }, { data: branches }, { data: accountingAccounts }, { data: payablePayments }, { data: paymentEvents }, { data: concepts }, { data: payableSettlementTotals, error: payableSettlementTotalsError }, { data: openSupplierPayables }, { data: paymentBatches }, { count: pendingPaymentRequestsCount }, { count: activeConceptApprovers }] = await Promise.all([
    supabase.from("bank_accounts").select("*").order("name"),
    readCappedRows((from, to) => {
      let query = supabase.from("transactions").select("*, bank_accounts(name), cash_boxes(name)").eq("dealer_id", dealerId);
      if (origin === "bank") {
        query = bankAccountId ? query.eq("bank_account_id", bankAccountId) : query.not("bank_account_id", "is", null);
        query = query.or("type.neq.income,sale_order_id.is.null");
        query = query.or("origin_type.neq.automatic,category.is.null,category.not.ilike.Ventas");
      }
      if (origin === "cash") query = query.not("cash_box_id", "is", null);
      return query.order("created_at", { ascending: false }).order("id").range(from, to);
    }, FINANCE_LIST_CAP),
    supabase.from("cash_boxes").select("*, branches(name)").order("name"),
    readCappedRows((from, to) => supabase.from("receivables").select("*, sale_orders(order_no, sale_currency), customers(full_name)").eq("dealer_id", dealerId).order("created_at", { ascending: false }).order("id").range(from, to), FINANCE_LIST_CAP),
    readCappedRows((from, to) => supabase.from("payables").select("*, suppliers(name)").order("created_at", { ascending: false }).order("id").range(from, to), FINANCE_LIST_CAP),
    supabase.from("cost_centers").select("id, name").order("name"),
    supabase.from("suppliers").select("id, name").eq("is_active", true).order("name"),
    supabase.from("supplier_tax_documents").select("id, supplier_id, ncf, currency, exchange_rate").eq("record_status", "active").neq("document_kind", "credit_note").order("issue_date", { ascending: false }).limit(500),
    supabase.from("commissions").select("id, rate, amount, currency, status, created_at, sale_order_id, payment_method, payment_date, cash_box_id, bank_account_id, payment_reference, payment_note, void_reason, sale_orders(order_no), profiles!commissions_salesperson_id_fkey(full_name)").order("created_at", { ascending: false }).limit(500),
    supabase.from("branches").select("id, name, is_main").order("is_main", { ascending: false }),
    supabase.from("accounting_accounts").select("id, code, name").eq("dealer_id", dealerId).eq("is_active", true).eq("is_postable", true).order("code"),
    supabase.from("payments").select("id, payable_id, date, amount, currency, method, reference, bank_account_id, cash_box_id, payment_batch_id").not("payable_id", "is", null).eq("record_status", "active").order("created_at", { ascending: false }).limit(1000),
    supabase.from("supplier_tax_document_payments").select("payment_id, itbis_retained, isr_retained").eq("record_status", "active").not("payment_id", "is", null).limit(1000),
    supabase.from("transaction_concepts").select("id, name, scope, direction, account_id").eq("dealer_id", dealerId).eq("is_active", true).order("name"),
    supabase.rpc("get_payable_settlement_totals"),
    supabase.from("payables").select("id, description, amount, currency, due_date, supplier_id, supplier_tax_document_id, suppliers(name)").eq("status", "open").not("supplier_id", "is", null).order("due_date", { ascending: true, nullsFirst: false }).limit(500),
    supabase.from("supplier_payment_batches").select("id, total_amount").eq("record_status", "active").order("created_at", { ascending: false }).limit(1000),
    supabase.from("payment_requests").select("id", { count: "exact", head: true }).eq("dealer_id", dealerId).in("status", ["requested", "validated"]),
    supabase.from("transaction_concept_approvers").select("id", { count: "exact", head: true }).eq("dealer_id", dealerId).eq("is_active", true)
  ]);

  // Todas las cuotas de las cuentas visibles, en modo estricto: un fallo o truncamiento no debe mostrar saldos parciales.
  const receivableIds = (receivables ?? []).map((row) => row.id);
  const amortizations = (
    await Promise.all(
      splitIntoChunks(receivableIds, 200).map((chunk) =>
        readPaginatedRows(
          (from, to) =>
            supabase
              .from("amortizations")
              .select("id, receivable_id, amount, paid_amount, status")
              .eq("dealer_id", dealerId)
              .in("receivable_id", chunk)
              .order("due_date")
              .order("created_at")
              .order("id")
              .range(from, to),
          1000,
          CXC_STRICT_MAX_ROWS,
          { failOnIncomplete: true }
        )
      )
    )
  ).flat();

  if (payableSettlementTotalsError) throw new Error("No se pudieron leer los totales aplicados a las cuentas por pagar.");
  const [{ data: advanceRows, error: advanceRowsError }, advanceApplications] = await Promise.all([
    supabase.from("supplier_advances")
      .select("id, supplier_id, advance_date, amount, currency, method, reference, note, record_status, void_reason, suppliers!supplier_advances_supplier_fkey(name), bank_accounts(name), cash_boxes(name)")
      .order("advance_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id")
      .limit(200),
    fetchAllPages((from, to) => supabase.from("payments")
      .select("advance_id, amount")
      .eq("dealer_id", session.profile.dealer_id!)
      .not("advance_id", "is", null)
      .eq("record_status", "active")
      .order("created_at")
      .order("id")
      .range(from, to), "No se pudieron leer las aplicaciones de anticipos.")
  ]);
  if (advanceRowsError) throw new Error("No se pudieron leer los anticipos a proveedores.");
  const appliedByAdvance = new Map<string, number>();
  for (const application of advanceApplications ?? []) {
    if (!application.advance_id) continue;
    appliedByAdvance.set(application.advance_id, Math.round(((appliedByAdvance.get(application.advance_id) ?? 0) + Number(application.amount)) * 100) / 100);
  }
  const advances: SupplierAdvanceRow[] = (advanceRows ?? []).map((advance) => {
    const amount = Number(advance.amount);
    const applied = appliedByAdvance.get(advance.id) ?? 0;
    return {
      id: advance.id,
      supplier_id: advance.supplier_id,
      supplier: advance.suppliers?.name ?? null,
      date: advance.advance_date,
      amount,
      applied,
      available: advance.record_status === "voided" ? 0 : advanceAvailable(amount, applied),
      currency: advance.currency,
      method: advance.method,
      reference: advance.reference,
      source: advance.bank_accounts?.name ?? advance.cash_boxes?.name ?? null,
      note: advance.note,
      void_reason: advance.void_reason,
      status: advanceStatus({ amount, applied, recordStatus: advance.record_status }),
      application_id: randomUUID()
    };
  });
  const canSeeCreditNoteDetails = ["owner", "admin", "manager", "finance"].includes(session.profile.role);
  const creditNoteRows = canSeeCreditNoteDetails ? await readPaginatedRows(
    async (from, to) => {
      const response = await supabase.from("supplier_tax_documents")
        .select("id, supplier_id, supplier_name, ncf, modified_ncf, issue_date, currency, record_status, amount_goods, amount_services, itbis_facturado, isc, other_taxes, legal_tip")
        .eq("dealer_id", dealerId)
        .eq("document_kind", "credit_note")
        .eq("record_status", "active")
        .not("supplier_id", "is", null)
        .order("issue_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to);
      if (!response.error && response.data === null) throw new Error("No se pudieron leer las notas de crédito.");
      return response;
    },
    1000,
    10_000
  ) : [];
  if (creditNoteRows.length > 10_000) throw new Error("La consulta supera el máximo de 10000 filas.");
  const balanceRequests = splitIntoChunks(creditNoteRows, 500).map((chunk) => async () => {
    const { data, error } = await supabase.rpc("get_supplier_credit_note_balances", {
      p_dealer_id: dealerId,
      p_supplier_id: null,
      p_note_ids: chunk.map((note) => note.id),
      p_details_only: true
    });
    if (error || data === null) throw new Error("No se pudieron leer los saldos de las notas de crédito.");
    if (chunk.some((note) => !data.some((balance) => balance.note_id === note.id
      && balance.amount !== null && balance.applied_amount !== null && balance.available_amount !== null))) {
      throw new Error("No se pudieron verificar todos los saldos de las notas de crédito. Actualiza la página e inténtalo de nuevo; una nota pudo anularse mientras se cargaba.");
    }
    return data;
  });
  const creditNoteBalances: Awaited<ReturnType<(typeof balanceRequests)[number]>>[] = [];
  for (const batch of splitIntoChunks(balanceRequests, 4)) {
    const results = await Promise.all(batch.map((request) => request()));
    creditNoteBalances.push(...results);
  }
  const creditNoteBalanceById = new Map(creditNoteBalances.flat().map((balance) => [balance.note_id, balance]));
  const creditNotes: SupplierCreditNoteRow[] = creditNoteRows.flatMap((note) => {
    const balance = creditNoteBalanceById.get(note.id);
    if (!balance || !note.supplier_id || balance.amount === null || balance.applied_amount === null
      || balance.available_amount === null || balance.available_amount <= 0) return [];
    const amount = Number(balance.amount);
    const applied = Number(balance.applied_amount);
    return [{
      id: note.id,
      supplier_id: note.supplier_id,
      supplier: note.supplier_name,
      ncf: note.ncf,
      modified_ncf: note.modified_ncf,
      date: note.issue_date,
      amount,
      applied,
      available: Number(balance.available_amount),
      currency: note.currency,
      status: creditNoteStatus({ amount, applied, recordStatus: note.record_status }),
      application_id: randomUUID()
    }];
  });
  // Las cuentas por pagar elegibles para un anticipo o una nota de crédito son las abiertas de proveedores que tengan uno de los dos.
  const supplierIdsWithAdvances = [...new Set([
    ...(advanceRows ?? []).filter((advance) => advance.record_status === "active").map((advance) => advance.supplier_id),
    ...creditNotes.filter((note) => note.available > 0).map((note) => note.supplier_id)
  ])];
  const advancePayableRows = [];
  // shortcut: no configured proxy URL cap; 40 UUIDs stay conservative, revisit if the deployed proxy limit is documented.
  for (const supplierIdChunk of splitIntoChunks(supplierIdsWithAdvances, 40)) {
    advancePayableRows.push(...await fetchAllPages((from, to) => supabase.from("payables")
      .select("id, description, supplier_id, currency, status, amount")
      .eq("dealer_id", dealerId)
      .eq("status", "open")
      .in("supplier_id", supplierIdChunk)
      .order("created_at")
      .order("id")
      .range(from, to), "No se pudieron leer las cuentas por pagar elegibles para anticipos."));
  }
  const movementIds = (txns ?? []).flatMap((transaction) => ["legacy", "manual", "audit_adjustment"].includes(transaction.origin_type) ? [transaction.id] : []);
  const transferIds = [...new Set((txns ?? []).flatMap((transaction) => transaction.transfer_group_id ? [transaction.transfer_group_id] : []))];
  const sourceIds = [...movementIds, ...transferIds];
  const { data: postedEntries } = sourceIds.length
    ? await supabase.from("journal_entries").select("source_type, source_id").eq("dealer_id", session.profile.dealer_id!).eq("status", "posted").in("source_type", ["manual_transaction", "transaction_transfer"]).in("source_id", sourceIds)
    : { data: [] };
  const postedSourceKeys = new Set((postedEntries ?? []).map((entry) => `${entry.source_type}:${entry.source_id}`));
  const conceptAccountById = new Map((concepts ?? []).map((concept) => [concept.id, concept.account_id]));
  // Documento que creó cada movimiento automático (pago, anticipo, vale…). Si la consulta falla, la lista
  // sigue mostrando «Automático»: el origen es información, no condición para ver los movimientos.
  const automaticIds = (txns ?? []).flatMap((transaction) => transaction.origin_type === "automatic" ? [transaction.id] : []);
  const originRows = (await Promise.all(splitIntoChunks(automaticIds, 150).map(async (idChunk) => {
    const { data } = await supabase
      .from("transaction_origins")
      .select("transaction_id, origin_kind, origin_id, payable_id, receivable_id, sale_order_id, vehicle_id")
      .eq("dealer_id", dealerId)
      .in("transaction_id", idChunk);
    return data ?? [];
  }))).flat();
  const originsByTransaction = new Map<string, MovementOriginRow[]>();
  for (const row of originRows) {
    originsByTransaction.set(row.transaction_id, [...(originsByTransaction.get(row.transaction_id) ?? []), row]);
  }
  const displayedTransactions = (txns ?? []).filter((transaction) =>
    origin !== "bank" || transaction.type !== "income" ||
    !originsByTransaction.get(transaction.id)?.some((row) =>
      row.origin_kind === "receivable_payment" || (row.origin_kind === "payment" && row.sale_order_id !== null)));

  const costCenterOptions = costCenters ?? [];
  const supplierOptions = (suppliers ?? []).map((s) => ({ id: s.id, name: s.name }));
  const bankNameById = new Map((accounts ?? []).map((a) => [a.id, a.name]));
  const boxNameById = new Map((boxes ?? []).map((b) => [b.id, b.name]));
  const batchTotalById = new Map((paymentBatches ?? []).map((batch) => [batch.id, Number(batch.total_amount)]));
  const supplierPaymentEvents = new Map((paymentEvents ?? []).map((e) => [e.payment_id, e]));
  const paymentsByPayable = new Map<string, PayablePaymentRow[]>();
  for (const payment of payablePayments ?? []) {
    if (!payment.payable_id) continue;
    const event = supplierPaymentEvents.get(payment.id);
    const row: PayablePaymentRow = {
      id: payment.id,
      date: payment.date,
      amount: Number(payment.amount),
      currency: payment.currency,
      method: payment.method,
      reference: payment.reference,
      source: payment.bank_account_id ? bankNameById.get(payment.bank_account_id) ?? null : payment.cash_box_id ? boxNameById.get(payment.cash_box_id) ?? null : null,
      itbis_retained: Number(event?.itbis_retained ?? 0),
      isr_retained: Number(event?.isr_retained ?? 0),
      batch_id: payment.payment_batch_id,
      batch_total: payment.payment_batch_id ? batchTotalById.get(payment.payment_batch_id) ?? null : null
    };
    paymentsByPayable.set(payment.payable_id, [...(paymentsByPayable.get(payment.payable_id) ?? []), row]);
  }
  const paidByPayable = new Map((payableSettlementTotals ?? []).map((settlement) => [settlement.payable_id, Number(settlement.settled_amount)]));
  const advancePayables: AdvancePayableOption[] = advancePayableRows.map((payable) => ({
    id: payable.id,
    description: payable.description,
    supplier_id: payable.supplier_id,
    currency: payable.currency,
    status: payable.status,
    remaining: Math.max(Number(payable.amount) - (paidByPayable.get(payable.id) ?? 0), 0)
  }));
  // Una factura 606 con cuenta por pagar propia solo se paga desde ella: no se ofrece en las demás cuentas (la base lo exige).
  const documentIdsWithOwnPayable = new Set<string>();
  for (const payable of [...(payables ?? []), ...(openSupplierPayables ?? [])]) {
    if (payable.supplier_tax_document_id) documentIdsWithOwnPayable.add(payable.supplier_tax_document_id);
  }
  const today = new Date().toISOString().slice(0, 10);
  const batchPayables: PayableBatchOption[] = (openSupplierPayables ?? []).flatMap((p) => {
    const remaining = Math.round((Number(p.amount) - (paidByPayable.get(p.id) ?? 0)) * 100) / 100;
    if (!p.supplier_id || remaining <= 0) return [];
    return [{
      id: p.id,
      description: p.description,
      supplier_id: p.supplier_id,
      supplier: p.suppliers?.name ?? "Proveedor",
      currency: p.currency,
      remaining,
      due_date: p.due_date,
      linked_document_id: p.supplier_tax_document_id,
      taxDocuments: documentsForPayable(taxDocuments ?? [], p, documentIdsWithOwnPayable).map((document) => ({ id: document.id, ncf: document.ncf, currency: document.currency, exchange_rate: Number(document.exchange_rate) }))
    }];
  });
  const openBoxes = (boxes ?? []).filter((b) => b.is_active && b.open_at && !b.closed_at);
  const transferOptions = [
    ...(accounts ?? []).map((a) => ({ value: `bank:${a.id}`, label: `Banco · ${a.name} (${a.currency})`, currency: a.currency })),
    ...openBoxes.map((b) => ({ value: `cash:${b.id}`, label: `Caja · ${b.name} (${b.currency})`, currency: b.currency }))
  ];
  const cashBoxOptions = openBoxes.map((b) => ({ id: b.id, name: b.name, currency: b.currency }));
  const bankAccountOptions = (accounts ?? []).filter((a) => a.is_active).map((a) => ({ id: a.id, name: a.name, currency: a.currency }));

  const paidByReceivable = new Map<string, number>();
  // La primera cuota cobrable es a la que se aplica un cobro: el monto propuesto sale de su saldo, no del de toda la CxC.
  const nextInstallmentByReceivable = new Map<string, { id: string; remaining: number }>();
  for (const am of amortizations ?? []) {
    paidByReceivable.set(am.receivable_id, (paidByReceivable.get(am.receivable_id) ?? 0) + (am.paid_amount ?? 0));
    const installmentRemaining = Math.round((Number(am.amount) - Number(am.paid_amount ?? 0)) * 100) / 100;
    if (!nextInstallmentByReceivable.has(am.receivable_id) && installmentSettlement(am.status, installmentRemaining) === "collectible") {
      nextInstallmentByReceivable.set(am.receivable_id, { id: am.id, remaining: installmentRemaining });
    }
  }

  return (
    <div>
      <PageHeader title="Finanzas" description="Bancos, cajas, movimientos, cuentas por cobrar y por pagar" />
      <FinanceClient
        role={session.profile.role}
         accounts={(accounts ?? []).map((a) => ({ id: a.id, name: a.name, holder_name: a.holder_name, account_type: a.account_type, account_no: a.account_no, currency: a.currency, balance: Number(a.balance), is_active: a.is_active, accounting_account_id: a.accounting_account_id }))}
        accountingAccounts={accountingAccounts ?? []}
        concepts={(concepts ?? []).map((concept) => ({
          ...concept,
          scope: concept.scope as "banco" | "caja" | "gasto",
          direction: concept.direction as "entrada" | "salida"
        }))}
        txns={displayedTransactions.map((t) => ({
          origin: summarizeMovementOrigin({
            originType: t.origin_type,
            transferGroupId: t.transfer_group_id,
            saleOrderId: t.sale_order_id,
            category: t.category,
            origins: originsByTransaction.get(t.id) ?? []
          }),
          id: t.id,
          date: t.date,
          created_at: t.created_at,
          source: t.bank_accounts?.name ?? t.cash_boxes?.name ?? null,
          source_kind: t.bank_accounts ? "bank" : t.cash_boxes ? "cash" : null,
          counterparty: t.counterparty,
          note: t.note,
          concept_name: t.concept_name,
          amount: Number(t.amount),
          currency: t.currency,
          type: t.type,
          document_kind: t.document_kind,
          ncf: t.ncf,
          record_status: t.record_status,
          void_reason: t.void_reason,
          origin_type: t.origin_type,
          transfer_group_id: t.transfer_group_id,
          exchange_rate: t.exchange_rate === null || t.exchange_rate === undefined ? null : Number(t.exchange_rate),
          default_counterparty_account_id: (t.concept_id ? conceptAccountById.get(t.concept_id) : null) ?? t.counterparty_account_id ?? null,
          has_journal_entry: t.origin_type === "transfer_leg"
            ? Boolean(t.transfer_group_id && postedSourceKeys.has(`transaction_transfer:${t.transfer_group_id}`))
            : Boolean(postedSourceKeys.has(`manual_transaction:${t.id}`))
        }))}
        boxes={(boxes ?? []).map((b) => ({
          id: b.id,
          name: b.name,
          branch: b.branches?.name ?? null,
          balance: Number(b.balance),
          currency: b.currency,
          is_active: b.is_active,
          open_at: b.open_at,
          closed_at: b.closed_at,
          opening_balance: Number(b.opening_balance),
          accounting_account_id: b.accounting_account_id,
          adjustment_account_id: b.adjustment_account_id
        }))}
        receivables={(receivables ?? []).map((r) => {
          const paid = paidByReceivable.get(r.id) ?? 0;
          const currency = r.sale_orders?.sale_currency ?? "DOP";
          return {
            id: r.id,
            order_no: r.sale_orders?.order_no ?? null,
            customer: r.customers?.full_name ?? null,
            currency,
            total: r.total,
            paid,
            remaining: Math.round((Number(r.total) - paid) * 100) / 100,
            next_due_date: r.next_due_date,
            next_installment_id: nextInstallmentByReceivable.get(r.id)?.id ?? null,
            next_installment_remaining: nextInstallmentByReceivable.get(r.id)?.remaining ?? 0,
            status: r.status,
            payment_id: randomUUID()
          };
        })}
        commissions={(commissions ?? []).map((c) => ({
          id: c.id,
          order_no: c.sale_orders?.order_no ?? null,
          sale_order_id: c.sale_order_id,
          salesperson: c.profiles?.full_name ?? null,
          rate: Number(c.rate),
          amount: Number(c.amount),
          currency: c.currency,
          status: c.status,
          created_at: c.created_at,
          payment_method: c.payment_method,
          payment_date: c.payment_date,
          cash_box_id: c.cash_box_id,
          bank_account_id: c.bank_account_id,
          payment_reference: c.payment_reference,
          payment_note: c.payment_note,
          void_reason: c.void_reason
        }))}
        payables={(payables ?? []).map((p) => {
          const paid = paidByPayable.get(p.id) ?? 0;
          return {
            id: p.id,
            linked_document_id: p.supplier_tax_document_id,
            payments: paymentsByPayable.get(p.id) ?? [],
            description: p.description,
            supplier: p.suppliers?.name ?? null,
            supplier_id: p.supplier_id,
            amount: Number(p.amount),
            paid,
            remaining: Math.max(Number(p.amount) - paid, 0),
            currency: p.currency,
            due_date: p.due_date,
            status: p.status,
            payment_id: randomUUID(),
            supplier_tax_document_id: p.supplier_tax_document_id,
            taxDocuments: documentsForPayable(taxDocuments ?? [], p, documentIdsWithOwnPayable).map((document) => ({ id: document.id, ncf: document.ncf, currency: document.currency, exchange_rate: Number(document.exchange_rate) })),
            today
          };
        })}
        advances={advances}
        advancePayables={advancePayables}
        creditNotes={creditNotes}
        newAdvanceId={randomUUID()}
        batchPayables={batchPayables}
        batchId={randomUUID()}
        batchDealerId={session.profile.dealer_id!}
        batchActorId={session.user.id}
        costCenters={costCenterOptions}
        supplierOptions={supplierOptions}
        supplierPayables={summarizeOpenPayablesBySupplier(supplierOptions, openSupplierPayables ?? [], paidByPayable)}
        initialTab={financeTabFromParam(params.tab)}
        movementOrigin={origin}
        movementBankAccountId={bankAccountId}
        branches={(branches ?? []).map((b) => ({ id: b.id, name: b.name, is_main: b.is_main }))}
        cashBoxOptions={cashBoxOptions}
        bankAccountOptions={bankAccountOptions}
        transferOptions={transferOptions}
        truncated={{ transactions: txnsTruncated, receivables: receivablesTruncated, payables: payablesTruncated }}
        listCap={FINANCE_LIST_CAP}
        pendingPaymentRequestsCount={pendingPaymentRequestsCount ?? 0}
        hasConceptApprover={(activeConceptApprovers ?? 0) > 0}
        today={today}
      />
    </div>
  );
}
