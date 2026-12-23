import { atlas, colours, key, type Chart, type MapView } from '../game/atlas.ts'
import { clamp, TAU, type XZ } from '../game/math.ts'
import { landscape } from './landscape.ts'
import { arcade } from '../game/mall.ts'
import { spire } from '../game/skyway.ts'

type Brush = CanvasRenderingContext2D
type Paint = string | CanvasGradient
type Region = { x: number; y: number; w: number; h: number }
type Target = Region & { id: number }
type Options = {
  width: number
  height: number
  view: MapView
  selected: number
  player?: XZ & { heading: number }
  friends?: (XZ & { name: string; colour: string })[]
  focus: boolean
  gate?: XZ
  compact?: boolean
  zoom?: Region
}
type CourseLine = {
  id: number
  line: Path2D
  bore: Path2D
  markers: { x: number; y: number; heading: number }[]
}
const ink = '#100c2b'
const face = '"Avenir Next",system-ui,sans-serif'
const pins = [
  [-240, 115, -40, 12],
  [-351, -299, -33, -15],
  [1108, 1528, 26, 16],
  [150, 1480, 18, -21],
  [arcade.west, arcade.north, -33, -24],
  [0, -1150, -33, -3],
  [-1415, 200, -14, 9],
  [2540, -101, 17, -14],
  [-1580, 1630, -27, 8],
]
const landmarks = [
  [-1024, 205, 'Meadow Run', 'mill'],
  [-1210, 1500, 'Fizzy Junction', 'rail'],
  [2124, 24, 'Alpine • 448 m', 'alps'],
  [spire.x, spire.z, 'Pearl Spire', 'spire'],
  [290, 957, 'Nova City', 'nova'],
  [915, 1417, 'Candyworks', 'candy'],
] as const
const streets = [
  [arcade.middle, (arcade.north + arcade.cross) / 2, 'Mochi Mall'],
  [-175, -266, 'Mint Station'],
  [-227, -121, 'Lantern Market'],
  [181, 5, 'Peach Heights'],
  [-150, 240, 'Sakura City'],
  [186, 361, 'Sugar Pier'],
] as const
const viewWidth = (g: Brush, text: string) => Math.ceil(g.measureText(text).width)

function pill(g: Brush, x: number, y: number, w: number, h: number, r: number, paint: Paint, edge?: string) {
  g.fillStyle = paint
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fill()
  if (edge) {
    g.strokeStyle = edge
    g.lineWidth = 1
    g.stroke()
  }
}
function path(g: Brush, shape: string, paint: Paint) {
  g.fillStyle = paint
  g.fill(new Path2D(shape))
}
function light(g: Brush, a: string, b: string) {
  const v = g.createLinearGradient(-15, -22, 15, 24)
  v.addColorStop(0, a)
  v.addColorStop(1, b)
  return v
}

