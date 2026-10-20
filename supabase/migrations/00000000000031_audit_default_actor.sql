create or replace function public.audit_logs_set_actor()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.actor_id is null then
    new.actor_id := auth.uid();
  end if;
  return new;
end;
$$;

create trigger audit_logs_set_actor_before_insert
before insert on public.audit_logs
for each row execute function public.audit_logs_set_actor();
