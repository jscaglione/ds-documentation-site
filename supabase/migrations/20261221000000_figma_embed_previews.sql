-- Public read for per-page Figma embed previews. Not applied by the app deploy.
--
-- Component thumbnails stay gated on a published doc_component_assets row.
-- Embed previews are written by figma-proxy under embeds/{fileKey}/{node}.png
-- and are documentation images, so visitors may read that prefix. Editors
-- already read every object in figma-assets. Uploads stay service-role only.
--
-- createSignedUrl and download both need SELECT. The prefix keeps draft
-- component files under {componentId}/ unreadable to visitors.

drop policy if exists "anyone reads figma embed preview files" on storage.objects;
create policy "anyone reads figma embed preview files"
  on storage.objects
  for select
  to anon, authenticated
  using (
    bucket_id = 'figma-assets'
    and name like 'embeds/%'
  );
