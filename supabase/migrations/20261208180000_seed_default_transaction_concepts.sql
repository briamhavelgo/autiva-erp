-- H-E: un dealer nuevo no tenía conceptos contables y había que cargarlos a mano.
-- Cada dealer nace con los 12 conceptos sugeridos (los mismos de «Cargar sugeridos»,
-- apps/erp/.../accounting/concepts/suggested-concepts.ts). Nacen SIN cuenta contable:
-- la cuenta se propone desde Finanzas y la aprueba el contador designado, así que la
-- siembra no se salta ese control. Mantener esta lista igual a la del código (hay una
-- prueba que lo verifica).

create or replace function public.seed_default_transaction_concepts(p_dealer_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer;
begin
  insert into public.transaction_concepts (dealer_id, name, scope, direction)
  select p_dealer_id, s.name, s.scope, s.direction
  from (
    values
      ('Impuesto a las transferencias (0.15 %)', 'banco', 'salida'),
      ('Comisión bancaria', 'banco', 'salida'),
      ('Mantenimiento de cuenta', 'banco', 'salida'),
      ('Interés ganado', 'banco', 'entrada'),
      ('Devolución de cargo', 'banco', 'entrada'),
      ('Combustible', 'gasto', 'salida'),
      ('Alquiler', 'gasto', 'salida'),
      ('Electricidad', 'gasto', 'salida'),
      ('Agua', 'gasto', 'salida'),
      ('Teléfono e internet', 'gasto', 'salida'),
      ('Papelería', 'gasto', 'salida'),
      ('Mantenimiento y limpieza', 'gasto', 'salida')
  ) as s(name, scope, direction)
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

create or replace function public.dealers_seed_transaction_concepts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform public.seed_default_transaction_concepts(new.id);
  return new;
end;
$function$;

drop trigger if exists dealers_seed_transaction_concepts on public.dealers;
create trigger dealers_seed_transaction_concepts
after insert on public.dealers
for each row execute function public.dealers_seed_transaction_concepts();

-- Solo se ejecutan desde el trigger o desde una migración; nadie los llama por la API.
revoke all on function public.seed_default_transaction_concepts(uuid) from public, anon, authenticated;
revoke all on function public.dealers_seed_transaction_concepts() from public, anon, authenticated;

-- Dealers existentes que todavía no tienen ningún concepto (los que ya armaron su catálogo no se tocan).
-- La CLI ejecuta esta sentencia aislada; el lock y el backfill comparten su transacción.
do $$
begin
  lock table public.transaction_concepts in share row exclusive mode;
  perform public.seed_default_transaction_concepts(d.id)
  from public.dealers d
  where not exists (select 1 from public.transaction_concepts c where c.dealer_id = d.id);
end $$;
