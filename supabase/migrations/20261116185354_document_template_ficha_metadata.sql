-- Add structured ficha metadata fields to document_template_versions so each
-- draft/approved version records custodian, modality, phase, signers, annexes,
-- and human approval evidence.

alter table public.document_template_versions
  add column if not exists custodian text,
  add column if not exists modality text,
  add column if not exists required_phase text,
  add column if not exists signers jsonb not null default '[]'::jsonb,
  add column if not exists annexes jsonb not null default '[]'::jsonb,
  add column if not exists approval_evidence text;

alter table public.document_template_versions
  drop constraint if exists document_template_versions_required_phase_check,
  add constraint document_template_versions_required_phase_check check (
    required_phase is null
    or required_phase in ('before_confirm', 'before_invoice', 'before_delivery', 'post_delivery')
  ),
  drop constraint if exists document_template_versions_signers_array_check,
  add constraint document_template_versions_signers_array_check check (jsonb_typeof(signers) = 'array'),
  drop constraint if exists document_template_versions_annexes_array_check,
  add constraint document_template_versions_annexes_array_check check (jsonb_typeof(annexes) = 'array');
