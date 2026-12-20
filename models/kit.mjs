// Sculta-Pipe authoring helpers. In the drawings X points right, H up, and
// L towards the back. Sculta is Z-up. GLB export converts to our X,H,L frame.
const n = (v) => +v.toFixed(6)
const vec = (p) => '(' + p.map(n).join(',') + ')'
const loop = (points) => '[' + points.map(vec).join(',') + ']'
const pos = ([x, h, l]) => [x, -l, h]

export function drawing() {
  const code = ['units("m")', 'smooth(52)']
  let index = 0
  const add = (id, shape) => {
    const name = id + '_' + index++
    code.push(name + ' = ' + shape)
  }
  const put = (shape, p, rot) => shape + (rot ? ' | rot' + vec(rot) : '') + ' | move' + vec(pos(p))
  function block(id, p, [w, h, d], r = 0, rot, segs = 3) {
    add(id, put('box' + vec([w, d, h]) + (r ? ' | bevel(all,' + n(r) + ',' + segs + ')' : ''), p, rot))
  }
  function egg(id, p, scale, rot, segs = 20, rings = 12) {
    const [w, h, d] = scale
    add(id, put(`sphere(1,segs=${segs},rings=${rings}) | scale${vec([w, d, h])}`, p, rot))
  }
  function roll(id, p, radius, width, axis = 'x', segs = 32) {
    add(id, put(`cyl(${n(radius)},${n(width)},axis=${axis},segs=${segs})`, p))
  }
  function ring(id, p, rad, tube, rot = [90, 0, 0], segs = 32, rings = 8) {
    add(id, put(`torus(${n(rad)},${n(tube)},segs=${segs},rings=${rings})`, p, rot))
  }
  function line(id, points, r) {
    add(id, `tube(${loop(points.map(pos))},r=${n(r)})`)
  }
  // Station at signed L with a contour of [x,h] pairs
  function loft(id, stations, ops = '') {
    const profiles = stations.map(([l, points]) => '(' + n(l) + ',' + loop(points) + ')')
    add(id, `loft([${profiles.join(',')}],exact=true) | rot(90,0,0)${ops}`)
  }
  const revolve = (id, points, rot = [0, 90, 0], segs = 48) =>
    add(id, `revolve(${loop(points)},segs=${segs}) | rot${vec(rot)}`)
  return { add, block, egg, roll, ring, line, loft, revolve, code: () => code.join('\n') }
}

// Mirror an open contour starting and ending on the centreline.
export const mirror = (a) =>
  a.concat(
    a
      .slice(1, -1)
      .reverse()
      .map(([x, h]) => [-x, h]),
  )
export const both = [-1, 1]
export const arc = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n))
// Subdivide the design stations with centripetal-scale cubic tangents.
export function curve(data, steps = 3) {
  const out = []
  for (let i = 0; i < data.length - 1; i++) {
    const a = data[Math.max(0, i - 1)],
      b = data[i],
      c = data[i + 1],
      d = data[Math.min(data.length - 1, i + 2)]
    for (let j = 0; j < steps; j++) {
      const t = j / steps,
        k = c[0] - b[0]
      out.push(
        b.map((v, s) => {
          const p = ((c[s] - a[s]) * k) / (c[0] - a[0]),
            q = ((d[s] - b[s]) * k) / (d[0] - b[0])
          return v + (c[s] - v) * t * t * (3 - 2 * t) + t * (1 - t) * (p * (1 - t) - q * t)
        }),
      )
    }
  }
  return [...out, data.at(-1)]
}