// Small illustrated sights are deliberately screen-sized. They sit inside
// the districts, clear of the numbered symbols which act as course buttons.
function sight(g: Brush, kind: string, size: number) {
  g.save()
  g.scale(size, size)
  g.shadowColor = '#0d0a24ae'
  g.shadowBlur = 7
  g.shadowOffsetY = 3
  if (kind === 'rail') {
    for (const k of [-1, 1]) {
      path(g, 'M-7 11 L-17 24 H-12 L-4 11 Z M7 11 L17 24 H12 L4 11 Z', '#ffcf8b')
      pill(g, k * 9 - 5, -21, 10, 10, 5, '#ffa440')
    }
    pill(g, -15, -18, 30, 34, 9, light(g, '#ffbd49', '#e32b60'), '#ffebc2')
    pill(g, -12, -11, 24, 13, 4, light(g, '#23244c', '#5a83b2'))
    for (const k of [-1, 1]) pill(g, k * 8 - 3, 6, 6, 5, 3, '#fff7bc')
    pill(g, -6, -16, 12, 3, 1.5, '#fff8aa')
  } else if (kind === 'candy') {
    g.rotate(-0.36)
    for (const dir of [-1, 1]) {
      g.save()
      g.scale(dir, 1)
      path(g, 'M8 0 L26 -12 Q30 -14 29 -8 L27 0 30 9 Q29 14 25 12Z', light(g, '#ffe99e', '#f7904e'))
      g.restore()
    }
    g.shadowColor = 'transparent'
    pill(g, -16, -14, 32, 28, 14, light(g, '#ff86cb', '#fa3469'), '#fffbf9')
    for (let i = -1; i <= 1; i++) {
      g.save()
      g.translate(i * 7, 0)
      g.rotate(-0.28)
      pill(g, -1.7, i === 0 ? -13 : -10, 3.4, i === 0 ? 26 : 20, 1.7, '#fff7ff')
      g.restore()
    }
  } else if (kind === 'alps') {
    path(
      g,
      'M-31 15 L-16 -14 Q-13 -17 -11 -13 L3 12 L16 -10 Q18 -14 21 -10 L34 15Z',
      light(g, '#ace5ff', '#6189e9'),
    )
    path(g, 'M-22 17 L-3 -23 Q0 -29 3 -23 L23 17Z', light(g, '#cef5ff', '#6c7ee3'))
    g.shadowColor = 'transparent'
    path(g, 'M1 -22L23 17H6Z', '#5e69c4')
    path(g, 'M-11 -5L-3 -23Q0 -29 3 -23L12 -5 6 -9 1 -5 -5 -11Z', '#ffffff')
    pill(g, -29, 15, 60, 5, 3, '#b9f7ff')
  } else if (kind === 'spire') {
    pill(g, -3, -32, 6, 48, 3, '#ffbf75')
    path(g, 'M-12 22Q-6 5 -7 -10L7 -10Q6 5 12 22Z', light(g, '#a8efff', '#8385ea'))
    g.shadowColor = 'transparent'
    for (let i = 0; i < 3; i++) {
      g.save()
      g.translate(0, -10 + i * 10)
      g.rotate(-0.28)
      pill(g, -15 - i, -3, 30 + i * 2, 7, 4, light(g, '#ffe376', '#ff598d'), '#ffd783')
      g.restore()
    }
    pill(g, -6, -24, 12, 9, 5, '#ff617b', '#ffecac')
    pill(g, -13, 19, 26, 5, 3, '#a6faff')
  } else if (kind === 'mill') {
    path(g, 'M-11 19L-6 -6H6L12 19Z', '#ffdb8a')
    path(g, 'M-10 -4L-1 -16Q0 -17 1 -16L10 -4Z', '#fc626e')
    pill(g, -3, 8, 6, 11, 3, '#9a4161')
    pill(g, -19, 17, 38, 5, 3, '#9efa8a')
    g.translate(0, -5)
    g.rotate(-0.43)
    g.shadowBlur = 1
    g.shadowOffsetY = 1
    for (let i = 0; i < 4; i++) {
      g.rotate(Math.PI / 2)
      pill(g, -1, -23, 2, 23, 1, '#ffcf91')
      pill(g, -2, -24, 7, 17, 2, '#fffddd', '#ebe3bd')
    }
    pill(g, -4, -4, 8, 8, 4, '#fc6696', '#fff2b9')
  } else {
    for (const [x, y, c] of [
      [-22, -9, '#5cdfef'],
      [6, -18, '#ff87c7'],
      [-8, -28, '#c7a5ff'],
    ] as const) {
      pill(g, x, y, 16, 19 - y, 4, light(g, c, '#4a4fa5'), '#cebeff')
      g.shadowColor = 'transparent'
      pill(g, x + 7, y - 5, 2, 8, 1, '#ffffdf')
      for (let i = y + 5; i < 16; i += 5) pill(g, x + 3, i, 10, 1.6, 1, '#ffffffaf')
    }
    g.beginPath()
    g.ellipse(-2, 6, 27, 10, -0.27, 0, TAU)
    g.strokeStyle = '#ffabfd'
    g.lineWidth = 4
    g.stroke()
  }
  g.restore()
}

function flag(g: Brush, x: number, y: number, size: number) {
  g.save()
  g.translate(x, y)
  g.scale(size, size)
  g.strokeStyle = 'white'
  g.lineWidth = 2
  g.fillStyle = ink
  g.beginPath()
  g.arc(0, 0, 4, 0, TAU)
  g.fill()
  g.stroke()
  pill(g, -1.5, -23, 3, 21, 1.5, '#fff', ink)
  pill(g, -2, -24, 21, 14, 2, ink, '#fff')
  g.fillStyle = '#fff'
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) g.fillRect(i * 4.3, j * 4 - 23, 4.35, 4.05)
  g.restore()
}

