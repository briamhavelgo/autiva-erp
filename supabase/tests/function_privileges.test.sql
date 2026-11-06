create extension if not exists pgtap with schema extensions;

begin;
select plan(18);

select is(
  (
    select count(*)::int
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype <> 'trigger'::regtype
      and p.proname not in ('accept_dealer_invitation', 'get_invitation_details')
      and not exists (
        select 1 from pg_depend d
        where d.objid = p.oid
          and d.classid = 'pg_proc'::regclass
          and d.deptype = 'e'
      )
      and has_function_privilege('anon', p.oid, 'EXECUTE')
  ),
  0,
  'anon solo ejecuta las funciones de invitación'
);

select is(
  (
    select count(*)::int
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype = 'trigger'::regtype
      and not exists (
        select 1 from pg_depend d
        where d.objid = p.oid
          and d.classid = 'pg_proc'::regclass
          and d.deptype = 'e'
      )
      and has_function_privilege('anon', p.oid, 'EXECUTE')
  ),
  0,
  'los triggers no son ejecutables por anon'
);

select is(
  (
    select count(*)::int
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype = 'trigger'::regtype
      and not exists (
        select 1 from pg_depend d
        where d.objid = p.oid
          and d.classid = 'pg_proc'::regclass
          and d.deptype = 'e'
      )
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')
  ),
  0,
  'los triggers no son ejecutables por authenticated'
);

select ok(
  has_function_privilege('authenticated', 'public.admin_list_users()', 'EXECUTE'),
  'authenticated puede listar usuarios del panel admin'
);

select ok(
  has_function_privilege('authenticated', 'public.dealer_invite_user(text,text)', 'EXECUTE'),
  'authenticated puede invitar usuarios del dealer'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.create_dealer(text,text,text,text,text,text,text,text,text,text)',
    'EXECUTE'
  ),
  'authenticated puede completar el setup del dealer'
);

select ok(
  has_function_privilege('anon', 'public.get_invitation_details(text)', 'EXECUTE'),
  'anon puede validar una invitación'
);

select ok(
  has_function_privilege('anon', 'public.accept_dealer_invitation(text,text,text,text)', 'EXECUTE'),
  'anon puede aceptar una invitación'
);

select ok(
  has_function_privilege('authenticated', 'public.is_superadmin()', 'EXECUTE'),
  'authenticated puede evaluar is_superadmin() en RLS'
);

select ok(
  has_function_privilege('authenticated', 'public.current_dealer_id()', 'EXECUTE'),
  'authenticated puede evaluar current_dealer_id() en RLS'
);

select ok(
  has_function_privilege('authenticated', 'public.has_role(text[])', 'EXECUTE'),
  'authenticated puede evaluar has_role()'
);

select ok(
  has_function_privilege('authenticated', 'public.has_crm_access()', 'EXECUTE'),
  'authenticated puede evaluar el acceso al plan CRM en RLS'
);

select ok(
  not has_function_privilege('authenticated', 'public.pii_hash(text)', 'EXECUTE'),
  'pii_hash no está expuesta a la API'
);

select ok(
  not has_function_privilege('authenticated', 'public.pii_normalize(text)', 'EXECUTE'),
  'pii_normalize no está expuesta a la API'
);

select ok(
  exists (
    select 1
    from pg_proc p, unnest(p.proconfig) c
    where p.oid = 'public.set_updated_at()'::regprocedure
      and c like 'search_path=%'
  ),
  'set_updated_at tiene search_path fijo'
);

select ok(
  exists (
    select 1
    from pg_proc p, unnest(p.proconfig) c
    where p.oid = 'public.pii_normalize(text)'::regprocedure
      and c like 'search_path=%'
  ),
  'pii_normalize tiene search_path fijo'
);

select ok(
  exists (
    select 1
    from pg_proc p, unnest(p.proconfig) c
    where p.oid = 'public.pii_hash(text)'::regprocedure
      and c like 'search_path=%'
  ),
  'pii_hash tiene search_path fijo'
);

select ok(
  exists (
    select 1
    from pg_proc p, unnest(p.proconfig) c
    where p.oid = 'public.reset_customer_document_verification()'::regprocedure
      and c like 'search_path=%'
  ),
  'reset_customer_document_verification tiene search_path fijo'
);

select * from finish();
rollback;
