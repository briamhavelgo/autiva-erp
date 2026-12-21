create extension if not exists pgtap with schema extensions;

begin;
select plan(11);

insert into public.dealers (id, name, slug, status) values
  ('f4444444-4444-4444-8444-000000000001', 'RLS Facturas NCF', 'rls-facturas-ncf', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, '', now(),
  '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()
from (values
  ('f4444444-4444-4444-8444-000000000010'::uuid, 'fn-owner@example.test'),
  ('f4444444-4444-4444-8444-000000000013'::uuid, 'fn-sales@example.test'),
  ('f4444444-4444-4444-8444-000000000014'::uuid, 'fn-finance@example.test')
) as u(id, email);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles p set dealer_id = 'f4444444-4444-4444-8444-000000000001', role = v.role::public.user_role, is_active = true
from (values
  ('f4444444-4444-4444-8444-000000000010'::uuid, 'owner'),
  ('f4444444-4444-4444-8444-000000000013'::uuid, 'sales'),
  ('f4444444-4444-4444-8444-000000000014'::uuid, 'finance')
) as v(id, role)
where p.id = v.id;
select set_config('autiva.bypass_profile_trigger', 'false', true);

-- Finanzas recibe `ncf.series` como ajuste individual; ventas no.
insert into public.profile_permission_overrides (profile_id, dealer_id, permission, granted) values
  ('f4444444-4444-4444-8444-000000000014', 'f4444444-4444-4444-8444-000000000001', 'ncf.series', true);

insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, subtotal, itbis, total)
values ('f4444444-4444-4444-8444-000000000061', 'f4444444-4444-4444-8444-000000000001', 'FN-0001', 'B01', 'B0100000001', 'Cliente prueba', 100, 18, 118);
insert into public.invoice_lines (id, dealer_id, invoice_id, description, qty, unit_price, amount, itbis)
values ('f4444444-4444-4444-8444-000000000062', 'f4444444-4444-4444-8444-000000000001', 'f4444444-4444-4444-8444-000000000061', 'Línea prueba', 1, 100, 100, 18);
insert into public.ncf_sequences (id, dealer_id, ncf_type, prefix, current)
values ('f4444444-4444-4444-8444-000000000063', 'f4444444-4444-4444-8444-000000000001', 'B01', 'B01', 1);

-- El rol authenticated no tiene hoy INSERT/UPDATE/DELETE sobre estas tablas. Se concede dentro de la transacción
-- (se deshace con el rollback) para probar que las políticas RLS, por sí solas, también están cerradas.
grant insert, update, delete on public.invoices, public.invoice_lines, public.ncf_sequences to authenticated;

-- Ejecuta un DML como quien llama y devuelve cuántas filas afectó (RLS oculta las filas que no puede tocar).
create function public.fn_test_dml_rows(p_sql text) returns integer language plpgsql as $f$
declare n integer;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end;
$f$;
grant execute on function public.fn_test_dml_rows(text) to authenticated;

-- ------------------------------ ventas: lee, pero no escribe directo ------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f4444444-4444-4444-8444-000000000013', true);

select ok(public.has_any_write(), 'ventas sigue teniendo permisos de escritura');
select is((select count(*)::int from public.invoices), 1, 'ventas lee facturas');
select throws_ok(
  $$insert into public.invoices (dealer_id, invoice_no, ncf_type, ncf, customer_name) values ('f4444444-4444-4444-8444-000000000001', 'FN-0002', 'B01', 'B0100000002', 'Otro')$$,
  '42501', null, 'ventas no inserta facturas directamente');
select is(
  public.fn_test_dml_rows($q$update public.invoices set total = 1 where id = 'f4444444-4444-4444-8444-000000000061'$q$),
  0, 'ventas no modifica facturas directamente');
select is(
  public.fn_test_dml_rows($q$delete from public.invoice_lines where id = 'f4444444-4444-4444-8444-000000000062'$q$),
  0, 'ventas no borra líneas de factura directamente');
select is(
  public.fn_test_dml_rows($q$update public.ncf_sequences set current = 999 where id = 'f4444444-4444-4444-8444-000000000063'$q$),
  0, 'ventas no modifica las series de NCF');

-- ------------------------------ finanzas con ncf.series: las series sí, las facturas no ---------------
select set_config('request.jwt.claim.sub', 'f4444444-4444-4444-8444-000000000014', true);
select is(
  public.fn_test_dml_rows($q$update public.ncf_sequences set current = 2 where id = 'f4444444-4444-4444-8444-000000000063'$q$),
  1, 'quien tiene ncf.series modifica las series de NCF');
select is(
  public.fn_test_dml_rows($q$update public.invoices set total = 1 where id = 'f4444444-4444-4444-8444-000000000061'$q$),
  0, 'ni ncf.series permite modificar facturas directamente');

-- ------------------------------ dueño: tampoco escribe facturas directo -----------------------------------
select set_config('request.jwt.claim.sub', 'f4444444-4444-4444-8444-000000000010', true);
select is(
  public.fn_test_dml_rows($q$update public.ncf_sequences set current = 3 where id = 'f4444444-4444-4444-8444-000000000063'$q$),
  1, 'el dueño modifica las series de NCF');
select is(
  public.fn_test_dml_rows($q$update public.invoices set total = 1 where id = 'f4444444-4444-4444-8444-000000000061'$q$),
  0, 'el dueño tampoco modifica facturas directamente');

reset role;
select is((select total from public.invoices where id = 'f4444444-4444-4444-8444-000000000061'), 118::numeric, 'la factura quedó intacta');

select * from finish();
rollback;