function routeLine(c: Chart, view: MapView, w: number, h: number): CourseLine {
  const line = new Path2D(),
    bore = new Path2D(),
    markers = []
  const { scale: s } = view
  const gap = Math.min(5.2, s * 14)
  let x0 = 0,
    y0 = 0,
    last = 0
  for (const [i, p] of c.points.entries()) {
    const x = (p.x - view.x) * s + w / 2 + p.dx * gap
    const y = (p.z - view.z) * s + h / 2 + p.dz * gap
    if (i && p.bore !== c.points[i - 1].bore) (p.bore ? bore : line).moveTo(x0, y0)
    const path = p.bore ? bore : line
    if (i) path.lineTo(x, y)
    else path.moveTo(x, y)
    if ((p.s - last) * s > 78 && x >= 0 && x <= w && y >= 0 && y <= h) {
      markers.push({ x, y, heading: p.heading })
      last = p.s
    }
    x0 = x
    y0 = y
  }
  if (c.belts)
    for (const [i, p] of c.belts.outside.entries()) {
      const x = (p.x - view.x) * s + w / 2,
        y = (p.z - view.z) * s + h / 2
      if (!i) line.moveTo(x, y)
      else line.lineTo(x, y)
    }
  return { id: c.id, line, bore, markers }
}
function stroke(g: Brush, route: CourseLine, colour: string, width: number, dash: boolean) {
  g.strokeStyle = colour
  g.lineWidth = width
  g.stroke(route.line)
  if (dash) g.setLineDash([5, 5])
  g.stroke(route.bore)
  if (dash) g.setLineDash([])
}

