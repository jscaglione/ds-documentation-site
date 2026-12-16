-- Resume payload for an import that stopped on a Figma 429.
-- Not applied to the live database by the app deploy.

alter table public.figma_import_runs
  add column resume jsonb not null default '{}'::jsonb;

alter table public.figma_import_runs
  add constraint figma_import_runs_resume_object
  check (jsonb_typeof(resume) = 'object');

-- Look up "already imported this node from this file" without a sequential scan.
create index doc_components_source_node_idx
  on public.doc_components (figma_source_id, figma_node_id)
  where figma_node_id is not null;
