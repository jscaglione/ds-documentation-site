# Export for docs

A local Figma Desktop plugin that writes components and styles to a JSON file. It uses the Plugin API inside the file you have open. It does not call the Figma REST API, so it does not spend the Starter plan monthly quota.

The docs site reads that file from **Import → JSON export**. No Edge Function deploy and no database migration are required for this path.

## Load the plugin

1. Open the design-system library in **Figma Desktop** (the plugin does not run in the browser).
2. Go to **Plugins → Development → Import plugin from manifest…**
3. Choose `figma-plugin/manifest.json` in this repo.
4. Open the same library file, then run **Plugins → Development → Export for docs**.

Figma remembers the manifest. The next time, run it from **Plugins → Development → Export for docs**. There is no build step.

## Export

The plugin lists local components, component sets, and color, text, and effect styles. Variants stay under their component set.

- **Copy JSON** puts the export on the clipboard. If the Figma window blocks clipboard access, the button falls back to a text selection copy.
- **Download JSON** saves `<file name>-figma-export.json`.
- **Rescan** reads the file again after you edit it.

## Import into the docs site

1. Sign in as an editor or admin.
2. Choose **Import** in the top bar.
3. Open the **JSON export** tab.
4. Upload the `.json` file or paste it, then review the list.
5. Import the selection. Pages and tokens are saved as drafts. Nothing is published, and Figma is not contacted.

If Figma has no file key (an unsaved file), the drafts are still saved. They are not linked to a Figma file, so importing that export again creates new drafts instead of skipping ones already stored. A saved file includes `fileKey`, and a later import of the same file skips components and tokens that are already stored for it.
