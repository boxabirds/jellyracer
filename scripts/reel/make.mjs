// Render both compositions from a production build. With no separate URL
// provided, this starts a local preview and uses the two saved race traces.
import { preview } from 'vite'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { once } from 'node:events'
import { raceDirectory as race } from './cuts.mjs'

if (![0, 1].every((n) => existsSync(race + '/driver-' + n + '.json'))) {
  throw Error(
    'Record the two driver traces with COURSE=3 TRACE=1 LAP=1 OUT=' +
      race +
      ' node scripts/friends.mjs first. See docs/showreel.md.',
  )
}
const server = process.env.URL
  ? null
  : await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
const url = process.env.URL || 'http://127.0.0.1:' + server.httpServer.address().port
async function run(name, env = {}) {
  const job = spawn(process.execPath, ['scripts/reel/' + name + '.mjs'], {
    env: { ...process.env, URL: url, ...env },
    stdio: 'inherit',
  })
  const [code] = await once(job, 'close')
  if (code !== 0) throw Error(name + ' failed (' + code + ')')
}
try {
  for (const portrait of ['0', '1']) {
    await run('capture', { PORTRAIT: portrait })
    if (process.env.BOARD !== '1') await run('finish', { PORTRAIT: portrait })
  }
  if (process.env.BOARD !== '1' && !process.env.MASTER_ONLY) await run('verify')
} finally {
  await server?.close()
}
