import { random, TAU } from '../game/math.ts'
import { plazas } from '../game/places.ts'
import { railroadTrack, stationEntry, stationExit } from '../game/skyway.ts'
import { yard } from '../game/railroad.ts'
import { bankZ } from '../game/valley.ts'
import { approaches } from '../game/world.ts'
import { arcade } from '../game/mall.ts'
import { factory, discharge, feed } from '../game/candy.ts'

type Brush = CanvasRenderingContext2D
type Paint = string | CanvasGradient
function fill(g: Brush, p: Path2D, ink: Paint) {
  g.fillStyle = ink
  g.fill(p)
}
function stroke(g: Brush, p: Path2D, ink: Paint, width: number) {
  g.lineWidth = width
  g.strokeStyle = ink
  g.stroke(p)
}
function rect(x: number, z: number, w: number, h: number, r: number) {
  const p = new Path2D()
  p.roundRect(x, z, w, h, r)
  return p
}
function gradient(g: Brush, y: number, y2: number, a: string, b: string) {
  const shade = g.createLinearGradient(0, y, 0, y2)
  shade.addColorStop(0, a)
  shade.addColorStop(1, b)
  return shade
}
function oval(g: Brush, x: number, z: number, w: number, h: number, colour: Paint) {
  g.fillStyle = colour
  g.beginPath()
  g.ellipse(x, z, w, h, 0, 0, TAU)
  g.fill()
}
function island(g: Brush, path: Path2D, ink: Paint, edge: string) {
  stroke(g, path, '#4bceff12', 122)
  stroke(g, path, '#60eaff1a', 66)
  stroke(g, path, '#126199', 27)
  stroke(g, path, '#111738', 15)
  fill(g, path, ink)
  stroke(g, path, edge, 5)
}

// Relief is decorative. The two river banks match the coordinates of
// the bridges in the game, and the street blocks use the 120 m city grid.
function countryside(east: boolean) {
  const frame = east ? approaches.alpine : approaches.country
  const coast = new Path2D()
  const x0 = east ? -470 : -460,
    x1 = east ? 520 : 456
  for (let x = x0; x <= x1; x += 10) {
    const p = frame.point(x, bankZ(x))
    coast.lineTo(p.x, p.z)
  }
  if (east) {
    coast.bezierCurveTo(651, 527, 597, 931, 741, 1030)
    coast.bezierCurveTo(926, 1120, 1111, 1083, 1235, 1316)
    coast.bezierCurveTo(1346, 1606, 1595, 1609, 1760, 1570)
    coast.bezierCurveTo(1970, 1550, 2100, 1200, 2160, 1000)
    coast.bezierCurveTo(2330, 874, 2650, 625, 2850, 160)
    coast.bezierCurveTo(3160, -476, 2660, -772, 2190, -1240)
    coast.bezierCurveTo(1990, -1490, 1210, -1625, 952, -1167)
    coast.bezierCurveTo(600, -1221, 554, -740, frame.point(x0, bankZ(x0)).x, -530)
  } else {
    coast.bezierCurveTo(-525, -454, -745, -705, -953, -689)
    coast.bezierCurveTo(-1220, -784, -1600, -728, -1750, -313)
    coast.bezierCurveTo(-1935, 50, -1720, 755, -1350, 851)
    coast.bezierCurveTo(-1200, 953, -830, 1105, -616, 740)
    coast.quadraticCurveTo(-529, 711, -525, 640)
  }
  coast.closePath()
  return coast
}
const summit = countryside(true),
  pasture = countryside(false)
const downtown = new Path2D(
  `M-375 395V${arcade.back + 18}q0 -18 18 -18H${arcade.right - 20}q18 0 18 18V-453q0 18 18 18H335q40 0 40 40V395q0 40 -40 40H-335q-40 0 -40 -40Z`,
)
const spire = new Path2D(
  'M-395 -623Q-360 -959 -411 -1230Q-431 -1582 87 -1680Q435 -1700 437 -1310L427 -652Q402 -536 290 -535L-272 -540Q-398 -535 -395 -623Z',
)
const nova = new Path2D(
  'M-396 649Q-395 550 -294 550L404 539Q565 548 561 821L581 1480Q575 1615 313 1654L-199 1632Q-374 1620 -392 1414Z',
)

