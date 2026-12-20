-- Admin approval for newly created accounts.
--
-- New signups start as pending. The first account on a fresh instance is still
-- bootstrapped as an approved admin so the site cannot lock itself out.
-- Existing profile rows are backfilled to approved so current admin, editor,
-- and viewer accounts keep working.
--
-- Privileged RLS (writes, admin reads, draft reads) requires approval_status
-- = 'approved' in addition to the existing role check. Public documentation
-- reads stay open to anon and authenticated visitors.
--
-- Not applied to the live database by the app deploy. Apply this file by hand
-- before deploying the Edge Functions that read approval_status.

-- ─── Column, enum, backfill ──────────────────────────────────────────────────

do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public'
      and t.typname = 'approval_status'
  ) then
    create type public.approval_status as enum ('pending', 'approved', 'rejected');
  end if;
end
$$;

grant usage on type public.approval_status to supabase_auth_admin;

alter table public.profiles
  add column if not exists approval_status public.approval_status;

alter table public.profiles
  add column if not exists approved_at timestamptz;

alter table public.profiles
  add column if not exists approved_by uuid references auth.users (id) on delete set null;

-- First application of this migration: every existing row is still null.
-- Re-running later must not approve accounts that signed up as pending.
do $$
begin
  if exists (select 1 from public.profiles where approval_status is null) then
    update public.profiles
    set
      approval_status = 'approved',
      approved_at = coalesce(approved_at, created_at)
    where approval_status is null;
  end if;
end
$$;

alter table public.profiles
  alter column approval_status set default 'pending';

alter table public.profiles
  alter column approval_status set not null;

create index if not exists profiles_approval_status_idx
  on public.profiles (approval_status);

comment on column public.profiles.approval_status is
  'pending until an approved admin accepts the account. Existing rows were backfilled to approved.';

-- ─── Approval helpers used by RLS ────────────────────────────────────────────
-- SECURITY DEFINER so policies on profiles can read approval without recursing.

create or replace function public.auth_approval_status()
returns public.approval_status
language sql
stable
security definer
set search_path = public
as $$
  select approval_status from public.profiles where id = auth.uid()
$$;

create or replace function public.is_approved()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.auth_approval_status() = 'approved'
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
as $$
  select public.auth_role() = 'admin' and public.is_approved()
$$;

create or replace function public.can_edit()
returns boolean
language sql
stable
as $$
  select public.auth_role() in ('admin', 'editor') and public.is_approved()
$$;

revoke all on function public.auth_approval_status() from public;
revoke all on function public.is_approved() from public;
grant execute on function public.auth_approval_status() to authenticated, service_role;
grant execute on function public.is_approved() to authenticated, service_role;

-- ─── Signup bootstrap ────────────────────────────────────────────────────────

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  first_account boolean;
begin
  first_account := (select count(*) from public.profiles) = 0;

  insert into public.profiles (id, email, name, role, approval_status, approved_at)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'name', split_part(coalesce(new.email, ''), '@', 1)),
    case
      when first_account then 'admin'::public.user_role
      else 'viewer'::public.user_role
    end,
    case
      when first_account then 'approved'::public.approval_status
      else 'pending'::public.approval_status
    end,
    case when first_account then now() else null end
  );
  return new;
end;
$$;

grant execute on function public.handle_new_user() to supabase_auth_admin;

-- ─── Privilege guard ─────────────────────────────────────────────────────────
-- Non-admins cannot change role or approval_status. Nobody can change their
-- own approval_status. The last approved admin cannot be demoted, rejected,
-- or deleted.

