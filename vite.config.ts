import { cpSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'

const notices = { 'LICENSE.txt': 'LICENSE', 'NOTICE.txt': 'NOTICE.md' }

// Vite doesn't apply Cloudflare's _headers to plain text during development or preview.
function serveNotices(server: ViteDevServer | PreviewServer, dir?: string) {
  const files = {
    ...notices,
    'three-LICENSE.txt': 'public/three-LICENSE.txt',
    'octicons-LICENSE.txt': 'public/octicons-LICENSE.txt',
  }
  for (const [fileName, path] of Object.entries(files)) {
    server.middlewares.use('/' + fileName, (_request, response) => {
      response.setHeader('Content-Type', 'text/plain; charset=utf-8')
      response.end(readFileSync(dir ? join(dir, fileName) : path))
    })
  }
}

export default defineConfig({
  plugins: [
    {
      name: 'game-notices',
      configureServer: serveNotices,
      configurePreviewServer(server) {
        serveNotices(server, server.config.build.outDir)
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
  server: {
    watch: { ignored: ['**/.work/**'] },
    // Vite compiles this list before configResolved. Keep its default
    // exclusions alongside local staging directories and Wrangler state.
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem,key,p12,pfx,cer,der}',
        '.npmrc',
        '.yarnrc.yml',
        '**/.git/**',
        '**/.work/**',
        '**/.wrangler/**',
        '.dev.vars',
        '.dev.vars.*',
      ],
    },
    proxy: { '/api/rooms/': { target: 'http://127.0.0.1:8787', ws: true } },
  },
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