function buildings(
  g: Brush,
  shape: Path2D,
  x1: number,
  x2: number,
  z1: number,
  z2: number,
  step: number,
  city = false,
) {
  const rng = random(143)
  const paint = ['#474260', '#493e70', '#4b4f7e', '#363869', '#664579', '#514e8b', '#385478']
  const strips = ['#c385f9', '#7bcdff', '#ff96d7', '#f9c08d']
  g.save()
  g.clip(shape)
  for (let z = z1; z < z2; z += step) {
    for (let x = x1; x < x2; x += step) {
      const d = city ? 11 : 6
      const tile = rect(x + d, z + d, step - 2 * d, step - 2 * d, city ? 9 : 6)
      fill(g, tile, paint[Math.floor(rng() * paint.length)])
      stroke(g, tile, '#acb8fc59', city ? 2.4 : 1.4)
      const n = city ? 3 : 2
      const span = (step - 2 * d - 9) / n
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const x0 = x + d + 6 + i * span,
            z0 = z + d + 5 + j * span
          const w = span * (0.59 + 0.32 * rng())
          const h = span * (0.62 + 0.25 * rng())
          const bright = rng() > 0.77
          const c = strips[Math.floor(rng() * strips.length)]
          fill(g, rect(x0 - 1, z0 + 4, w + 2, h, 3), '#160f3954')
          fill(g, rect(x0, z0, w, h, 4), bright ? c + '83' : '#a6a4ed3d')
          g.fillStyle = bright ? c : '#cdc5ee60'
          g.fillRect(x0 + 3, z0 + 1, w - 6, 2.7)
        }
    }
  }
  g.restore()
}

function forest(g: Brush, land: Path2D, east: boolean) {
  const rng = random(east ? 416 : 1187)
  const tint = east ? ['#5aa5ab', '#529495', '#47819a'] : ['#2ca88e', '#85ce83', '#2d918a', '#55b395']
  g.save()
  g.clip(land)
  for (let i = 0; i < 155; i++) {
    const x = east ? 565 + rng() * 1550 : -580 - rng() * 1220
    const z = east ? -1310 + rng() * 2600 : -690 + rng() * 1680
    const r = 44 + rng() * 139
    oval(g, x, z, r, r * 0.91, tint[i % tint.length] + '28')
    for (let j = 0; j < 7; j++) {
      const tx = x + (rng() - 0.5) * r * 1.69
      const tz = z + (rng() - 0.5) * r * 1.75
      const k = 6 + rng() * 10
      oval(g, tx, tz + 4, k, k * 1.02, '#1014335d')
      oval(g, tx, tz, k * 0.91, k, tint[j % tint.length] + 'af')
      oval(g, tx - k * 0.26, tz - 0.48 * k, k * 0.47, k * 0.31, '#c4e7d34d')
    }
  }
  if (!east) {
    // Terraced fields, broken up by the hedges between them.
    for (const [x, z, a] of [
      [-1340, 165, -0.25],
      [-960, 592, 0.28],
      [-930, -290, -0.6],
      [-1450, -153, 0.3],
    ]) {
      g.save()
      g.translate(x, z)
      g.rotate(a)
      for (let i = 0; i < 8; i++) fill(g, rect(i * 15, -76, 12, 128, 6), i % 2 ? '#c4d35761' : '#a2f8a453')
      g.restore()
    }
  }
  g.restore()
}

function snow(g: Brush) {
  g.save()
  g.clip(summit)
  for (const [x, z, w, h] of [
    [2300, -90, 680, 800],
    [1590, -1030, 730, 580],
    [1570, 1030, 611, 648],
  ]) {
    const layers = ['#2f5979', '#40699b', '#5a7fb1', '#86a2d9', '#a2c3de', '#d8e5fb']
    for (let l = 0; l < layers.length; l++) {
      const p = new Path2D()
      for (let k = 0; k < 130; k++) {
        const a = (k * TAU) / 130
        const r =
          (1 - l * 0.17) *
          (0.91 + 0.11 * Math.sin(3 * a + x) + 0.06 * Math.cos(7 * a) + 0.04 * Math.cos(13 * a + l * 0.31))
        p.lineTo(x + w * r * Math.cos(a), z + h * r * Math.sin(a))
      }
      p.closePath()
      fill(g, p, layers[l] + 'b5')
      stroke(g, p, '#cde5ff52', 3.6)
    }
  }
  g.restore()
}

