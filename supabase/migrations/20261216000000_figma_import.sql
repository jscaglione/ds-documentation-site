-- Figma import storage. Not applied to the live database by the app deploy.
--
-- Visitors can read published component docs, their assets, and published tokens.
-- Editors and admins (public.can_edit()) can read drafts and write every table.
-- Import sources and run logs stay private to editors: they are not published docs.
--
-- Ids are uuid so they match auth.users. The figma-assets bucket is private;
-- a file is readable by visitors only when a published component records its path.

-- ─── Sources ─────────────────────────────────────────────────────────────────

create table public.figma_sources (
  id             uuid primary key default gen_random_uuid(),
  file_key       text not null,
  node_id        text,
  url            text not null,
  name           text not null default '',
  last_synced_at timestamptz,
  created_by     uuid default auth.uid() references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  updated_by     uuid references auth.users (id) on delete set null,
  constraint figma_sources_file_key_present check (length(trim(file_key)) > 0),
  constraint figma_sources_url_http check (url ~ '^https?://(?:www\.)?figma\.com/')
);

-- One source row per file, or per file plus the node the URL pointed at.
create unique index figma_sources_file_node_idx
  on public.figma_sources (file_key, coalesce(node_id, ''));

create index figma_sources_file_key_idx on public.figma_sources (file_key);

-- ─── Imported component pages ────────────────────────────────────────────────

create table public.doc_components (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null,
  -- Base name from Figma, without a collision suffix ("Button").
  name             text not null,
  -- Page title, including a suffix when the name was already used ("Button 2").
  display_name     text not null,
  status           text not null default 'draft',
  published_at     timestamptz,
  figma_source_id  uuid references public.figma_sources (id) on delete set null,
  figma_node_id    text,
  content          jsonb not null default '{}'::jsonb,
  props            jsonb not null default '[]'::jsonb,
  variants         jsonb not null default '[]'::jsonb,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  updated_by       uuid references auth.users (id) on delete set null,
  constraint doc_components_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint doc_components_status check (status in ('draft', 'published')),
  constraint doc_components_published_at check (
    status <> 'published' or published_at is not null
  ),
  constraint doc_components_content_object check (jsonb_typeof(content) = 'object'),
  constraint doc_components_props_array check (jsonb_typeof(props) = 'array'),
  constraint doc_components_variants_array check (jsonb_typeof(variants) = 'array')
);

create unique index doc_components_slug_idx on public.doc_components (slug);
create index doc_components_status_idx on public.doc_components (status);
create index doc_components_source_idx on public.doc_components (figma_source_id);

-- ─── Images stored for a component ───────────────────────────────────────────

create table public.doc_component_assets (
  id            uuid primary key default gen_random_uuid(),
  component_id  uuid not null references public.doc_components (id) on delete cascade,
  -- Object name inside the figma-assets bucket, not a full URL.
  storage_path  text not null,
  kind          text not null,
  width         integer,
  height        integer,
  figma_node_id text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid references auth.users (id) on delete set null,
  constraint doc_component_assets_kind check (kind in ('image', 'thumbnail', 'svg')),
  constraint doc_component_assets_path_present check (length(trim(storage_path)) > 0),
  constraint doc_component_assets_size check (
    (width is null or width > 0) and (height is null or height > 0)
  )
);

create unique index doc_component_assets_path_idx
  on public.doc_component_assets (storage_path);
create index doc_component_assets_component_idx
  on public.doc_component_assets (component_id);

-- ─── Import job log ──────────────────────────────────────────────────────────

create table public.figma_import_runs (
  id            uuid primary key default gen_random_uuid(),
  source_id     uuid references public.figma_sources (id) on delete set null,
  status        text not null default 'running',
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  component_count integer not null default 0,
  asset_count     integer not null default 0,
  token_count     integer not null default 0,
  error         text,
  -- Raw Retry-After value when Figma answered 429. The importer does not retry.
  retry_after   text,
  created_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid references auth.users (id) on delete set null,
  constraint figma_import_runs_status check (
    status in ('running', 'succeeded', 'failed', 'rate_limited')
  ),
  constraint figma_import_runs_counts check (
    component_count >= 0 and asset_count >= 0 and token_count >= 0
  ),
  constraint figma_import_runs_finished check (
    status = 'running' or finished_at is not null
  )
);

