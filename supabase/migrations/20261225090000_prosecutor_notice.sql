-- Notificación al Ministerio Público cuando un cliente figura en el listado de terroristas de la ONU.
-- Base normativa: Norma General DGII 02-2018, art. 40: si el sujeto obligado detecta un cliente (ya vinculado o por
-- vincular) designado como terrorista en los listados del Consejo de Seguridad de las Naciones Unidas, debe notificar al
-- Ministerio Público y presentar un ROS a la UAF.
--
-- La señal «un_listed» ya existía en el registro de casos. Ahora el caso guarda además la constancia de la notificación
-- al Ministerio Público, y un ROS de ese tipo no se da por enviado sin ella. El sistema no notifica nada: el oficial lo
-- hace y aquí deja la constancia. Se sigue sin escribir en la auditoría general por el art. 39.

alter table public.suspicious_operation_cases
  add column public_prosecutor_notified_on date,
  add column public_prosecutor_reference text
    check (public_prosecutor_reference is null or char_length(btrim(public_prosecutor_reference)) between 1 and 120),
  add column public_prosecutor_notified_by uuid references public.profiles (id) on delete set null;

alter table public.suspicious_operation_cases
  add constraint suspicious_cases_prosecutor_reference
    check (public_prosecutor_reference is null or public_prosecutor_notified_on is not null),
  -- Un ROS por un cliente del listado de la ONU exige haber notificado al Ministerio Público (art. 40).
  add constraint suspicious_cases_un_listed_notice
    check (status <> 'reported' or not ('un_listed' = any (signals)) or public_prosecutor_notified_on is not null);

comment on column public.suspicious_operation_cases.public_prosecutor_notified_on is
  'Fecha en que el oficial notificó al Ministerio Público (art. 40). Solo aplica a casos con la señal un_listed.';
