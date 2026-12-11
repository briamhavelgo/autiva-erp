create extension if not exists pgtap with schema extensions;

begin;
select plan(8);

insert into public.dealers (id, name, slug)
values ('c8c8c8c8-0000-4000-8000-000000000001', 'Firmado A', 'firmado-a');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model)
values ('c8c8c8c8-0000-4000-8000-0000000000a1', 'c8c8c8c8-0000-4000-8000-000000000001', 'FIR-0001', 'FIRMADO0000001', 'Toyota', 'Corolla');

insert into public.vehicle_exits (id, dealer_id, vehicle_id, reason)
values ('c8c8c8c8-0000-4000-8000-00000000e001', 'c8c8c8c8-0000-4000-8000-000000000001', 'c8c8c8c8-0000-4000-8000-0000000000a1', 'test_drive');

-- Estructura.
select has_column('public', 'vehicle_exits', 'signed_file_path', 'el conduce guarda la ruta del archivo firmado');
select has_column('public', 'vehicle_exits', 'signed_at', 'el conduce guarda cuándo se firmó');

select is(
  (select signed_at from public.vehicle_exits where id = 'c8c8c8c8-0000-4000-8000-00000000e001'),
  null,
  'un conduce nuevo no está firmado'
);

-- Todo o nada.
select throws_ok(
  $$update public.vehicle_exits set signed_file_path = 'x/y/z.pdf' where id = 'c8c8c8c8-0000-4000-8000-00000000e001'$$,
  '23514',
  null,
  'no se puede guardar la ruta sin fecha ni nombre de archivo'
);
select lives_ok(
  $$update public.vehicle_exits
    set signed_file_path = 'c8c8c8c8-0000-4000-8000-000000000001/c8c8c8c8-0000-4000-8000-00000000e001/firmado.pdf',
        signed_file_name = 'firmado.pdf', signed_at = now()
    where id = 'c8c8c8c8-0000-4000-8000-00000000e001'$$,
  'se puede adjuntar el conduce firmado'
);

-- Se puede firmar un conduce ya devuelto (el retorno no bloquea la evidencia).
update public.vehicle_exits set returned_at = now() where id = 'c8c8c8c8-0000-4000-8000-00000000e001';
select lives_ok(
  $$update public.vehicle_exits set signed_file_name = 'firmado-2.pdf' where id = 'c8c8c8c8-0000-4000-8000-00000000e001'$$,
  'se puede reemplazar la evidencia de un conduce devuelto'
);

-- Un conduce anulado no se toca.
update public.vehicle_exits set voided_at = now(), void_reason = 'Registrado por error'
where id = 'c8c8c8c8-0000-4000-8000-00000000e001';
select throws_ok(
  $$update public.vehicle_exits set signed_file_name = 'otro.pdf' where id = 'c8c8c8c8-0000-4000-8000-00000000e001'$$,
  'P0001',
  'El conduce está anulado y no se puede modificar',
  'un conduce anulado no admite cambios en su evidencia'
);

-- Bucket privado.
select is(
  (select public from storage.buckets where id = 'conduce-signed'),
  false,
  'el bucket de conduces firmados es privado'
);

select * from finish();
rollback;