create index figma_import_runs_source_idx on public.figma_import_runs (source_id);
create index figma_import_runs_status_started_idx
  on public.figma_import_runs (status, started_at desc);

-- ─── Design tokens ───────────────────────────────────────────────────────────

create table public.design_tokens (
  id           uuid primary key default gen_random_uuid(),
  source_id    uuid references public.figma_sources (id) on delete set null,
  collection   text not null default '',
  name         text not null,
  token_type   text not null,
  value        jsonb not null default '{}'::jsonb,
  mode         text not null default '',
  status       text not null default 'draft',
  published_at timestamptz,
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references auth.users (id) on delete set null,
  constraint design_tokens_type check (
    token_type in ('color', 'typography', 'spacing', 'effect')
  ),
  constraint design_tokens_status check (status in ('draft', 'published')),
  constraint design_tokens_published_at check (
    status <> 'published' or published_at is not null
  ),
  constraint design_tokens_value_object check (jsonb_typeof(value) = 'object'),
  constraint design_tokens_name_present check (length(trim(name)) > 0)
);

create index design_tokens_source_idx on public.design_tokens (source_id);
create index design_tokens_status_idx on public.design_tokens (status);
create unique index design_tokens_identity_idx
  on public.design_tokens (source_id, collection, name, mode)
  where source_id is not null;

-- ─── updated_at ──────────────────────────────────────────────────────────────
-- public.touch_updated_at() also stamps updated_by from auth.uid().

create trigger figma_sources_touch
  before insert or update on public.figma_sources
  for each row execute function public.touch_updated_at();

create trigger doc_components_touch
  before insert or update on public.doc_components
  for each row execute function public.touch_updated_at();

create trigger doc_component_assets_touch
  before insert or update on public.doc_component_assets
  for each row execute function public.touch_updated_at();

create trigger figma_import_runs_touch
  before insert or update on public.figma_import_runs
  for each row execute function public.touch_updated_at();

create trigger design_tokens_touch
  before insert or update on public.design_tokens
  for each row execute function public.touch_updated_at();

-- ─── RLS ─────────────────────────────────────────────────────────────────────

alter table public.figma_sources enable row level security;
alter table public.doc_components enable row level security;
alter table public.doc_component_assets enable row level security;
alter table public.figma_import_runs enable row level security;
alter table public.design_tokens enable row level security;

create policy "editors read figma sources"
  on public.figma_sources
  for select
  to authenticated
  using ((select public.can_edit()));

create policy "editors insert figma sources"
  on public.figma_sources
  for insert
  to authenticated
  with check ((select public.can_edit()));

create policy "editors update figma sources"
  on public.figma_sources
  for update
  to authenticated
  using ((select public.can_edit()))
  with check ((select public.can_edit()));

create policy "editors delete figma sources"
  on public.figma_sources
  for delete
  to authenticated
  using ((select public.can_edit()));

create policy "anyone reads published components"
  on public.doc_components
  for select
  to anon, authenticated
  using (status = 'published');

create policy "editors read component drafts"
  on public.doc_components
  for select
  to authenticated
  using ((select public.can_edit()));

create policy "editors insert components"
  on public.doc_components
  for insert
  to authenticated
  with check ((select public.can_edit()));

create policy "editors update components"
  on public.doc_components
  for update
  to authenticated
  using ((select public.can_edit()))
  with check ((select public.can_edit()));

create policy "editors delete components"
  on public.doc_components
  for delete
  to authenticated
  using ((select public.can_edit()));

-- Asset rows follow the component they belong to. The exists() check is also
-- filtered by doc_components RLS, so a visitor never sees a draft's files.
create policy "anyone reads published component assets"
  on public.doc_component_assets
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.doc_components c
      where c.id = component_id
        and c.status = 'published'
    )
  );

