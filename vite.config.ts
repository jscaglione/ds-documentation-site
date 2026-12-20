import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'


// The Cloudflare deploy runs `npx vite build` and copies dist/ under
// /ds-documentation-site/. Writing Storybook into dist/storybook publishes it
// at /ds-documentation-site/storybook/ without a separate build command.
// DS_BUILDING_STORYBOOK stops Storybook's own Vite build from doing this again.
function bundleStorybook() {
  const skip = process.env.DS_BUILDING_STORYBOOK === '1'
  return {
    name: 'bundle-storybook',
    apply: 'build' as const,
    closeBundle() {
      if (skip) return
      const outDir = path.resolve(__dirname, 'dist/storybook')
      fs.rmSync(outDir, { recursive: true, force: true })
      const bin = path.resolve(__dirname, 'node_modules/storybook/bin/index.cjs')
      execFileSync(process.execPath, [bin, 'build', '--output-dir', outDir], {
        stdio: 'inherit',
        cwd: __dirname,
        env: {
          ...process.env,
          DS_BUILDING_STORYBOOK: '1',
          STORYBOOK_DISABLE_TELEMETRY: '1',
        },
      })
    },
  }
}

function figmaAssetResolver() {
  return {
    name: 'figma-asset-resolver',
    resolveId(id: string) {
      if (id.startsWith('figma:asset/')) {
        const filename = id.replace('figma:asset/', '')
        return path.resolve(__dirname, 'src/assets', filename)
      }
    },
  }
}

export default defineConfig({
  plugins: [
    figmaAssetResolver(),
    // The React and Tailwind plugins are both required for Make, even if
    // Tailwind is not being actively used – do not remove them
    react(),
    tailwindcss(),
    bundleStorybook(),
  ],
  resolve: {
    alias: {
      // Alias @ to the src directory
      '@': path.resolve(__dirname, './src'),
    },
  },

  // File types to support raw imports. Never add .css, .tsx, or .ts files to this.
  assetsInclude: ['**/*.svg', '**/*.csv'],
})