create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  remaining_admins integer;
begin
  if tg_op = 'DELETE' then
    if old.role = 'admin' and old.approval_status = 'approved' then
      select count(*) into remaining_admins
      from public.profiles
      where role = 'admin'
        and approval_status = 'approved'
        and id <> old.id;
      if remaining_admins = 0 then
        raise exception 'Cannot remove the last approved admin';
      end if;
    end if;
    return old;
  end if;

  -- Stamp approval metadata when an account becomes approved.
  if new.approval_status = 'approved'
     and (tg_op = 'INSERT' or old.approval_status is distinct from 'approved') then
    new.approved_at := coalesce(new.approved_at, now());
    if new.approved_by is null then
      new.approved_by := auth.uid();
    end if;
  end if;

  if tg_op = 'INSERT' then
    return new;
  end if;

  -- Service-role Edge Functions have no auth.uid(); they enforce the same
  -- last-admin and self-lockout rules in application code.
  if auth.uid() is null then
    if old.role = 'admin' and old.approval_status = 'approved'
       and (new.role is distinct from 'admin' or new.approval_status is distinct from 'approved') then
      select count(*) into remaining_admins
      from public.profiles
      where role = 'admin'
        and approval_status = 'approved'
        and id <> old.id;
      if remaining_admins = 0 then
        raise exception 'Cannot remove the last approved admin';
      end if;
    end if;
    return new;
  end if;

  if new.id = auth.uid()
     and new.approval_status is distinct from old.approval_status then
    raise exception 'You cannot change your own approval status';
  end if;

  if not public.is_admin() then
    if new.role is distinct from old.role
       or new.approval_status is distinct from old.approval_status
       or new.approved_at is distinct from old.approved_at
       or new.approved_by is distinct from old.approved_by then
      raise exception 'Only an administrator can change role or approval status';
    end if;
  end if;

  if old.role = 'admin' and old.approval_status = 'approved'
     and (new.role is distinct from 'admin' or new.approval_status is distinct from 'approved') then
    select count(*) into remaining_admins
    from public.profiles
    where role = 'admin'
      and approval_status = 'approved'
      and id <> old.id;
    if remaining_admins = 0 then
      raise exception 'Cannot remove the last approved admin';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.protect_profile_privileges() from public, anon, authenticated;
grant execute on function public.protect_profile_privileges() to service_role;

drop trigger if exists profiles_protect_privileges on public.profiles;
create trigger profiles_protect_privileges
  before insert or update or delete on public.profiles
  for each row execute function public.protect_profile_privileges();

-- ─── Privileged RLS now requires an approved caller ──────────────────────────
-- can_edit() and is_admin() already include is_approved(). Recreate the
-- privileged policies so a database that inspects policy text sees the
-- approval check, and so a later edit of those helpers cannot silently
-- drop it from one table.

drop policy if exists "editors write doc state" on public.doc_state;
create policy "editors write doc state" on public.doc_state
  for update to authenticated
  using ((select public.can_edit()) and (select public.is_approved()))
  with check ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "admins insert site settings" on public.site_settings;
create policy "admins insert site settings" on public.site_settings
  for insert to authenticated
  with check ((select public.is_admin()) and (select public.is_approved()));

drop policy if exists "admins update site settings" on public.site_settings;
create policy "admins update site settings" on public.site_settings
  for update to authenticated
  using ((select public.is_admin()) and (select public.is_approved()))
  with check ((select public.is_admin()) and (select public.is_approved()));

drop policy if exists "admins read credential status" on public.service_credentials;
create policy "admins read credential status" on public.service_credentials
  for select to authenticated
  using ((select public.is_admin()) and (select public.is_approved()));

drop policy if exists "admins write credentials" on public.service_credentials;
create policy "admins write credentials" on public.service_credentials
  for update to authenticated
  using ((select public.is_admin()) and (select public.is_approved()))
  with check ((select public.is_admin()) and (select public.is_approved()));

drop policy if exists "admins insert credentials" on public.service_credentials;
create policy "admins insert credentials" on public.service_credentials
  for insert to authenticated
  with check ((select public.is_admin()) and (select public.is_approved()));

drop policy if exists "admins delete credentials" on public.service_credentials;
create policy "admins delete credentials" on public.service_credentials
  for delete to authenticated
  using (
    (select public.is_admin())
    and (select public.is_approved())
    and service not in ('figma', 'anthropic', 'openai')
  );

drop policy if exists "read own profile or any as admin" on public.profiles;
create policy "read own profile or any as admin" on public.profiles
  for select to authenticated
  using (id = auth.uid() or ((select public.is_admin()) and (select public.is_approved())));

drop policy if exists "admins insert profiles" on public.profiles;
create policy "admins insert profiles" on public.profiles
  for insert to authenticated
  with check ((select public.is_admin()) and (select public.is_approved()));

drop policy if exists "admins update profiles" on public.profiles;
create policy "admins update profiles" on public.profiles
  for update to authenticated
  using ((select public.is_admin()) and (select public.is_approved()))
  with check ((select public.is_admin()) and (select public.is_approved()));

