-- Public branding icons. Not applied by the app deploy.
--
-- A dedicated public bucket keeps these files apart from figma-assets, which
-- is private and editor-scoped. Anyone with the object URL can download an
-- icon. Listing stays admin-only: a public bucket does not need a SELECT
-- policy for URL downloads, and a bucket-wide SELECT policy would let clients
-- list every object.
--
-- Bucket limits reject files over 512 KB and any type other than PNG, JPEG,
-- or WebP. SVG is rasterized to PNG in the browser before upload.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'branding',
  'branding',
  true,
  524288,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Admins need SELECT to replace or delete. Scope it to authenticated admins
-- so anonymous clients cannot list the bucket.
drop policy if exists "admins read branding icon files" on storage.objects;
create policy "admins read branding icon files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'branding'
    and (select public.is_admin())
  );

drop policy if exists "admins insert branding icon files" on storage.objects;
create policy "admins insert branding icon files"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'branding'
    and (select public.is_admin())
    and name like 'icon/%'
  );

drop policy if exists "admins update branding icon files" on storage.objects;
create policy "admins update branding icon files"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'branding'
    and (select public.is_admin())
  )
  with check (
    bucket_id = 'branding'
    and (select public.is_admin())
    and name like 'icon/%'
  );

drop policy if exists "admins delete branding icon files" on storage.objects;
create policy "admins delete branding icon files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'branding'
    and (select public.is_admin())
  );
