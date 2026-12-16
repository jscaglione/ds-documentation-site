-- Remember the last Figma-owned snapshot and whether a later check found changes.
-- Page prose stays in doc_components.content and is not part of this snapshot.
-- Not applied to the live database by the app deploy.

alter table public.doc_components
  add column figma_snapshot jsonb not null default '{}'::jsonb,
  add column sync_status text not null default 'unknown',
  add column removed_in_figma_at timestamptz,
  add column last_checked_at timestamptz;

alter table public.doc_components
  add constraint doc_components_sync_status
  check (sync_status in ('unknown', 'in_sync', 'changes', 'removed'));

alter table public.doc_components
  add constraint doc_components_figma_snapshot_object
  check (jsonb_typeof(figma_snapshot) = 'object');

alter table public.design_tokens
  add column figma_snapshot jsonb not null default '{}'::jsonb,
  add column sync_status text not null default 'unknown',
  add column removed_in_figma_at timestamptz,
  add column last_checked_at timestamptz;

alter table public.design_tokens
  add constraint design_tokens_sync_status
  check (sync_status in ('unknown', 'in_sync', 'changes', 'removed'));

alter table public.design_tokens
  add constraint design_tokens_figma_snapshot_object
  check (jsonb_typeof(figma_snapshot) = 'object');

create index doc_components_sync_status_idx on public.doc_components (sync_status);
create index design_tokens_sync_status_idx on public.design_tokens (sync_status);
