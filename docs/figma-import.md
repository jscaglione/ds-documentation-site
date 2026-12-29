# Figma import

Import Figma components, and later design tokens, as documentation pages. The admin pastes a Figma URL, reviews what was found, and publishes the pages they want.

Work lands on the long-lived branch `feature/figma-import`. Pull requests in the series target that branch, not `main`. This document is the plan those PRs follow.

## Product decisions

### Rate limits may be low

There is no design-system or Figma plan yet, so the token may sit on a low rate limit. Cache file JSON and make as few Figma calls as possible. The proxy does not retry a 429. It returns status 429 and copies `Retry-After` so the client can show the wait instead of hammering the API.

### Imported docs stay editable

Imported pages are normal editable docs. A re-sync must never silently overwrite edits. Show a diff and let an admin accept it.

### Drafts, then publish

Imports start as drafts. An admin can publish one component, or bulk-publish the drafts they select.

### Name collisions create a new page

When an imported component's name matches an existing page or component, create a new page with a number suffix: `Button 2`, `Button 3`, slug `button-2`. Never merge the import into the existing page.

### Design tokens

Import design tokens. Use the Figma Variables API where it is available (Enterprise only). Otherwise fall back to published and local styles in the file JSON.

## Shared parser

The URL parser accepts `figma.com` `/file/`, `/design/`, `/proto/`, and `/board/` links, including branch links (`/branch/:branchKey`). The file key sent to the REST API is the branch key when the URL is a branch. Node ids accept `1-2`, `1:2`, and percent-encoded forms, and come back as `1:2`.

The docs UI imports `src/app/lib/figma/parseFigmaUrl.ts`. Edge Function deploys only bundle `supabase/functions`, so `figma-proxy` imports an identical copy at `supabase/functions/_shared/parseFigmaUrl.ts` (and `figmaApiError.ts` beside it). Keep those copies the same.

## Planned pull requests

1. **Foundations** (this change). Vitest, the shared URL parser, 429/403/404 handling in `figma-proxy`, and a Test token button on `/admin`. No import UI yet.
2. **Schema and storage.** Migration `supabase/migrations/20261216000000_figma_import.sql`: `figma_sources`, `doc_components`, `doc_component_assets`, `figma_import_runs`, `design_tokens`, and a private `figma-assets` bucket. `ImportedComponentPage` is at `/components/:slug`. Numbered titles come from `nextAvailableComponent` in `src/app/lib/figma/componentName.ts` (`Button`, `Button 2`, slug `button-2`). Apply the migration by hand; the app does not push it.
3. **Discovery and preview UI.** Edge Function `figma-import` (`discover`, `preview`) lists published components, component sets, and color/text/effect styles, then previews draft titles. The Import button stays disabled until the next PR. Deploy `supabase/functions/figma-import/index.ts` together with `_shared/discover.ts`, `_shared/componentName.ts`, `_shared/figmaApiError.ts`, `_shared/parseFigmaUrl.ts`, and `_shared/util.ts`.
4. **Import, images, draft and publish.** `figma-import` action `import` writes draft `doc_components` and `design_tokens`, stores PNG thumbnails in `figma-assets`, and stops on HTTP 429 with the remaining node ids in `figma_import_runs.resume`. Publish one page, or many at `/components/drafts`. Migration `20261216010000_figma_import_resume.sql` adds that resume column. Apply it by hand.

Discarding drafts is `figma-import` action `discard`. It deletes only `status = 'draft'` components and tokens. Component deletes also remove `doc_component_assets` rows and the files in `figma-assets`. Published rows are not deleted. A `figma_sources` row is kept even after its drafts are gone, so the same file can be imported again. Migration `20261216020000_figma_import_run_link.sql` adds `import_run_id` so one import can be discarded together. Apply it before deploying the updated function.
5. **Re-sync and diff.** `figma-import` actions `resync-check` and `resync-apply` compare Figma-owned fields and, after approval, update props, variants, metadata, token values, and thumbnails. Page text in `content` is never written. Missing nodes are marked `removed` and kept. Migration `20261216030000_figma_resync.sql` adds `figma_snapshot`, `sync_status`, `removed_in_figma_at`, and `last_checked_at`. Apply it before deploying.
6. **Tokens on the docs pages.** Colors and Typography read `design_tokens`. Published rows are public. Editors also see drafts, marked Draft, and a Removed in Figma flag. Import and re-sync read style nodes in batches of 20 and store hex, text metrics, or effects on `value`. Discovery merges published `/styles` with the file's local styles. Gradient and image fills are flagged. A token saved with only a node id picks up its value on Check for updates, then Apply. The Variables API is still later.
7. **Proxy lockdown.** `figma-proxy` has `verify_jwt = true` and rejects anyone who is not an editor or admin. Public pages render stored thumbnails, or “No stored preview” when none exists. They do not export images. The Figma token is stored in Vault (`20261216040000_figma_token_vault.sql`, applied by hand). `figma-proxy` and `figma-import` allow `https://jamesscaglione.com` and the Vite dev and preview localhost origins. Storybook links on imported pages, webhooks, dev resources, and converting old `figma_blocks` are still later.
8. **Per-page embed previews.** `figma-proxy` action `preview` exports PNGs from `/v1/images/:fileKey` and caches them at `embeds/{fileKey}/{node}.png` in `figma-assets`. Editors trigger that on import, variant switch, and Refresh preview. Visitors only read the cached files. Apply `20261221000000_figma_embed_previews.sql` by hand so anon and authenticated readers can sign those `embeds/` objects. Then deploy `figma-proxy` with `_shared/embedPreview.ts`.

## Deploy

Edge Functions are deployed by hand. This series does not deploy them. Test token calls `figma-proxy` with `action: "me"` (`GET https://api.figma.com/v1/me`). That action exists only after `figma-proxy` is redeployed. Until then the button reports that the function is not deployed yet.
