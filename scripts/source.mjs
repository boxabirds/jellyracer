// Archive an explicit list of project inputs. Keep Cloudflare state, local
// configuration, the generated deployment and video intermediates out.
import { execFileSync } from 'node:child_process'
import { cpSync, copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const inputs = [
  'package.json',
  'package-lock.json',
  'index.html',
  'vite.config.ts',
  'tsconfig.json',
  'README.md',
  'LICENSE',
  'NOTICE.md',
  '.prettierrc.json',
  '.gitignore',
  'src',
  'public',
  'models',
  'music',
  'scripts',
  'docs',
  'tests',
  'worker/src',
  'worker/wrangler.toml',
  'replay/driver-0.json',
  'replay/driver-1.json',
]
const stage = mkdtempSync(join(tmpdir(), 'jellyracer-source-'))
const name = 'Jellyracer-source.zip'
const archive = resolve('captures', name)
try {
  for (const input of inputs) {
    cpSync(input, join(stage, 'Jellyracer', input), {
      recursive: true,
      filter: (path) => {
        const file = basename(path)
        return file === '.gitignore' || file === '.prettierrc.json' || !file.startsWith('.')
      },
    })
  }
  execFileSync('zip', ['-X', '-q', '-r', '-6', '-n', '.mp3:.m4a:.jpg:.mp4:.png', name, 'Jellyracer'], {
    cwd: stage,
  })
  execFileSync('unzip', ['-tq', name], { cwd: stage })
  mkdirSync('captures', { recursive: true })
  copyFileSync(join(stage, name), archive)
  console.log('Wrote', archive)
} finally {
  rmSync(stage, { recursive: true, force: true })
}
