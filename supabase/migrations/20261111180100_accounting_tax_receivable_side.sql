-- El cobro con ITBIS retenido debita impuesto adelantado. Se declara el lado
-- contable del rol para customer_collection.tax_receivable.

create or replace function public.accounting_posting_side(p_event text, p_role text)
returns text
language sql
immutable
set search_path = ''
as $function$
  select case
    when p_event = 'sale_credit' and p_role = 'accounts_receivable' then 'debit'
    when p_event = 'sale_credit' and p_role in ('sales_revenue', 'tax_payable') then 'credit'
    when p_event = 'sale_cash' and p_role in ('cash', 'bank') then 'debit'
    when p_event = 'sale_cash' and p_role in ('sales_revenue', 'tax_payable') then 'credit'
    when p_event = 'cost_of_sale' and p_role = 'cost_of_sales' then 'debit'
    when p_event = 'cost_of_sale' and p_role = 'inventory' then 'credit'
    when p_event = 'purchase_credit' and p_role = 'inventory' then 'debit'
    when p_event = 'purchase_credit' and p_role = 'tax_receivable' then 'debit'
    when p_event = 'purchase_credit' and p_role = 'accounts_payable' then 'credit'
    when p_event = 'supplier_payment_withholding' and p_role = 'accounts_payable' then 'debit'
    when p_event = 'supplier_payment_withholding' and p_role in ('cash', 'bank', 'withholding_payable') then 'credit'
    when p_event = 'customer_collection' and p_role in ('cash', 'bank', 'tax_receivable') then 'debit'
    when p_event = 'customer_collection' and p_role = 'accounts_receivable' then 'credit'
    when p_event = 'consignment_sale' and p_role = 'accounts_receivable' then 'debit'
    when p_event = 'consignment_sale' and p_role in ('consignment_payable', 'commission_income') then 'credit'
    when p_event = 'commission_accrued' and p_role = 'commission_expense' then 'debit'
    when p_event = 'commission_accrued' and p_role = 'commission_payable' then 'credit'
    when p_event = 'commission_paid' and p_role = 'commission_payable' then 'debit'
    when p_event = 'commission_paid' and p_role in ('cash', 'bank') then 'credit'
    when p_event = 'interest_income' and p_role = 'accounts_receivable' then 'debit'
    when p_event = 'interest_income' and p_role = 'interest_income' then 'credit'
    when p_event = 'transfer' and p_role = 'bank' then 'debit'
    when p_event = 'transfer' and p_role = 'cash' then 'credit'
    when p_event = 'credit_note' and p_role in ('sales_revenue', 'tax_payable') then 'debit'
    when p_event = 'credit_note' and p_role = 'accounts_receivable' then 'credit'
    else null
  end
$function$;

revoke all on function public.accounting_posting_side(text, text) from public, anon, authenticated;
