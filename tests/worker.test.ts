import assert from 'node:assert/strict'
import test from 'node:test'
import worker from '../worker/src/index.ts'

const env = {
  ENVIRONMENT: 'production',
  APP_VERSION: '1.0.0',
  BUILD_SHA: 'test-build',
  DEPLOYED_AT: '2026-12-15T00:00:00Z',
  ASSETS: {
    async fetch(request: Request) {
      return new Response(request.url)
    },
  },
}
const origin = 'https://jellyracer.away.software'

test('a direct or dashed room link loads the game without stealing asset paths', async () => {
  for (const path of ['/001009', '/001-009', '/001-009/', '/001009/?test=1', '/AbC123', '/abc123/']) {
    const response = await worker.fetch(new Request(origin + path), env)
    assert.equal(response.status, 200)
    assert.equal(await response.text(), origin + '/')
  }
  for (const path of ['/assets', '/models', '/123-45', '/1234567', '/assets/music.js']) {
    const response = await worker.fetch(new Request(origin + path), env)
    assert.equal(await response.text(), origin + path)
  }
})

test('only same-origin WebSockets can reach a numeric room or an old link', async () => {
  const ROOMS = {
    idFromName: (id: string) => id,
    get: (id: unknown) => ({
      async fetch() {
        return new Response(String(id))
      },
    }),
  }
  const connect = (code: string, from = origin, upgrade = 'websocket') =>
    worker.fetch(
      new Request(origin + '/api/rooms/' + code, { headers: { Origin: from, Upgrade: upgrade } }),
      { ...env, ROOMS },
    )
  for (const code of ['001009', 'ABC123', 'aBe9'.repeat(8)]) {
    assert.equal(await (await connect(code)).text(), code.toLowerCase())
    assert.equal((await connect(code, 'https://example.org')).status, 403)
    assert.equal((await connect(code, origin, 'http')).status, 426)
  }
  for (const code of ['001-009', '1234567', 'a1!b2c', 'assets'])
    assert.equal((await connect(code)).status, 404)
})

test('Production entry points upgrade to HTTPS and preserve the requested path and query', async () => {
  for (const path of ['/?race=1', '/index.html', '/api/health']) {
    const request = new Request(origin.replace('https:', 'http:') + path)
    const response = await worker.fetch(request, env)
    assert.equal(response.status, 308)
    assert.equal(response.headers.get('location'), origin + path)
  }
})

test('Asset requests reach the built game and localhost still works over HTTP', async () => {
  for (const path of ['/', '/index.html', '/models/ramune.glb']) {
    const response = await worker.fetch(new Request(origin + path), env)
    assert.equal(response.status, 200)
    assert.equal(await response.text(), origin + path)
  }
  const local = new Request('http://127.0.0.1:8787/')
  const response = await worker.fetch(local, { ASSETS: env.ASSETS })
  assert.equal(response.status, 200)
  assert.equal(await response.text(), local.url)
})

test('Health checks expose the active build without cacheable or stale results', async () => {
  for (const method of ['GET', 'HEAD']) {
    const response = await worker.fetch(new Request(origin + '/api/health', { method }), env)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.headers.get('content-type'), 'application/json')
    if (method === 'HEAD') assert.equal(await response.text(), '')
    else {
      assert.deepEqual(await response.json(), {
        status: 'ok',
        environment: 'production',
        version: env.APP_VERSION,
        sha: env.BUILD_SHA,
        deployedAt: env.DEPLOYED_AT,
      })
    }
  }
})

test('Incorrect health methods and unrecognised API paths cannot return the game', async () => {
  const post = await worker.fetch(new Request(origin + '/api/health', { method: 'POST' }), env)
  assert.equal(post.status, 405)
  assert.equal(post.headers.get('allow'), 'GET, HEAD')
  const missing = await worker.fetch(new Request(origin + '/api/missing'), env)
  assert.equal(missing.status, 404)
  assert.deepEqual(await missing.json(), { error: 'Not found' })
})

test('Music supports opening probes, suffix reads, seeking and full playback on mobile', async () => {
  for (const withLength of [false, true]) {
    const ASSETS = {
      async fetch() {
        const headers = new Headers({ 'Content-Type': 'audio/mp4' })
        if (withLength) headers.set('Content-Length', '10')
        return new Response('0123456789', { headers })
      },
    }
    for (const [range, content, expected] of [
      ['0-1', '01', '0-1'],
      ['7-', '789', '7-9'],
      ['-4', '6789', '6-9'],
      ['5-500', '56789', '5-9'],
      ['0-', '0123456789', '0-9'],
    ]) {
      const req = new Request(origin + '/music/test.m4a', { headers: { Range: 'bytes=' + range } })
      const r = await worker.fetch(req, { ...env, ASSETS })
      assert.equal(r.status, 206)
      assert.equal(r.headers.get('content-range'), 'bytes ' + expected + '/10')
      assert.equal(r.headers.get('accept-ranges'), 'bytes')
      assert.equal(r.headers.get('content-length'), String(content.length))
      assert.equal(await r.text(), content)
    }
    const bad = new Request(origin + '/music/test.mp3', { headers: { Range: 'bytes=10-' } })
    assert.equal((await worker.fetch(bad, { ...env, ASSETS })).status, 416)
  }
})