create policy "editors read component assets"
  on public.doc_component_assets
  for select
  to authenticated
  using ((select public.can_edit()));

create policy "editors insert component assets"
  on public.doc_component_assets
  for insert
  to authenticated
  with check ((select public.can_edit()));

create policy "editors update component assets"
  on public.doc_component_assets
  for update
  to authenticated
  using ((select public.can_edit()))
  with check ((select public.can_edit()));

create policy "editors delete component assets"
  on public.doc_component_assets
  for delete
  to authenticated
  using ((select public.can_edit()));

create policy "editors read import runs"
  on public.figma_import_runs
  for select
  to authenticated
  using ((select public.can_edit()));

create policy "editors insert import runs"
  on public.figma_import_runs
  for insert
  to authenticated
  with check ((select public.can_edit()));

create policy "editors update import runs"
  on public.figma_import_runs
  for update
  to authenticated
  using ((select public.can_edit()))
  with check ((select public.can_edit()));

create policy "editors delete import runs"
  on public.figma_import_runs
  for delete
  to authenticated
  using ((select public.can_edit()));

create policy "anyone reads published tokens"
  on public.design_tokens
  for select
  to anon, authenticated
  using (status = 'published');

create policy "editors read token drafts"
  on public.design_tokens
  for select
  to authenticated
  using ((select public.can_edit()));

create policy "editors insert tokens"
  on public.design_tokens
  for insert
  to authenticated
  with check ((select public.can_edit()));

create policy "editors update tokens"
  on public.design_tokens
  for update
  to authenticated
  using ((select public.can_edit()))
  with check ((select public.can_edit()));

create policy "editors delete tokens"
  on public.design_tokens
  for delete
  to authenticated
  using ((select public.can_edit()));

-- Newer projects do not expose new public tables until grants are explicit.
revoke all on table public.figma_sources from anon, authenticated;
grant select, insert, update, delete on table public.figma_sources to authenticated;
grant select, insert, update, delete on table public.figma_sources to service_role;

revoke all on table public.doc_components from anon, authenticated;
grant select on table public.doc_components to anon, authenticated;
grant insert, update, delete on table public.doc_components to authenticated;
grant select, insert, update, delete on table public.doc_components to service_role;

revoke all on table public.doc_component_assets from anon, authenticated;
grant select on table public.doc_component_assets to anon, authenticated;
grant insert, update, delete on table public.doc_component_assets to authenticated;
grant select, insert, update, delete on table public.doc_component_assets to service_role;

revoke all on table public.figma_import_runs from anon, authenticated;
grant select, insert, update, delete on table public.figma_import_runs to authenticated;
grant select, insert, update, delete on table public.figma_import_runs to service_role;

revoke all on table public.design_tokens from anon, authenticated;
grant select on table public.design_tokens to anon, authenticated;
grant insert, update, delete on table public.design_tokens to authenticated;
grant select, insert, update, delete on table public.design_tokens to service_role;

-- ─── Private bucket ──────────────────────────────────────────────────────────
-- storage.objects already has RLS. These policies only cover figma-assets.

insert into storage.buckets (id, name, public)
values ('figma-assets', 'figma-assets', false);

create policy "anyone reads published figma asset files"
  on storage.objects
  for select
  to anon, authenticated
  using (
    bucket_id = 'figma-assets'
    and exists (
      select 1
      from public.doc_component_assets a
      join public.doc_components c on c.id = a.component_id
      where a.storage_path = storage.objects.name
        and c.status = 'published'
    )
  );

create policy "editors read figma asset files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'figma-assets'
    and (select public.can_edit())
  );

create policy "editors insert figma asset files"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'figma-assets'
    and (select public.can_edit())
  );

create policy "editors update figma asset files"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'figma-assets'
    and (select public.can_edit())
  )
  with check (
    bucket_id = 'figma-assets'
    and (select public.can_edit())
  );

create policy "editors delete figma asset files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'figma-assets'
    and (select public.can_edit())
  );
