import type { ChangelogEntry } from "../types";

export const WEB_CHANGELOG: ChangelogEntry[] = [
  {
    version: "2.23.0",
    date: "Dec 30, 2026",
    tag: "minor",
    summary: "Admins can upload a custom branding icon, as well as choose a preset. The header, favicon, Settings, and setup wizard all use the uploaded image.",
    changes: [
      {
        type: "added",
        items: [
          "Settings and the setup wizard can upload a custom branding icon stored in a public branding Storage bucket. Admins can replace or remove the upload. Remove restores the previously chosen preset, or the default mark.",
          "PNG, JPEG, and WebP uploads are accepted up to 512 KB. SVG files are converted to PNG in the browser before they are stored. Images smaller than 64×64 pixels are rejected.",
          "The header shows an uploaded icon at the same height as the preset marks, keeps its aspect ratio, and caps the width so a wide logo cannot break the layout on a phone.",
          "The favicon is generated from the uploaded icon when the image can be drawn, and falls back to the preset favicon if the upload cannot be loaded.",
          "The upload control in Settings and the setup wizard shows the file restrictions: PNG, JPEG, WebP, or SVG converted to PNG; 512 KB; at least 64×64; 256×256 square recommended; 28px tall in the header, with wide logos capped at 96px wide.",
        ],
      },
      {
        type: "changed",
        items: [
          "Saved branding now stores icon as a preset or upload object. Existing preset names still load, and a failed upload falls back to the default mark.",
        ],
      },
    ],
  },
  {
    version: "2.22.0",
    date: "Dec 29, 2026",
    tag: "minor",
    summary: "Admins can set the design system name, icon, and version. The header shows that branding, and the sidebar footer shows the DS Docs app version.",
    changes: [
      {
        type: "added",
        items: [
          "Settings includes a branding section where admins set the design system name, pick an icon from the Lucide set the docs already use, and optionally set a design system version.",
          "The setup wizard saves the same name, icon, and version, so first-run setup and Settings share one branding record.",
          "Branding is stored in site settings under branding. Visitors can read it, and only admins can change it.",
          "The header, browser tab title, and favicon use the saved name and icon. When nothing is set or loading fails, the site keeps the current DS Docs name and default mark.",
          "The header version badge shows the design system version when one is set, with a leading v shown once. The badge stays hidden when no design system version is set.",
        ],
      },
      {
        type: "changed",
        items: [
          "The sidebar footer shows the fixed app name DS Docs, the app version from the changelog, and the Beta pill. Branding does not change that footer label.",
        ],
      },
      {
        type: "removed",
        items: [
          "The GitHub icon and link are gone from the top header and from the mobile docs menu.",
        ],
      },
    ],
  },
  {
    version: "2.21.3",
    date: "Dec 29, 2026",
    tag: "patch",
    summary: "Figma and Storybook embeds saved on added pages show again after those pages moved to title slugs.",
    changes: [
      {
        type: "fixed",
        items: [
          "Per-page Figma and Storybook blocks saved under /drafts/added-<id> or an earlier draft slug now appear on the page’s current title URL, including for signed-out visitors.",
          "An editor save rewrites those stored page keys onto the added page’s stable id. Blocks for pages that were deleted stay hidden.",
          "New embeds on added pages are stored under the stable page id, so a later draft rename cannot orphan them.",
        ],
      },
    ],
  },
  {
    version: "2.21.2",
    date: "Dec 29, 2026",
    tag: "patch",
    summary: "Editors can reorder the sidebar page tree, and added pages get title-based URLs.",
    changes: [
      {
        type: "fixed",
        items: [
          "Edit Mode shows move and drag controls on sidebar groups and pages, so editors can change the page-tree order.",
          "Saved group and page order is stored in doc_state edits and applied to the sidebar, previous and next links, landing-page links, and delete redirects.",
          "A page added in Edit Mode now uses a title slug under its group path, such as /components/filter-bar, instead of /drafts/added-<id>.",
          "Draft pages update that slug when renamed. Publishing freezes the URL. Older /drafts/added-<id> links and earlier draft slugs redirect to the current address.",
        ],
      },
    ],
  },
  {
    version: "2.21.1",
    date: "Dec 21, 2026",
    tag: "patch",
    summary: "Per-page Figma embeds export and cache PNG previews so pages no longer stop at “No stored preview”.",
    changes: [
      {
        type: "fixed",
        items: [
          "Importing a Figma node or component set on a docs page now exports PNG previews through figma-proxy and stores them in the figma-assets bucket.",
          "Editors can refresh a stored preview in Edit Mode. Switching to an uncached variant exports that variant on demand.",
          "Failed exports show the Figma error, including a 429 wait from Retry-After, instead of a silent empty preview.",
        ],
      },
      {
        type: "changed",
        items: [
          "Public and logged-out visitors still never call Figma or figma-proxy. They only read cached embed previews from Storage.",
        ],
      },
    ],
  },
  {
    version: "2.21.0",
    date: "Dec 20, 2026",
    tag: "minor",
    summary: "Admins can add, rename, reorder, hide, and delete top-level documentation sections.",
    changes: [
      {
        type: "added",
        items: [
          "Settings includes a Navigation tab for admins. Each top-level section shows its label, URL prefix, child page count, and whether it is visible.",
          "Admins can add a section from a Blank, Web, Mobile, Marketing, Data & Analytics, or Internal Tools scaffold. The URL slug is generated from the label and can be edited before save.",
          "Existing sections can be renamed, reordered, shown, hidden, or deleted. Deleting asks for confirmation and reports how many child pages the section contains. The last remaining visible section cannot be hidden or deleted.",
          "Each section has a short description, limited to 80 characters. Admins can edit it when adding or updating a section, and the saved text appears in the segment switcher and on the section landing page.",
          "Custom sections and their scaffolded pages render with the docs chrome: segment switcher, sidebar, breadcrumbs, previous and next links, table of contents, edit mode, and Component Search.",
          "In Edit Mode, a Blank or otherwise empty section shows Add page and Add group so editors can create the first nav group and pages. Those groups persist in doc_state and the empty-state actions return if every page is later removed.",
        ],
      },
      {
        type: "changed",
        items: [
          "Main navigation is stored in site settings under main_navigation. Visitors can read it, and only admins can change it. When the setting is missing, invalid, or Supabase is unavailable, the site keeps the built-in Web, Mobile, Marketing, Data & Analytics, and Internal Tools sections.",
          "Hidden sections and their pages stay out of the public segment switcher, sidebar, and Component Search.",
        ],
      },
    ],
  },
  {
    version: "2.20.0",
    date: "Dec 20, 2026",
    tag: "minor",
    summary: "New accounts wait for administrator approval before they can edit or open Settings.",
    changes: [
      {
        type: "added",
        items: [
          "A new signup starts as pending. The first account on a fresh site is still bootstrapped as an approved admin. Existing accounts stay approved so nobody already using the site is locked out.",
          "After sign-in, a pending account sees a Pending admin approval notice with Sign out. A rejected account sees Account access not approved. Public documentation stays readable.",
          "Settings → Users lists pending accounts at the top with Approve and Reject. Approving can assign viewer, editor, or admin, and defaults to viewer. Rejected accounts can be approved later.",
          "Edit mode, Settings, AI Assist, Figma Import, and the setup wizard stay unavailable until the account is approved. Privileged Edge Functions reject pending and rejected callers.",
        ],
      },
    ],
  },
  {
    version: "2.19.4",
    date: "Dec 20, 2026",
    tag: "patch",
    summary: "Version badges, last-updated dates, and overview stats now come from the changelog and the repo.",
    changes: [
      {
        type: "changed",
        items: [
          "The overview badge, top bar, and sidebar footer read the current version and date from the latest Web changelog entry instead of a hardcoded 2.6.0.",
          "Those badges, and the Changelog page, mark the current builds as Beta / pre-release while the project is in its primary build phase.",
          "Overview stats count documented Web components, foundation design tokens, and Storybook stories from the repo. Accessibility is labeled as a WCAG AA target.",
        ],
      },
    ],
  },
  {
    version: "2.19.3",
    date: "Dec 20, 2026",
    tag: "patch",
    summary: "TypeScript checking and GitHub Actions CI now run on every change to main.",
    changes: [
      {
        type: "added",
        items: [
          "The documentation app, tests, and Vite config are typechecked with tsc --noEmit. npm run typecheck reports type errors that the Vite build previously ignored.",
          "GitHub Actions runs on pushes to main and on pull requests targeting main. The workflow installs dependencies, typechecks, runs tests, builds the site, and confirms dist/storybook/index.json is valid JSON.",
        ],
      },
    ],
  },
  {
    version: "2.19.2",
    date: "Dec 20, 2026",
    tag: "patch",
    summary: "Package metadata now names this documentation site, and unused Figma Make scaffold code is gone.",
    changes: [
      {
        type: "changed",
        items: [
          "The npm package is named ds-documentation-site and uses a pre-release version while the project is still in its primary build phase.",
        ],
      },
      {
        type: "removed",
        items: [
          "Unused Figma Make shadcn/ui scaffold files under src/app/components/ui are gone. Documentation pages already use their own components, and tests and Storybook never imported those files.",
          "Unused Make-scaffold packages were removed, including Material UI, Emotion, Recharts, react-dnd, react-slick, Radix UI, and related helpers that nothing in the app, tests, or Storybook imported.",
        ],
      },
    ],
  },
  {
    version: "2.19.1",
    date: "Dec 20, 2026",
    tag: "patch",
    summary: "The phone sidebar stays closed until the menu button opens it.",
    changes: [
      {
        type: "fixed",
        items: [
          "On a phone-sized screen the documentation sidebar stays off-canvas on first load, so it no longer covers the page. The menu button opens the drawer, and the close button, backdrop, Escape key, and a navigation link all close it again.",
          "Sidebar layout now follows the same viewport width as the page styles, including after rotate and resize. If those readings disagree, the narrower layout wins so a tablet rail or desktop sidebar cannot sit on top of a phone page.",
        ],
      },
    ],
  },
  {
    version: "2.19.0",
    date: "Dec 20, 2026",
    tag: "minor",
    summary: "Optional AI Assist can draft documentation from OpenAI or Claude after an admin turns it on.",
    changes: [
      {
        type: "added",
        items: [
          "Settings includes an AI Assist section. An admin can enable the feature, choose OpenAI or Claude as the primary provider, pick a model, and save or remove provider keys. Keys stay on the server; the page shows only configured status.",
          "When AI Assist is enabled and the primary provider has a saved key, edit mode shows Generate with AI on documentation, component, draft, and imported pages. The dialog names the provider and model, lets the editor choose sections and extra instructions, and shows a preview before any field changes.",
          "Applying a preview never overwrites existing copy unless the editor chooses Replace. Empty or placeholder fields can be inserted directly. The ai-generate Edge Function reads the primary provider, model, and key on the server.",
        ],
      },
    ],
  },
  {
    version: "2.18.0",
    date: "Dec 20, 2026",
    tag: "minor",
    summary: "A first-run setup wizard names the workspace and seeds a blank or starter outline.",
    changes: [
      {
        type: "added",
        items: [
          "After an admin signs in, an empty workspace opens a setup wizard. The wizard asks for a blank slate or a starter scaffold, a design system name, a default theme, and whether to open Figma Import at the end. Finish writes those choices into the existing documentation store and opens Overview.",
          "A workspace that already has edits, added pages, hidden pages, or imported components is left alone. Editors, viewers, and signed-out readers never see the automatic wizard.",
          "Settings includes a Workspace setup card so an admin can run the wizard again. Re-running on a populated workspace shows a warning before the Web navigation outline is replaced.",
          "Starter scaffold can optionally add common component pages: Badge, Button, Card, Checkbox, Dialog, Input, Select, Tabs, Toggle, and Tooltip. The option starts off, stays unavailable for a blank slate, and the review step lists whichever choice was made.",
        ],
      },
      {
        type: "fixed",
        items: [
          "Search lists only pages that are still in the sidebar. After the starter scaffold or blank slate is applied, pages left out of that outline — including Icons and any sample components that were not opted in — no longer appear in search. The same filter applies to any page removed from the sidebar, and the result list updates as soon as setup finishes.",
        ],
      },
    ],
  },
  {
    version: "2.17.1",
    date: "Dec 19, 2026",
    tag: "patch",
    summary: "Removing the page you are viewing leaves that page instead of keeping it on screen.",
    changes: [
      {
        type: "fixed",
        items: [
          "Deleting the open page from the sidebar — a page added in edit mode, or a built-in page removed from the tree — opens the next remaining page in that section, then the previous one, then another page in the same design system. The browser Back button does not return to the deleted address.",
          "A direct visit to a deleted draft or a page removed from the sidebar no longer shows that page's old content. The site opens a remaining page instead. This applies on Web, Mobile, Marketing, Data & Analytics, and Internal Tools.",
        ],
      },
    ],
  },
  {
    version: "2.17.0",
    date: "Dec 18, 2026",
    tag: "minor",
    summary: "Search finds pages and imported components across every design system.",
    changes: [
      {
        type: "added",
        items: [
          "The search field in the top bar and the one in the phone menu list matching pages as you type. Arrow keys move through the list, Enter opens the result, and Escape closes it. Clicking outside closes it too. ⌘K focuses search on a Mac, and Ctrl+K does the same on Windows and Linux.",
          "Search covers Web, Mobile, Marketing, Data & Analytics, and Internal Tools. Renamed sidebar labels, renamed sections, edited page titles and descriptions, and pages added from the sidebar are included. A result from another design system switches to that system and opens the page.",
          "Imported Figma components match on their title, overview, and variant names. If Supabase is not connected, or nothing has been imported, search still lists the documentation pages. A query with no matches shows an empty state.",
        ],
      },
    ],
  },
  {
    version: "2.16.1",
    date: "Dec 18, 2026",
    tag: "patch",
    summary: "Renamed sidebar pages and sections show their new names in the breadcrumb trail.",
    changes: [
      {
        type: "fixed",
        items: [
          "The breadcrumb trail uses the same saved names as the sidebar. Renaming a page or its section updates the trail right away, on Web, Mobile, Marketing, Data & Analytics, and Internal Tools, and the name is still there after a reload.",
          "A page added from the sidebar includes its section and its new name in the trail. Previous and next links, and the section name in the phone header, use those same names.",
        ],
      },
    ],
  },
  {
    version: "2.16.0",
    date: "Dec 18, 2026",
    tag: "minor",
    summary: "Every documentation page can be edited in edit mode, including placeholders and drafts.",
    changes: [
      {
        type: "added",
        items: [
          "Placeholder pages — the web components still being written, and every Mobile, Marketing, Data & Analytics, and Internal Tools page — edit the title, description, and a documentation section. The key includes the route, so two systems never share a page. After the description or body changes, preview drops the Coming soon badge and the in-progress notice.",
          "A draft page edits the title (the same field as its sidebar label), the description, a section heading, and the body. Until that copy changes, preview keeps the empty-page notice.",
          "Button edits its accessibility notes, each prop description, section headings, and a usage callout. The live previews and code samples stay as they are.",
          "Overview, Installation, Theming, Colors, Typography, Spacing, Icons, and the other design-system homepages edit their remaining headings and prose.",
        ],
      },
      {
        type: "changed",
        items: [
          "Viewers stay read-only. Edit mode still turns on only for editors and admins. Editable text can be selected and saved while the caret is in the field, including inside a link.",
          "Changelog releases stay in source with the version they describe. The page title, description, and the empty-state sentence are editable. There is no Elevation, Motion, or Patterns page in the nav; those topics are not separate routes.",
        ],
      },
    ],
  },
  {
    version: "2.15.1",
    date: "Dec 18, 2026",
    tag: "patch",
    summary: "Imported component pages edit the title, overview, and usage notes in edit mode.",
    changes: [
      {
        type: "changed",
        items: [
          "An imported component page reads like the other docs: title, overview, and usage notes. The text boxes and Save text button stay off the page until Edit is on.",
          "In edit mode, an editor can change the title, overview, and usage notes in place. Leaving a field saves it. The page address stays the same, and other stored fields stay as they are.",
          "A blank title is not saved; the previous title stays. The drafts list picks up the new title without a reload. Viewers cannot edit.",
        ],
      },
    ],
  },
  {
    version: "2.15.0",
    date: "Dec 17, 2026",
    tag: "minor",
    summary: "A local Figma plugin exports components and styles to JSON, and Import can save that file without calling Figma.",
    changes: [
      {
        type: "added",
        items: [
          "figma-plugin/ loads in Figma Desktop from its manifest. It walks every page, lists component sets and components (variants stay under the set), and writes color, text, and effect values into a JSON file. The plugin does not call the Figma REST API.",
          "Import has a JSON export tab. Upload the file or paste it, choose components and styles, and save them as drafts. A name that already exists gets the next free title and slug. Editors and admins only. No thumbnail is downloaded.",
        ],
      },
    ],
  },
  {
    version: "2.14.4",
    date: "Dec 17, 2026",
    tag: "patch",
    summary: "Figma import reads the whole file in one request, so nested components are not missed.",
    changes: [
      {
        type: "fixed",
        items: [
          "Discover asks Figma for the full file once, then walks every layer. A frame, section, or group no longer hides the components inside it when that container comes back with an empty children list.",
          "Variants stay under their component set. Published names still win when the same component is also in the file, and a pasted link still imports the whole file.",
        ],
      },
    ],
  },
  {
    version: "2.14.3",
    date: "Dec 17, 2026",
    tag: "patch",
    summary: "Figma import finds local components, including ones nested inside frames.",
    changes: [
      {
        type: "fixed",
        items: [
          "Import discovers unpublished components and component sets in the file, and keeps published ones too. A file that already has a published component no longer hides the local ones.",
          "Components nested inside frames, sections, or groups are included. Variants stay under their component set and are not listed again on their own.",
          "Pasting a Figma link still imports the whole file. The node-id Figma adds to a copied link does not limit the search to that layer.",
        ],
      },
    ],
  },
  {
    version: "2.14.2",
    date: "Dec 16, 2026",
    tag: "patch",
    summary: "Borders are hairlines again, including inputs, buttons, and the theme control.",
    changes: [
      {
        type: "changed",
        items: [
          "--border is the hairline from before 2.14.0: 8% ink on the page, and the same mix in dark mode. Sidebar and top-bar edges use the 7% mix they had then. Inputs, search fields, outline buttons, chips, icon tiles, the theme choice, and paste fields use that hairline too.",
          "Inputs and search fields use --input-background, a gray well that is a step darker than the light page and a step above the dark page. Placeholder and typed text stay at least 4.5:1 on that fill. Outline and quiet buttons stay unfilled.",
          "--border-strong and --input are defined and follow the same hairline. A custom theme can point --border-strong at a stronger pair later. Focus rings stay on --ring.",
        ],
      },
    ],
  },
  {
    version: "2.14.0",
    date: "Dec 16, 2026",
    tag: "minor",
    summary: "The docs follow light or dark mode, and a choice in Settings or the sidebar is remembered in this browser.",
    changes: [
      {
        type: "added",
        items: [
          "Appearance in Settings, and the same control at the bottom of the docs sidebar: Light, Dark, or System. System is the default and follows the device, including when the device changes.",
          "The choice is stored in this browser. A small script in the page head applies it before the first paint, and scrollbars and form controls follow the same scheme.",
          "Color tokens are a light and a dark value behind the existing names (--background, --foreground, --primary, and the rest). A custom theme can override those values later.",
        ],
      },
    ],
  },
  {
    version: "2.13.0",
    date: "Dec 16, 2026",
    tag: "minor",
    summary: "The Figma token is stored in Vault, and the Figma functions only accept this site and local dev.",
    changes: [
      {
        type: "changed",
        items: [
          "Saving a Figma token in Settings writes it to Supabase Vault. The credentials row keeps the last four characters and no longer stores the token itself.",
          "figma-proxy and figma-import still read that token on the server. Test token still calls Figma and shows the handle and email.",
          "Those two functions accept https://jamesscaglione.com, plus localhost and 127.0.0.1 on the Vite dev port (5173) and preview port (4173). Other origins are refused.",
        ],
      },
    ],
  },
  {
    version: "2.12.1",
    date: "Dec 16, 2026",
    tag: "patch",
    summary: "A clean npm install matches the lockfile on npm 10, 11, and 12.",
    changes: [
      {
        type: "fixed",
        items: [
          "package-lock.json now records the optional platform packages for TypeScript 7.0.2, and the bundled dependencies of the Tailwind wasm build. npm ci succeeds without changing any previously resolved version.",
        ],
      },
    ],
  },
  {
    version: "2.12.0",
    date: "Dec 16, 2026",
    tag: "minor",
    summary: "Public pages no longer call Figma. Only editors and admins can use the proxy.",
    changes: [
      {
        type: "changed",
        items: [
          "Component previews use a stored thumbnail. When none is stored, the page shows “No stored preview” instead of exporting an image from Figma.",
          "figma-proxy now requires a signed-in editor or admin. Anonymous visitors get 401 and viewers get 403. The admin Test token button still works.",
        ],
      },
    ],
  },
  {
    version: "2.11.0",
    date: "Dec 16, 2026",
    tag: "minor",
    summary: "Figma style imports store the color, type, and effect values, and re-sync can fill tokens that were saved without them.",
    changes: [
      {
        type: "added",
        items: [
          "Import reads each style node and stores a hex, text metrics, or effects on the token. Gradient and image fills are flagged instead of dropped.",
          "Discovery includes local styles as well as published library styles.",
          "Check for updates flags a token whose stored value is missing or different. Apply writes that value and leaves page text alone.",
        ],
      },
    ],
  },
  {
    version: "2.10.0",
    date: "Dec 16, 2026",
    tag: "minor",
    summary: "Published Figma color, type, and effect styles show on the Colors and Typography pages.",
    changes: [
      {
        type: "added",
        items: [
          "Colors lists published color styles as swatches with the name, hex, and a click to copy.",
          "Typography lists published text styles with a live specimen, plus font, size, weight, and line height.",
          "Effect styles show on Colors when any are published.",
          "Editors also see draft tokens, marked Draft, and a Removed in Figma flag when a style is gone.",
        ],
      },
    ],
  },
  {
    version: "2.9.0",
    date: "Dec 15, 2026",
    tag: "minor",
    summary: "Editors can check Figma for changes and apply them without replacing page text.",
    changes: [
      {
        type: "added",
        items: [
          "Imported pages and the drafts list show In sync, Changes available, or Removed in Figma, plus the last check time.",
          "Check for updates works for one component, the selection on Drafts, or a whole Figma file. A diff lists what would change.",
          "Apply updates props, variants, metadata, and thumbnails. The page text is left as written. Published pages stay published.",
          "A component or token that disappeared in Figma is marked Removed in Figma and is not deleted.",
        ],
      },
    ],
  },
  {
    version: "2.8.0",
    date: "Dec 15, 2026",
    tag: "minor",
    summary: "Editors can throw away Figma import drafts, including their images and tokens.",
    changes: [
      {
        type: "added",
        items: [
          "A draft component page has Discard draft. The page and its stored thumbnails are deleted. Published pages are left alone.",
          "Drafts: select components and tokens, then discard them after a confirmation. Select all is still there next to Publish.",
          "The import report and each import group on Drafts can discard every draft from that import.",
        ],
      },
    ],
  },
  {
    version: "2.7.0",
    date: "Dec 15, 2026",
    tag: "minor",
    summary: "Figma import, in progress: discover a file, save drafts, and publish them.",
    changes: [
      {
        type: "added",
        items: [
          "Settings: Test token checks the saved Figma personal access token and shows the Figma handle and email, or the error.",
          "Imported components have their own page at /components/:slug. Visitors see it after it is published. Editors can open a draft, which is marked Draft.",
          "When an imported name is already used, the new page is titled Button 2 (slug button-2), then Button 3, and does not replace the existing page.",
          "Editors can discover components and styles from a Figma URL, import them as drafts, and store thumbnails. A rate limit stops the import so it can be continued.",
          "Imported prose can be edited on the page. Props, variants, and images stay tied to Figma and are not replaced when the text is saved.",
          "Editors can publish one imported page, or select drafts at /components/drafts and publish them together.",
        ],
      },
      {
        type: "changed",
        items: [
          "Figma rate limits now come back as 429 with Retry-After, and the request is not retried automatically.",
          "Figma 403 and 404 responses include a short explanation (token or file access, or file/node not found).",
        ],
      },
    ],
  },
  {
    version: "2.6.0",
    date: "Dec 15, 2026",
    tag: "minor",
    summary: "Storybook embeds follow a site-wide URL that only admins can change.",
    changes: [
      {
        type: "added",
        items: [
          "Settings: Storybook URL, stored for the whole site and editable only by admins.",
          "Embeds use that URL first, then VITE_STORYBOOK_URL, then localhost only while developing.",
          "When production has no Storybook URL, the story frame stays hidden and a short message is shown.",
        ],
      },
    ],
  },
  {
    version: "2.5.0",
    date: "Dec 10, 2026",
    tag: "minor",
    summary: "Account password reset: request a link from sign in, then choose a new password.",
    changes: [
      {
        type: "added",
        items: [
          "Sign in: Forgot password? link opens a page to request a reset email.",
          "Reset email: the link returns to /reset-password and does not reveal whether an account exists.",
          "Reset password: new password and confirmation. Expired or invalid links offer a way to request a new one.",
        ],
      },
    ],
  },
  {
    version: "2.4.0",
    date: "Jul 22, 2026",
    tag: "minor",
    summary: "Dialog improvements, new loading state for Button, and a Combobox component.",
    changes: [
      {
        type: "added",
        items: [
          "Combobox — searchable dropdown with async data support and keyboard navigation.",
          "Button: loading prop now sets aria-busy and aria-disabled automatically.",
          "Dialog: new controlled open prop with onOpenChange callback.",
          "Toast: support for promise-based toasts via toast.promise().",
        ],
      },
      {
        type: "changed",
        items: [
          "Slider: range mode now renders two thumb handles instead of a single fill.",
          "Select: dropdown width now matches trigger width by default.",
          "TableOfContents: scroll-spy threshold tightened from 50% to 30% viewport.",
        ],
      },
      {
        type: "fixed",
        items: [
          "Dialog: focus trap no longer leaks to elements behind the overlay on iOS Safari.",
          "Checkbox: indeterminate state now correctly resets on form reset.",
          "Avatar: fallback initials now truncate at two characters rather than overflowing.",
        ],
      },
    ],
  },
  {
    version: "2.3.1",
    date: "Jul 10, 2026",
    tag: "patch",
    summary: "Patch fixing three edge-case regressions from 2.3.0.",
    changes: [
      {
        type: "fixed",
        items: [
          "Tabs: keyboard arrow navigation no longer skips disabled tab panels.",
          "Input: suffix icon alignment off by 1px on Firefox — corrected.",
          "Tooltip: z-index now stacks correctly inside Dialog overlays.",
        ],
      },
    ],
  },
  {
    version: "2.3.0",
    date: "Jul 3, 2026",
    tag: "minor",
    summary: "Slider range mode, step labels, and foundational spacing token updates.",
    changes: [
      {
        type: "added",
        items: [
          "Slider: range mode with dual thumb handles.",
          "Slider: step labels rendered below the track.",
          "Progress: indeterminate animation variant.",
          "Spacing page added to Foundations documentation.",
        ],
      },
      {
        type: "changed",
        items: [
          "Spacing scale: steps 0.5–1.5 tightened to align with 4px base unit.",
          "Card: default padding increased from 16px to 20px.",
        ],
      },
    ],
  },
  {
    version: "2.2.0",
    date: "Jun 28, 2026",
    tag: "minor",
    summary: "Semantic surface token rename — a breaking change to align naming with W3C design token spec.",
    changes: [
      {
        type: "breaking",
        items: [
          "--surface renamed to --card. Update all references in your theme overrides.",
          "--surface-foreground renamed to --card-foreground.",
          "--subtle renamed to --muted; --subtle-foreground renamed to --muted-foreground.",
        ],
      },
      {
        type: "added",
        items: [
          "New --sidebar-* token family for sidebar-specific theming without affecting card surfaces.",
          "Colors foundation page with contrast table and full palette documentation.",
        ],
      },
      {
        type: "deprecated",
        items: [
          "ThemeProvider colorScheme prop — use the .dark class on html instead. Will be removed in v3.",
        ],
      },
    ],
  },
  {
    version: "2.1.2",
    date: "Jun 14, 2026",
    tag: "patch",
    summary: "Security and accessibility patch.",
    changes: [
      {
        type: "fixed",
        items: [
          "Avatar: image src is now validated against an allowlist to prevent XSS via data URIs.",
          "Button: focus-visible ring now meets 3:1 contrast in all variants.",
          "Select: screen reader now announces the selected option on change.",
        ],
      },
    ],
  },
  {
    version: "2.1.1",
    date: "Jun 6, 2026",
    tag: "patch",
    summary: "Minor visual refinements and a Dropdown keyboard regression fix.",
    changes: [
      {
        type: "fixed",
        items: [
          "Dropdown Menu: Escape key now correctly closes the menu when focus is inside a sub-menu.",
          "Badge: line-height normalised across all size variants.",
          "Input: label alignment corrected when prefix icon is present.",
        ],
      },
      {
        type: "changed",
        items: [
          "Border radius default tightened from 0.375rem to 0.25rem to match Swiss grid aesthetic.",
        ],
      },
    ],
  },
  {
    version: "2.1.0",
    date: "May 28, 2026",
    tag: "minor",
    summary: "Avatar component, icon documentation, and Typography foundation page.",
    changes: [
      {
        type: "added",
        items: [
          "Avatar component with image, initials fallback, and status dot.",
          "Icons foundation page with searchable grid and click-to-copy JSX.",
          "Typography foundation page with full type scale specimen.",
          "Plus Jakarta Sans now the default sans-serif family (was Inter).",
          "JetBrains Mono now the default mono family (was Fira Code).",
        ],
      },
      {
        type: "changed",
        items: [
          "Button: icon-only variant now enforces a square aspect ratio.",
          "Input: placeholder color now uses --muted-foreground for consistency.",
        ],
      },
    ],
  },
  {
    version: "2.0.0",
    date: "May 5, 2026",
    tag: "major",
    summary: "Major version. Tailwind v4, new token architecture, and full component rebuild.",
    changes: [
      {
        type: "breaking",
        items: [
          "Tailwind CSS upgraded to v4. The @tailwind directives are replaced with @import.",
          "All components rebuilt from scratch — no direct upgrade path from v1. See Migration guide.",
          "Component imports moved from @ds/ui/components/* to @ds/ui named exports.",
          "All color tokens now use CSS oklch() — raw hex overrides may produce unexpected results.",
        ],
      },
      {
        type: "added",
        items: [
          "Full semantic token system with --primary, --card, --muted, --border and matching .dark variants.",
          "Radix UI primitives now power Dialog, Dropdown, Tabs, Tooltip, Select, and Checkbox.",
          "New component: Accordion, Collapsible, NavigationMenu, RadioGroup.",
          "ThemeProvider with system, light, and dark modes.",
        ],
      },
      {
        type: "removed",
        items: [
          "v1 styled-components dependency removed entirely.",
          "Legacy theme.json config file — replaced by CSS custom properties.",
          "Button: solid and hollow variants removed; use variant='default' and variant='outline'.",
        ],
      },
    ],
  },
];
