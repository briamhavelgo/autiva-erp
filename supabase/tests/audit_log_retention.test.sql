create extension if not exists pgtap with schema extensions;

begin;
select plan(4);

insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
values (null, null, 'pgtap_retention_probe', 'test', '1', '{}');

select throws_ok(
  $$update public.audit_logs set action = 'tampered' where action = 'pgtap_retention_probe'$$,
  '42501',
  null,
  'UPDATE sobre audit_logs se rechaza (retención de diez años)'
);

select throws_ok(
  $$delete from public.audit_logs where action = 'pgtap_retention_probe'$$,
  '42501',
  null,
  'DELETE sobre audit_logs se rechaza (retención de diez años)'
);

select results_eq(
  $$select count(*)::int from public.audit_logs where action = 'pgtap_retention_probe'$$,
  $$values (1)$$,
  'la fila audit sobrevive intacta'
);

select lives_ok(
  $$insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta) values (null, null, 'pgtap_retention_ok', 'test', '2', '{}')$$,
  'INSERT en audit_logs sigue permitido'
);

select * from finish();
rollback;
