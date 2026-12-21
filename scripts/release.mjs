import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export const domain = 'jellyracer.away.software'

// Fingerprint the actual game files and Worker inputs, including their paths.
export function release() {
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version
  const files = readdirSync('dist', { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== '.DS_Store')
    .map((entry) => join(entry.parentPath, entry.name).replaceAll('\\', '/'))
    .sort()
  if (!files.includes('dist/index.html')) throw new Error('Run npm run build before checking a release')
  const hash = createHash('sha256')
  const worker = readdirSync('worker/src')
    .filter((f) => f.endsWith('.ts'))
    .sort()
    .map((f) => 'worker/src/' + f)
  for (const file of ['worker/wrangler.toml', ...worker, 'src/net/protocol.ts', ...files]) {
    hash.update(file).update('\0').update(readFileSync(file)).update('\0')
  }
  // Wrangler reads _headers as configuration. Hash it, but don't request it as a public asset.
  return {
    files: files.filter((file) => file !== 'dist/_headers'),
    version,
    sha: hash.digest('hex').slice(0, 16),
  }
}
