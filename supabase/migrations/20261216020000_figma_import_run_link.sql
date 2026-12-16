-- Link imported drafts to the import run that created them, so an editor can
-- discard that run without touching published pages.
-- Not applied to the live database by the app deploy.
-- Apply this before deploying the figma-import function that writes import_run_id.

alter table public.doc_components
  add column import_run_id uuid references public.figma_import_runs (id) on delete set null;

alter table public.design_tokens
  add column import_run_id uuid references public.figma_import_runs (id) on delete set null;

create index doc_components_import_run_idx
  on public.doc_components (import_run_id)
  where import_run_id is not null;

create index design_tokens_import_run_idx
  on public.design_tokens (import_run_id)
  where import_run_id is not null;
