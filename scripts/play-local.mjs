// Included as play.mjs beside web/ in the portable game package.
import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { extname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('./web/', import.meta.url))
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
}
// The local server has no room backend. Let the garage open an explicitly
// selected online race in a new tab. Solo play stays entirely offline.
const assets = new Map()
for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue
  const path = join(entry.parentPath, entry.name)
  const key = '/' + path.slice(root.length).split(sep).join('/')
  const data =
    key === '/index.html'
      ? Buffer.from(readFileSync(path, 'utf8').replace('<html ', '<html data-portable '))
      : readFileSync(path)
  assets.set(key, { data, type: mime[extname(path)] || 'application/octet-stream' })
}
const server = createServer((req, res) => {
  let key
  try {
    key = decodeURIComponent(req.url.split('?')[0])
  } catch {
    res.writeHead(400).end()
    return
  }
  const item = assets.get(key === '/' ? '/index.html' : key)
  if (!item || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404)
    res.end()
    return
  }
  // Media elements request parts of songs for seeking, including the
  // index near the end of some M4A recordings.
  const size = item.data.length
  const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/)
  let start = 0
  let end = size - 1
  if (range) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
    if (range[1] && range[2]) end = Math.min(end, Number(range[2]))
    if (start > end) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end()
      return
    }
  }
  res.writeHead(range ? 206 : 200, {
    'Content-Type': item.type,
    'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes',
    ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
    'Cache-Control': 'no-cache',
  })
  res.end(req.method === 'HEAD' ? undefined : item.data.subarray(start, end + 1))
})
let port = 5173
server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE' || port > 5199) throw error
  server.listen(++port, '127.0.0.1')
})
server.on('listening', () => {
  console.log(
    '\nOpen Jellyracer at http://127.0.0.1:' + port + '/\nPress Ctrl+C here to stop the game server.\n',
  )
})
server.listen(port, '127.0.0.1')