export function paintChart(g: Brush, opts: Options) {
  const { view, width: w, height: h, selected, focus, compact, player } = opts
  const s = view.scale,
    small = Math.min(w, h) < 410
  const px = (x: number) => w / 2 + (x - view.x) * s,
    py = (z: number) => h / 2 + (z - view.z) * s
  const { routes } = atlas()
  g.save()
  g.lineJoin = 'round'
  g.lineCap = 'round'
  g.translate(px(0), py(0))
  g.scale(s, s)
  landscape(g, s)
  g.restore()
  g.save()
  const vignette = g.createRadialGradient(
    w * 0.5,
    h * 0.5,
    Math.min(w, h) * 0.31,
    w * 0.5,
    h * 0.5,
    Math.hypot(w, h) * 0.59,
  )
  vignette.addColorStop(0, '#110d2900')
  vignette.addColorStop(1, '#090620b5')
  g.fillStyle = vignette
  g.fillRect(0, 0, w, h)
  g.lineJoin = 'round'
  g.lineCap = 'round'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const lines = routes.map((c) => routeLine(c, view, w, h))
  const others = lines.filter((r) => r.id !== selected)
  const bold = lines[selected]
  const width = clamp(s * 16, small ? 2 : 3.1, 4.8)
  const stripe = width + (focus ? 2.7 : 1.6)
  for (const l of lines) stroke(g, l, '#0a0a24c9', width + 2.7, false)
  for (const l of others) stroke(g, l, colours[l.id] + (focus ? '8a' : 'fa'), width, true)
  g.shadowColor = colours[selected] + '95'
  g.shadowBlur = 7
  stroke(g, bold, ink, stripe + 2.8, false)
  g.shadowBlur = 0
  stroke(g, bold, colours[selected], stripe, true)
  if (focus || s > 0.27) stroke(g, bold, '#ffffff7d', stripe * 0.28, true)
  const belts = routes[selected].belts
  if (belts && s > 0.106) {
    for (const [points, colour] of [
      [belts.inside, typeof routes[selected].extra === 'number' ? '#ff9e2e' : '#ff549d'],
      [belts.outside, '#4effe2'],
    ] as const) {
      g.beginPath()
      for (const p of points) g.lineTo(px(p.x), py(p.z))
      g.lineWidth = Math.min(stripe, s * 26)
      g.strokeStyle = colour
      g.stroke()
    }
  }
  for (const { x, y, heading } of bold.markers) {
    g.save()
    g.translate(x, y)
    g.rotate(heading)
    const k = Math.min(1.12, stripe * 0.17)
    g.scale(k, k)
    path(g, 'M 0 -9 L 8 6 L 0 4 L -8 6 Z', ink)
    path(g, 'M 0 -6 L 5 4 L 0 2 L -5 4 Z', '#fff')
    g.restore()
  }
  const targets: Target[] = []
  const taken: Region[] = [
    ...(opts.zoom ? [opts.zoom] : []),
    { x: w - 24, y: 30, w: 35, h: 51 },
    { x: 39, y: h - 12, w: 78, h: 25 },
  ]
  const free = (b: Region) =>
    b.x - b.w / 2 > 3 &&
    b.x + b.w / 2 < w - 3 &&
    b.y - b.h / 2 > 3 &&
    b.y + b.h / 2 < h - 3 &&
    !taken.some((r) => 2 * Math.abs(b.x - r.x) < b.w + r.w + 6 && 2 * Math.abs(b.y - r.y) < b.h + r.h + 6)
  if (player) {
    const x = px(player.x),
      y = py(player.z)
    taken.push({ x, y, w: 26, h: 26 })
  }
  for (const p of opts.friends ?? []) taken.push({ x: px(p.x), y: py(p.z), w: 14, h: 14 })
  const start = routes[selected].grid
  const fx = px(start.x),
    fy = py(start.z)
  if (!player || Math.hypot(fx - px(player.x), fy - py(player.z)) > 23) {
    flag(g, fx, fy, small ? 0.7 : 1)
    taken.push({ x: fx + 6, y: fy - 8, w: 20, h: 26 })
  }
  if (opts.gate) {
    const x = px(opts.gate.x),
      y = py(opts.gate.z)
    pill(g, x - 7, y - 7, 14, 14, 7, '#ff438b', '#fff')
    taken.push({ x, y, w: 18, h: 18 })
  }
  if (!compact) {
    const size = small ? 20 : 26
    for (const { id, colour } of [routes[selected], ...routes.filter((c) => c.id !== selected)]) {
      const [a, b, dx, dy] = pins[id]
      const ax = px(a),
        ay = py(b)
      if (ax < -size || ax > w + size || ay < -size || ay > h + size) continue
      const f = small ? 0.65 : 1
      for (const [ox, oy] of [
        [dx, dy],
        [0, 0],
        [dx * 1.4, dy * 1.4],
        [-dx, -dy],
        [0, 37],
        [0, -37],
        [39, 0],
        [-39, 0],
        // The compass and zoom buttons can fill the entire east margin
        // on a short phone in landscape. Bring the pin inside its route.
        [-61, -22],
        [-61, 22],
        [61, -22],
        [61, 22],
        ...[54, -54, 92, -92, 130, -130].flatMap((x) => [0, -48, 48, -88, 88].map((y) => [x, y])),
      ]) {
        const x = clamp(ax + ox * f, size / 2 + 4, w - size / 2 - 4),
          y = clamp(ay + oy * f, size / 2 + 4, h - size / 2 - 4)
        const box = { x, y, w: size, h: size }
        if (!free(box)) continue
        taken.push(box)
        targets.push({ ...box, id })
        g.beginPath()
        g.moveTo(ax, ay)
        g.lineTo(x, y)
        g.lineWidth = 3
        g.strokeStyle = ink
        g.stroke()
        g.lineWidth = 1.4
        g.strokeStyle = colour
        g.stroke()
        const r = size / 2
        pill(g, x - r - 2, y - r - 2, size + 4, size + 4, r + 2, ink, id === selected ? 'white' : undefined)
        pill(g, x - r, y - r, size, size, r, colour)
        g.fillStyle = ink
        g.font = '900 ' + (small ? 10 : 12) + 'px ' + face
        g.fillText(key(id), x, y + 0.7)
        break
      }
    }
  }

  // Give named drivers priority over landmarks, while keeping every
  // course button tappable. Fan out the labels at a shared starting grid.
  for (const p of opts.friends ?? []) {
    const x = px(p.x),
      y = py(p.z)
    if (x < 0 || y < 0 || x > w || y > h) continue
    g.font = '900 ' + (small ? 11 : 13) + 'px ' + face
    const width = Math.min(viewWidth(g, p.name) + 16, small ? 100 : 146)
    for (const [dx, dy] of [
      [0, -32],
      [0, 32],
      [1, 0],
      [-1, 0],
      [1, -35],
      [-1, -35],
      [1, 35],
      [-1, 35],
      [0, -65],
      [0, 65],
    ]) {
      const cx = clamp(x + dx * (width / 2 + 24), width / 2 + 5, w - width / 2 - 5)
      const cy = y + dy
      const box = { x: cx, y: cy, w: width, h: 22 }
      if (!free(box)) continue
      taken.push(box)
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(cx, cy)
      g.strokeStyle = ink
      g.lineWidth = 4
      g.stroke()
      g.strokeStyle = p.colour
      g.lineWidth = 2
      g.stroke()
      pill(g, cx - width / 2, cy - 11, width, 22, 11, ink, p.colour)
      g.fillStyle = '#fff'
      g.fillText(p.name, cx, cy + 0.5, width - 12)
      break
    }
    pill(g, x - 6, y - 6, 12, 12, 6, p.colour, '#fff')
  }

  function label(x: number, z: number, text: string, sightName?: string) {
    let cx = px(x),
      cy = py(z)
    if (cx < 0 || cy < 0 || cx > w || cy > h) return
    const font = small ? 10 : 12
    g.font = '800 ' + font + 'px ' + face
    const tw = viewWidth(g, text) + 15,
      th = font + 8
    const art = sightName && s > 0.078 ? (small ? 0.5 : 0.88) : 0
    // The spire and the quay are neighbours. Keep the tower's illustration
    // on the far side of the spiral so it cannot cover the mall circuit.
    const spireLabel = sightName === 'spire'
    if (spireLabel) {
      cx += tw / 2 + 14 + s * spire.x
      cy -= 17 + art * 52
    }
    let y = cy + art * 32
    let b = { x: cx, y: y - art * 23, w: tw, h: th + art * 50 }
    if (!free(b) && sightName) {
      // A narrow overview leaves room in the water above and below.
      const offsets = art ? [-35, 32, -56, 58, -75, 78] : [-17, 17, -27, 27]
      for (const dy of offsets) {
        const alt = { ...b, x: clamp(cx, tw / 2 + 7, w - tw / 2 - 7), y: b.y + dy }
        if (!free(alt)) continue
        cx = alt.x
        cy += dy
        y += dy
        b = alt
        break
      }
    }
    if (!free(b)) return
    taken.push(b)
    if (spireLabel) {
      g.beginPath()
      g.moveTo(px(spire.x * 2), py(spire.z))
      g.lineTo(cx - tw / 2 + 4, y)
      g.lineWidth = 3
      g.strokeStyle = ink
      g.stroke()
      g.lineWidth = 1.4
      g.strokeStyle = '#ffd398'
      g.stroke()
    }
    if (art && sightName) {
      g.save()
      g.translate(cx, cy - art * 6)
      sight(g, sightName, art)
      g.restore()
    }
    pill(g, cx - tw / 2, y - th / 2, tw, th, th / 2, '#0d1038db', '#c8eaff48')
    g.fillStyle = '#fafaff'
    g.fillText(text, cx, y + 0.5)
  }
  for (const [x, z, name, kind] of landmarks) label(x, z, name, kind)
  if (s > 0.34) for (const [x, z, name] of streets) label(x, z, name)
  else label(-103, 473, 'Sakura City')
  if (player) {
    g.save()
    g.translate(px(player.x), py(player.z))
    g.rotate(player.heading)
    g.shadowColor = ink
    g.shadowBlur = 9
    path(g, 'M0 -17L13 13L0 8L-13 13Z', ink)
    path(g, 'M0 -14L10 10L0 6L-10 10Z', 'white')
    path(g, 'M0 -9L6 7L0 4L-6 7Z', '#15c8de')
    g.restore()
  }
  g.restore()
  return { targets, lines }
}

export function pickCourse(
  g: Brush,
  chart: ReturnType<typeof paintChart>,
  x: number,
  y: number,
  selected: number,
) {
  // Path2D hit coordinates are in CSS pixels, independent of display density.
  const badge = chart.targets
    .filter((r) => Math.hypot(x - r.x, y - r.y) < Math.max(20, r.w * 0.8))
    .sort((a, b) => Math.hypot(x - a.x, y - a.y) - Math.hypot(x - b.x, y - b.y))[0]
  if (badge) return badge.id
  g.save()
  g.resetTransform()
  const hits = []
  for (const r of chart.lines) {
    for (const width of [5, 12, 22]) {
      g.lineWidth = width
      if (g.isPointInStroke(r.line, x, y) || g.isPointInStroke(r.bore, x, y)) {
        hits.push({ id: r.id, width })
        break
      }
    }
  }
  g.restore()
  hits.sort((a, b) => a.width - b.width || +(a.id === selected) - +(b.id === selected))
  return hits[0]?.id
}