// Sea chart and terrain are rendered in world metres. Foreground labels and
// course markers are drawn separately in display pixels so they stay crisp.
export function landscape(g: Brush, scale: number) {
  const rng = random(3141)
  g.fillStyle = gradient(g, -1590, 1710, '#151941', '#103a61')
  g.fillRect(-45000, -45000, 90000, 90000)
  const waves = new Path2D()
  for (let i = 0; i < 890; i++) {
    const x = (rng() - 0.44) * 7500,
      z = (rng() - 0.5) * 5900
    const s = 20 + rng() * 35
    waves.moveTo(x, z)
    waves.quadraticCurveTo(x + s * 0.25, z + 13, x + s * 0.5, z)
    waves.quadraticCurveTo(x + s * 0.75, z + 13, x + s, z)
  }
  stroke(g, waves, '#b5f9ff20', 3)
  const shore = gradient(g, -1380, 1340, '#24365a', '#235461')
  island(g, summit, shore, '#5bc7cd')
  forest(g, summit, true)
  snow(g)
  island(g, pasture, gradient(g, -500, 713, '#18555c', '#30745f'), '#5aeccb')
  forest(g, pasture, false)
  island(g, spire, gradient(g, -1520, -540, '#312557', '#212146'), '#b688e3')
  island(g, nova, gradient(g, 536, 1573, '#212047', '#472461'), '#c678d3')
  buildings(g, spire, -418, 441, -1691, -516, 82)
  buildings(g, nova, -392, 594, 542, 1680, 82)
  island(g, rect(783, 1256, 305, 354, 68), gradient(g, 1256, 1610, '#5f346e', '#472451'), '#ff86b6')
  const mill = rect(
    factory.west,
    factory.north,
    factory.east - factory.west,
    factory.south - factory.north,
    18,
  )
  fill(g, mill, gradient(g, factory.north, factory.south, '#763556', '#40245e'))
  stroke(g, mill, '#ffa1c2b2', 5)
  for (let x = factory.west + 24; x < factory.east; x += 48)
    fill(g, rect(x - 6, factory.north + 13, 12, factory.south - factory.north - 26, 5), '#ffca9b22')
  fill(g, rect(factory.west - 6, feed - 26, 12, 52, 5), '#ffd973')
  fill(g, rect(discharge - 26, factory.south - 6, 52, 12, 5), '#81fff1')
  for (const [x, z, r, c] of [
    [862, 1398, 40, '#49ffe4'],
    [954, 1374, 46, '#ff4382'],
    [925, 1460, 31, '#ffaf53'],
  ] as const) {
    oval(g, x, z, r + 7, r + 7, '#debdff')
    oval(g, x, z, r, r, c)
    oval(g, x - r * 0.29, z - r * 0.45, r * 0.36, r * 0.19, '#ffffffb2')
  }
  for (let i = 0; i < 3; i++) fill(g, rect(857 + 53 * i, 1525, 36, 53, 7), i % 2 ? '#f975a5' : '#ffe3a8')
  const freight = rect(-1827, 1080, 1236, 695, 87)
  island(g, freight, gradient(g, 1080, 1775, '#503059', '#30254c'), '#f69261')
  for (const spur of [stationEntry, stationExit, railroadTrack]) {
    const road = new Path2D()
    for (let i = 0; i < spur.points.length; i += 6) {
      if (spur.closed && spur.points[i].s < spur.cityExit) continue
      road.lineTo(spur.points[i].pos.x, spur.points[i].pos.z)
    }
    stroke(g, road, '#1b1441', 22)
    stroke(g, road, '#c9b9dd', 7)
  }
  for (const k of [-1, 1]) {
    fill(g, rect(-1355, yard.z + k * 66 - 24, 290, 48, 9), k === 1 ? '#48e3d5' : '#ff6282')
    for (let i = 0; i < 6; i++) fill(g, rect(-1343 + i * 46, yard.z + k * 66 - 19, 34, 38, 7), '#fffee96c')
    fill(g, rect(yard.mouthW, yard.z + k * 12 - 3, yard.mouthE - yard.mouthW, 6, 2), '#ffdfa3')
  }
  for (let x = yard.mouthW; x < yard.mouthE; x += 24) fill(g, rect(x, yard.z - 19, 4, 38, 1), '#ffdfa3')
  island(g, downtown, '#261a47', '#afaffe')
  buildings(g, downtown, -360, 360, -420, 420, 120, true)
  buildings(g, downtown, arcade.west, arcade.east, arcade.north, arcade.cross, 120, true)
  for (const { x, z, radius, color } of plazas) {
    const c = '#' + color.toString(16).padStart(6, '0')
    fill(g, rect(x - 48, z - 48, 96, 96, 12), '#245669')
    oval(g, x, z, radius + 16, radius + 16, '#161b40')
    oval(g, x, z, radius, radius, c)
    oval(g, x - 2, z - 4, radius * 0.51, radius * 0.38, '#fff9')
  }
  const mall = rect(arcade.left, arcade.back, arcade.right - arcade.left, arcade.front - arcade.back, 17)
  fill(g, mall, '#ff5eaa35')
  stroke(g, mall, '#ffafe2ab', 4)
  for (const a of Object.values(approaches)) {
    g.save()
    g.translate(a.x, a.z)
    g.rotate(a.heading)
    for (const u of [0, 240]) {
      const span = rect(u - 13, -612, 26, 264, 5)
      stroke(g, span, '#160f36', 8)
      fill(g, span, '#656198')
      g.fillStyle = '#bedcff'
      for (const z of [-547, -495, -446]) g.fillRect(u - 19, z, 38, 6)
    }
    g.restore()
  }
  if (scale > 0.45) {
    const p = new Path2D()
    for (const z of [-300, -60]) {
      p.moveTo(-576, z)
      p.lineTo(576, z)
    }
    stroke(g, p, '#a798bb76', 4)
    g.setLineDash([3, 7])
    stroke(g, p, '#eebcffb8', 8)
    g.setLineDash([])
  }
}
