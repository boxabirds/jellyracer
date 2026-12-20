import { cpSync } from 'node:fs'
import { basename } from 'node:path'
import { defineConfig } from 'vite'
export default defineConfig({
  plugins: [
    {
      name: 'exclude-finder-metadata',
      apply: 'build',
      writeBundle({ dir }) {
        if (!dir) return
        cpSync('public', dir, { recursive: true, filter: (path) => basename(path) !== '.DS_Store' })
      },
    },
  ],
  server: { proxy: { '/api/rooms/': { target: 'http://127.0.0.1:8787', ws: true } } },
  // Add-ons and the application must share the WebGPU build.
  resolve: { alias: [{ find: /^three$/, replacement: 'three/webgpu' }] },
  build: {
    copyPublicDir: false,
    target: 'es2023',
    // Keep the renderer cacheable when the simulation or artwork changes.
    rolldownOptions: {
      output: {
        assetFileNames: ({ names }) =>
          names.some((name) => /\.(mp3|m4a)$/i.test(name))
            ? 'music/[name]-[hash][extname]'
            : 'assets/[name]-[hash][extname]',
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'three-webgpu', test: /node_modules\/three\/build\/three\.webgpu/ },
            { name: 'three-core', test: /node_modules\/three\/build\/three\.core/ },
          ],
        },
      },
    },
    chunkSizeWarningLimit: 800,
  },
})
