import assert from 'node:assert/strict'
import { rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import test from 'node:test'
import { createServer, resolveConfig } from 'vite'
import { workDir } from '../scripts/work.mjs'

test('Development serves the game and keeps project staging files private', async (t) => {
  const dir = workDir('staging-test-')
  t.after(() => rmSync(dir, { recursive: true }))
  assert.equal(dirname(dir), resolve('.work'))
  const probe = join(dir, 'example.txt')
  writeFileSync(probe, 'staging test text')
  const server = await createServer({
    server: { host: '127.0.0.1', port: 0, hmr: false, open: false },
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  const defaults = await resolveConfig({ configFile: false, logLevel: 'silent' }, 'serve')
  for (const pattern of defaults.server.fs.deny)
    assert.ok(server.config.server.fs.deny.includes(pattern), pattern)
  await server.listen()
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  const home = await fetch(origin)
  assert.equal(home.status, 200)
  assert.match(await home.text(), /<title>Jellyracer<\/title>/)
  for (const url of ['/' + relative('.', probe), '/@fs/' + probe]) {
    const response = await fetch(origin + url)
    assert.equal(response.status, 403, url)
    assert.ok(!(await response.text()).includes('staging test text'))
  }
})
