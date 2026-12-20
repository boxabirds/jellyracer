import type { Rooms } from './room.ts'
import { roomCode, roomPath } from '../../src/net/protocol.ts'
export { RaceRoom } from './room.ts'

type Environment = {
  ASSETS: { fetch(request: Request): Promise<Response> }
  ROOMS?: Rooms
  ENVIRONMENT?: string
  APP_VERSION?: string
  BUILD_SHA?: string
  DEPLOYED_AT?: string
}

// Some static asset responses return the whole file for a Range request.
// Safari probes the first two bytes, and M4A indexes can be at the end.
async function music(request: Request, env: Environment) {
  const response = await env.ASSETS.fetch(request)
  if (response.status !== 200) return response
  const headers = new Headers(response.headers)
  headers.set('Accept-Ranges', 'bytes')
  const range = request.headers.get('Range')?.match(/^bytes=(\d*)-(\d*)$/)
  const tag = request.headers.get('If-Range')
  if (!range || request.method !== 'GET' || (tag && tag !== headers.get('ETag'))) {
    return new Response(response.body, { headers })
  }
  const bytes = headers.has('Content-Length') ? undefined : await response.arrayBuffer()
  const size = bytes?.byteLength ?? Number(headers.get('Content-Length'))
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
  const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1
  if (start > end) {
    headers.set('Content-Range', 'bytes */' + size)
    headers.delete('Content-Length')
    return new Response(null, { status: 416, headers })
  }
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`)
  headers.set('Content-Length', String(end - start + 1))
  const body =
    start === 0 && end === size - 1
      ? (bytes ?? response.body)
      : (bytes ?? (await response.arrayBuffer())).slice(start, end + 1)
  return new Response(body, { status: 206, headers })
}

export default {
  async fetch(request: Request, env: Environment): Promise<Response> {
    const url = new URL(request.url)
    if (url.protocol === 'http:' && env.ENVIRONMENT === 'production') {
      url.protocol = 'https:'
      return Response.redirect(url, 308)
    }
    // Serve the same game document without redirecting away from the code.
    if (roomPath(url.pathname) && (request.method === 'GET' || request.method === 'HEAD'))
      return env.ASSETS.fetch(new Request(new URL('/', url.origin), request))
    const room = /^\/api\/rooms\/([^/]+)$/.exec(url.pathname)
    if (room && roomCode.test(room[1]) && env.ROOMS) {
      if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
        return new Response('Open a WebSocket to race.', { status: 426 })
      const origin = request.headers.get('Origin') ?? ''
      const preview =
        env.ENVIRONMENT !== 'production' && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)
      if (!preview && origin !== url.origin) return new Response(null, { status: 403 })
      return env.ROOMS.get(env.ROOMS.idFromName(room[1].toLowerCase())).fetch(request)
    }
    if (url.pathname === '/api/health') {
      if (request.method !== 'GET' && request.method !== 'HEAD')
        return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
      const info = {
        status: 'ok',
        environment: env.ENVIRONMENT ?? 'local',
        version: env.APP_VERSION ?? 'dev',
        sha: env.BUILD_SHA ?? 'local',
        deployedAt: env.DEPLOYED_AT ?? null,
      }
      return new Response(request.method === 'HEAD' ? null : JSON.stringify(info), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      })
    }
    if (url.pathname.startsWith('/api/')) return Response.json({ error: 'Not found' }, { status: 404 })
    if (url.pathname.startsWith('/music/')) return music(request, env)
    return env.ASSETS.fetch(request)
  },
}
