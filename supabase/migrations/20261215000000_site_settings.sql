-- Site-wide settings readable by every visitor (the docs are public) and
-- writable only by admins. storybook_url is the origin used by Storybook embeds.
-- An empty or null value means "not set"; the app then falls back to
-- VITE_STORYBOOK_URL, and to localhost only in development.

create table public.site_settings (
  key        text primary key,
  value      text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  constraint site_settings_storybook_url_http check (
    key <> 'storybook_url'
    or value is null
    or trim(value) = ''
    or value ~ '^https?://[^[:space:]]+$'
  )
);

alter table public.site_settings enable row level security;

-- Docs pages are public, matching doc_state: anon and signed-in readers both
-- need the Storybook URL to render embeds.
create policy "anyone reads site settings"
  on public.site_settings
  for select
  to anon, authenticated
  using (true);

create policy "admins insert site settings"
  on public.site_settings
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy "admins update site settings"
  on public.site_settings
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Default privileges on newer projects do not expose new tables. Grant only
-- what the app needs. Delete stays revoked so the seeded row cannot be removed
-- from the browser; clearing the URL is an update to null.
revoke all on table public.site_settings from anon, authenticated;
grant select on table public.site_settings to anon, authenticated;
grant insert, update on table public.site_settings to authenticated;
grant select, insert, update on table public.site_settings to service_role;

insert into public.site_settings (key, value)
values ('storybook_url', null);

create trigger site_settings_touch
  before insert or update on public.site_settings
  for each row execute function public.touch_updated_at();
