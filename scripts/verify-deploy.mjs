import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { domain, release } from './release.mjs'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))

async function request(url, status = 200, timeout = 20000) {
  const result = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(timeout) })
  assert.equal(result.status, status, `${url} returned HTTP ${result.status}, expected ${status}`)
  return result
}

async function verifyEntry(origin, version, sha) {
  const health = await request(origin + '/api/health')
  assert.equal(health.headers.get('cache-control'), 'no-store')
  const info = await health.json()
  assert.equal(info.status, 'ok')
  assert.equal(info.environment, 'production')
  assert.equal(info.version, version)
  assert.equal(info.sha, sha, `Live build ${info.sha} differs from local build ${sha}`)
  for (const path of ['/009123', '/009-123']) {
    const invite = await request(origin + path)
    assert.ok(
      Buffer.from(await invite.arrayBuffer()).equals(readFileSync('dist/index.html')),
      `The invite at ${origin}${path} must open the same game build`,
    )
  }
}

async function verify(host) {
  const origin = 'https://' + host
  const { version, sha, files } = release()
  // During the first seconds of an upload the two public hostnames can
  // serve different versions. Require all entry checks to pass together.
  for (let attempt = 0; ; attempt++) {
    try {
      await verifyEntry(origin, version, sha)
      break
    } catch (error) {
      if (attempt >= 6 || error.name === 'TimeoutError') throw error
      console.warn(`${host} entry check failed. Retrying after ${attempt + 1}s. ${error.message}`)
      await delay((attempt + 1) * 1000)
    }
  }
  const redirect = await request('http://' + host + '/?verify=1', 308)
  assert.equal(redirect.headers.get('location'), origin + '/?verify=1')
  await redirect.body?.cancel()

  for (const file of files.filter((f) => /\.(mp3|m4a)$/i.test(f))) {
    const url = origin + file.slice('dist'.length)
    const range = await fetch(url, { headers: { Range: 'bytes=0-1' }, signal: AbortSignal.timeout(15000) })
    assert.equal(range.status, 206, 'Byte range unavailable for ' + url)
    const data = readFileSync(file)
    assert.equal(range.headers.get('content-range'), 'bytes 0-1/' + data.length)
    assert.ok(Buffer.from(await range.arrayBuffer()).equals(data.subarray(0, 2)))
  }

  for (let i = 0; i < files.length; i += 4) {
    await Promise.all(
      files.slice(i, i + 4).map(async (file) => {
        const url = origin + (file === 'dist/index.html' ? '/' : file.slice('dist'.length))
        // AbortSignal covers the full body. Leave time for the larger
        // songs when four downloads share the same link.
        const expected = readFileSync(file)
        const timeout = 20000 + Math.ceil(expected.length / 131072) * 1000
        try {
          const response = await request(url, 200, timeout)
          if (file.endsWith('.txt'))
            assert.match(response.headers.get('content-type') || '', /^text\/plain;\s*charset=utf-8$/i, url)
          const bytes = Buffer.from(await response.arrayBuffer())
          assert.ok(bytes.equals(expected), `${url} differs from ${file}`)
        } catch (error) {
          if (error.name === 'TimeoutError') throw new Error(`${url} timed out after ${timeout / 1000}s`)
          throw error
        }
      }),
    )
  }
  console.log(`Verified ${origin}/ · ${version} · ${sha} · HTTPS and all ${files.length} files`)
}

for (const host of [domain, 'jellyracer.julian-harris.workers.dev']) {
  try {
    await verify(host)
  } catch (error) {
    console.error(`Verification of https://${host}/ failed. ${error.cause?.message ?? error.message}`)
    process.exitCode = 1
  }
}
if (process.exitCode) console.error('Run npm run verify:deploy to retry without publishing again.')
