import { cpSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { defineConfig } from 'vite'

const notices = { 'LICENSE.txt': 'LICENSE', 'NOTICE.txt': 'NOTICE.md' }

export default defineConfig({
  plugins: [
    {
      name: 'game-notices',
      configureServer(server) {
        for (const [fileName, path] of Object.entries(notices)) {
          server.middlewares.use('/' + fileName, (_request, response) => {
            response.setHeader('Content-Type', 'text/plain; charset=utf-8')
            response.end(readFileSync(path))
          })
        }
      },
      generateBundle() {
        for (const [fileName, path] of Object.entries(notices)) {
          this.emitFile({ type: 'asset', fileName, source: readFileSync(path) })
        }
      },
    },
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
