import { firstView } from './scripts/first-view'
import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'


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
    firstView(),
    figmaAssetResolver(),
    // The React and Tailwind plugins are both required for Make, even if
    // Tailwind is not being actively used â€“ do not remove them
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      // Alias @ to the src directory
      '@': path.resolve(__dirname, './src'),
      // Shared card contract + renderers (see packages/)
      '@stash/card-spec': path.resolve(__dirname, './packages/card-spec/src/index.ts'),
      '@stash/card-core': path.resolve(__dirname, './packages/card-core/src/index.ts'),
      '@stash/card-react': path.resolve(__dirname, './packages/card-react/src/index.ts'),
      '@stash/card-canvas': path.resolve(__dirname, './packages/card-canvas/src/index.ts'),
      '@stash/meeting-spec': path.resolve(__dirname, './packages/meeting-spec/src/index.ts'),
    },
  },

  // File types to support raw imports. Never add .css, .tsx, or .ts files to this.
  assetsInclude: ['**/*.svg', '**/*.csv'],
})