drop policy if exists "admins delete other profiles" on public.profiles;
create policy "admins delete other profiles" on public.profiles
  for delete to authenticated
  using (
    (select public.is_admin())
    and (select public.is_approved())
    and id <> auth.uid()
  );

drop policy if exists "editors read figma sources" on public.figma_sources;
create policy "editors read figma sources" on public.figma_sources
  for select to authenticated
  using ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors insert figma sources" on public.figma_sources;
create policy "editors insert figma sources" on public.figma_sources
  for insert to authenticated
  with check ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors update figma sources" on public.figma_sources;
create policy "editors update figma sources" on public.figma_sources
  for update to authenticated
  using ((select public.can_edit()) and (select public.is_approved()))
  with check ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors delete figma sources" on public.figma_sources;
create policy "editors delete figma sources" on public.figma_sources
  for delete to authenticated
  using ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors read component drafts" on public.doc_components;
create policy "editors read component drafts" on public.doc_components
  for select to authenticated
  using ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors insert components" on public.doc_components;
create policy "editors insert components" on public.doc_components
  for insert to authenticated
  with check ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors update components" on public.doc_components;
create policy "editors update components" on public.doc_components
  for update to authenticated
  using ((select public.can_edit()) and (select public.is_approved()))
  with check ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors delete components" on public.doc_components;
create policy "editors delete components" on public.doc_components
  for delete to authenticated
  using ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors read component assets" on public.doc_component_assets;
create policy "editors read component assets" on public.doc_component_assets
  for select to authenticated
  using ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors insert component assets" on public.doc_component_assets;
create policy "editors insert component assets" on public.doc_component_assets
  for insert to authenticated
  with check ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors update component assets" on public.doc_component_assets;
create policy "editors update component assets" on public.doc_component_assets
  for update to authenticated
  using ((select public.can_edit()) and (select public.is_approved()))
  with check ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors delete component assets" on public.doc_component_assets;
create policy "editors delete component assets" on public.doc_component_assets
  for delete to authenticated
  using ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors read import runs" on public.figma_import_runs;
create policy "editors read import runs" on public.figma_import_runs
  for select to authenticated
  using ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors insert import runs" on public.figma_import_runs;
create policy "editors insert import runs" on public.figma_import_runs
  for insert to authenticated
  with check ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors update import runs" on public.figma_import_runs;
create policy "editors update import runs" on public.figma_import_runs
  for update to authenticated
  using ((select public.can_edit()) and (select public.is_approved()))
  with check ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors delete import runs" on public.figma_import_runs;
create policy "editors delete import runs" on public.figma_import_runs
  for delete to authenticated
  using ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors read token drafts" on public.design_tokens;
create policy "editors read token drafts" on public.design_tokens
  for select to authenticated
  using ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors insert tokens" on public.design_tokens;
create policy "editors insert tokens" on public.design_tokens
  for insert to authenticated
  with check ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors update tokens" on public.design_tokens;
create policy "editors update tokens" on public.design_tokens
  for update to authenticated
  using ((select public.can_edit()) and (select public.is_approved()))
  with check ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors delete tokens" on public.design_tokens;
create policy "editors delete tokens" on public.design_tokens
  for delete to authenticated
  using ((select public.can_edit()) and (select public.is_approved()));

drop policy if exists "editors read figma asset files" on storage.objects;
create policy "editors read figma asset files" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'figma-assets'
    and (select public.can_edit())
    and (select public.is_approved())
  );

drop policy if exists "editors insert figma asset files" on storage.objects;
create policy "editors insert figma asset files" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'figma-assets'
    and (select public.can_edit())
    and (select public.is_approved())
  );

drop policy if exists "editors update figma asset files" on storage.objects;
create policy "editors update figma asset files" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'figma-assets'
    and (select public.can_edit())
    and (select public.is_approved())
  )
  with check (
    bucket_id = 'figma-assets'
    and (select public.can_edit())
    and (select public.is_approved())
  );

drop policy if exists "editors delete figma asset files" on storage.objects;
create policy "editors delete figma asset files" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'figma-assets'
    and (select public.can_edit())
    and (select public.is_approved())
  );

notify pgrst, 'reload schema';
