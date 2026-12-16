-- Move the Figma personal access token out of public.service_credentials.secret
-- and into Supabase Vault. The /admin save and revoke flow still updates that
-- row; a trigger copies the value into Vault and stores an empty secret.
-- Edge Functions read it with public.get_service_secret('figma'), which is
-- executable only by service_role.
--
-- Not applied by the app deploy. Apply this file by hand, after figma-proxy
-- and figma-import have been deployed with the Vault-aware getSecret.
-- Do not select decrypted_secret or call get_service_secret in a session
-- whose output will be copied — compare it to '' instead.

create extension if not exists supabase_vault with schema vault;

-- Vault holds every decrypted secret. anon and authenticated must not see it.
-- The security definer functions below run as the migration owner (postgres).
revoke all on schema vault from public, anon, authenticated;
revoke all on all tables in schema vault from public, anon, authenticated;
revoke all on all sequences in schema vault from public, anon, authenticated;
revoke all on all functions in schema vault from public, anon, authenticated;

-- Copy whatever is stored today. The value stays in a plpgsql variable and is
-- never raised or returned. Re-running this block updates the same Vault name.
do $$
declare
  existing text;
  secret_id uuid;
begin
  select c.secret into existing
  from public.service_credentials c
  where c.service = 'figma';

  if existing is null or existing = '' then
    return;
  end if;

  select s.id into secret_id
  from vault.secrets s
  where s.name = 'figma_access_token';

  if secret_id is null then
    perform vault.create_secret(existing, 'figma_access_token', 'Figma personal access token');
  else
    perform vault.update_secret(
      secret_id,
      existing,
      'figma_access_token',
      'Figma personal access token'
    );
  end if;
end
$$;

-- configured was generated from secret <> ''. Figma's secret is about to be
-- cleared, so the flag has to be a real column that follows Vault instead.
alter table public.service_credentials
  add column configured_stored boolean;

update public.service_credentials
set configured_stored = (secret <> '');

alter table public.service_credentials
  drop column configured;

alter table public.service_credentials
  rename column configured_stored to configured;

alter table public.service_credentials
  alter column configured set default false;

alter table public.service_credentials
  alter column configured set not null;

-- Dropping the generated column dropped its column grant.
grant select (configured) on public.service_credentials to authenticated;

comment on column public.service_credentials.configured is
  'True when a secret is stored. For figma this follows the Vault secret, not the secret column.';

comment on column public.service_credentials.secret is
  'Write-only from the browser. Empty for figma: that token is in Vault as figma_access_token.';

-- Clear the plaintext without the touch trigger nulling updated_by.
alter table public.service_credentials disable trigger service_credentials_touch;

update public.service_credentials
set secret = ''
where service = 'figma'
  and secret <> '';

alter table public.service_credentials enable trigger service_credentials_touch;

alter table public.service_credentials
  add constraint service_credentials_figma_secret_empty
  check (service <> 'figma' or secret = '');

-- Admin saves still update secret and last4. This trigger moves a figma value
-- into Vault before the row is stored, so the check above can pass.
-- Revoke sends secret '' and last4 ''. A label-only update leaves both
-- unchanged and must not delete the Vault secret.
create or replace function public.sync_service_credential_secret()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  incoming text;
  secret_id uuid;
begin
  if new.service is distinct from 'figma' then
    new.configured := coalesce(new.secret, '') <> '';
    return new;
  end if;

  incoming := coalesce(new.secret, '');

  if incoming <> '' then
    select s.id into secret_id
    from vault.secrets s
    where s.name = 'figma_access_token';

    if secret_id is null then
      perform vault.create_secret(incoming, 'figma_access_token', 'Figma personal access token');
    else
      perform vault.update_secret(
        secret_id,
        incoming,
        'figma_access_token',
        'Figma personal access token'
      );
    end if;

    new.secret := '';
    new.configured := true;
    if coalesce(new.last4, '') = '' then
      new.last4 := right(incoming, 4);
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE'
     and new.secret is not distinct from old.secret
     and new.last4 is not distinct from old.last4 then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.secret := '';
    new.configured := false;
    return new;
  end if;

  if coalesce(new.last4, '') = '' then
    delete from vault.secrets s
    where s.name = 'figma_access_token';
    new.secret := '';
    new.last4 := '';
    new.configured := false;
    return new;
  end if;

  new.secret := '';
  return new;
end;
$$;

revoke all on function public.sync_service_credential_secret() from public, anon, authenticated;
grant execute on function public.sync_service_credential_secret() to authenticated, service_role;

drop trigger if exists service_credentials_vault_figma on public.service_credentials;
create trigger service_credentials_vault_figma
  before insert or update on public.service_credentials
  for each row execute function public.sync_service_credential_secret();

-- Service role only. anon and authenticated must not be able to read the token.
create or replace function public.get_service_secret(service_name text)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  result text;
begin
  if service_name = 'figma' then
    select ds.decrypted_secret into result
    from vault.decrypted_secrets ds
    where ds.name = 'figma_access_token'
    order by ds.updated_at desc
    limit 1;
    return coalesce(result, '');
  end if;

  select sc.secret into result
  from public.service_credentials sc
  where sc.service = service_name;
  return coalesce(result, '');
end;
$$;

revoke all on function public.get_service_secret(text) from public, anon, authenticated;
grant execute on function public.get_service_secret(text) to service_role;

comment on function public.get_service_secret(text) is
  'Service-role read of a credential. Figma comes from Vault. Do not grant to anon or authenticated.';

notify pgrst, 'reload schema';
