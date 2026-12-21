import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  cubeTexture,
  normalWorld,
  positionGeometry,
  positionWorld,
  sampler,
  texture,
  uniform,
  uv,
} from 'three/tsl'
import { buildSpire } from './spire.ts'
import { buildValley, type ValleyModels } from './valley.ts'
import { buildAlpine } from './alpine.ts'
import { snowSheet, snowWidth } from '../game/snow.ts'
import countryCode from './country.wgsl?raw'
import {
  skyway,
  type Skyway,
  spire,
  targetZ,
  exitGateZ,
  quay,
  advance,
  onTrack,
  type Axis,
  type TrackPoint,
} from '../game/skyway.ts'
import { chamfer } from '../game/ride.ts'
import type { Game } from '../game/game.ts'
import { clamp, random } from '../game/math.ts'
import type { Stage } from './stage.ts'
import { ACTORS, material, shader } from './gpu.ts'
import { Batch } from './mesh.ts'
import { District } from './district.ts'
import type { makeSigns } from './signs.ts'
import trackCode from './skyway.wgsl?raw'
import surfaceWater from './surface-water.wgsl?raw'
import common from './common.wgsl?raw'

type Tiles = ReturnType<typeof makeSigns>['tiles']
const ink = 0x29254e,
  mint = 0x43fddf,
  cerise = 0xff246d,
  sunset = 0xff721c
const emit = (
  g: Batch,
  pos: Axis,
  n: Axis,
  u: number,
  s: number,
  kind: number,
  r: number,
  b: number,
  c: number,
) => {
  g.pos.push(pos.x, pos.y, pos.z)
  g.norm.push(n.x, n.y, n.z)
  g.uv.push(u, s)
  g.rgba.push(r, b, c, kind)
}
type Edge = [number, number, number, number, number]
// Chamfer and fully rounded outside lip. Separate hard edges on the
// recessed underside allow the core to glow without washing out the road.
const profile: Edge[] = [
  [-8.65, -0.78, -0.93, -0.32, 1],
  [-8.84, -0.47, -1, 0, 1],
  [-8.87, 0.191, -1, 0, 1],
  [-8.79, 0.437, -0.69, 0.68, 1],
  [-8.67, 0.511, 0, 1, 0],
  [-8.48, chamfer(8.48), 0.42, 0.91, 0],
  [-8.07, chamfer(8.07), 0.37, 0.93, 0],
  [-7.29, chamfer(7.29), 0.19, 0.98, 0],
  [-6.8, 0, 0, 1, 0],
  [-3.4, 0, 0, 1, 0],
  [0, 0, 0, 1, 0],
  [3.4, 0, 0, 1, 0],
  [6.8, 0, 0, 1, 0],
  [7.29, chamfer(7.29), -0.19, 0.98, 0],
  [8.07, chamfer(8.07), -0.37, 0.93, 0],
  [8.48, chamfer(8.48), -0.42, 0.91, 0],
  [8.67, 0.511, 0, 1, 0],
  [8.79, 0.437, 0.69, 0.68, 1],
  [8.87, 0.191, 1, 0, 1],
  [8.84, -0.47, 1, 0, 1],
  [8.65, -0.78, 0.93, -0.32, 1],
  [8.35, -0.94, 0.41, -0.91, 1],
  [7.1, -0.98, 0, -1, 1],
  [6.7, -1.24, 0.39, -0.926, 1],
  [0, -1.27, 0, -1, 1],
  [-6.7, -1.24, -0.39, -0.926, 1],
  [-7.1, -0.98, 0, -1, 1],
  [-8.35, -0.94, -0.41, -0.91, 1],
  [-8.65, -0.78, -0.93, -0.32, 1],
]
function deck(frame: TrackPoint, b: Batch, seal: number) {
  const start = b.pos.length / 3
  for (const [x, y, rx, ry, mode] of profile) {
    const p = onTrack(frame, x, y + 0.038)
    const n = advance(advance({ x: 0, y: 0, z: 0 }, frame.right, rx), frame.up, ry)
    emit(b, p, n, x, frame.s, mode, mode ? 1 : seal, 0.078, 0.162)
  }
  if (start) stitch(b, start, profile.length)
}
function stitch(g: Batch, at: number, n: number) {
  for (let i = 0; i < n - 1; i++) {
    const j = at + i - n
    g.indices.push(j, j + 1, j + n, j + 1, j + 1 + n, j + n)
  }
}
function tube(frame: TrackPoint, b: Batch) {
  const start = b.pos.length / 3
  const span = 28
  for (let i = 0; i <= span; i++) {
    const angle = (i / span - 0.5) * Math.PI * 1.16
    const x = Math.sin(angle),
      y = Math.cos(angle)
    const v = onTrack(frame, x * 11.31, y * 10.83 + 0.527)
    const n = advance(advance({ x: 0, y: 0, z: 0 }, frame.right, -x), frame.up, -y)
    emit(b, v, n, angle * 10.726, frame.s, 2, 0.155, 0.128, 0.389)
  }
  if (start) stitch(b, start, span + 1)
}
function infrastructure(group: T.Group, deckMaterial: T.Material, city: T.Material, skyway: Skyway) {
  const jump = skyway.gap
  const rim = new District()
  const batch = (a: number, b: number, pipe: boolean) => {
    const segments = Math.ceil((b - a) / 151)
    for (let j = 0; j < segments; j++) {
      const begin = a + ((b - a) * j) / segments,
        end = a + ((b - a) * (j + 1)) / segments
      const geo = new Batch()
      const density = pipe ? 2.35 : 1.62
      const count = Math.ceil((end - begin) / density)
      for (let k = 0; k <= count; k++) {
        const s = begin + ((end - begin) * k) / count
        const frame = skyway.at(s)
        if (pipe) tube(frame, geo)
        else if (skyway.dive && s >= jump!.end && s < jump!.end + 141) {
          // The catch ramp rises out of the bottom of the shaft. Begin
          // below the car to accommodate long and short trajectories.
          const f = (jump!.end + 141 - s) / 116
          deck({ ...frame, pos: advance(frame.pos, frame.up, -f * f * 45) }, geo, 1)
        } else deck(frame, geo, skyway.enclosure(s))
      }
      const part = new T.Mesh(geo.geometry(), deckMaterial)
      part.layers.set(ACTORS)
      part.name = pipe ? 'Bore lining' : 'Ribbon roadway'
      group.add(part)
    }
  }
  if (jump) {
    batch(skyway.entry, jump.start, false)
    batch(
      jump.end + (skyway.dive ? 25 : 0),
      skyway.dive ? skyway.returnStation(quay.jointZ) : skyway.exit,
      false,
    )
  } else batch(skyway.entry, skyway.exit, false)
  if (skyway.rural) return
  const bar = (p: Axis, q: Axis, r: number, c: number, k = 0) =>
    rim.rod([p.x, p.y, p.z], [q.x, q.y, q.z], r, c, k)
  for (const [a, b] of skyway.covers) {
    const from = skyway.dive ? skyway.gap!.end + 137 : a
    const until = skyway.dive ? skyway.returnStation(quay.archZ) : b
    batch(from, until, true)
    for (const s of [from, until]) {
      const port = skyway.at(s)
      for (let i = 0; i < 24; i++) {
        const corner = (j: number) =>
          onTrack(
            port,
            10.83 * Math.sin(Math.PI * (j / 24 - 0.5)),
            10.42 * Math.cos(Math.PI * (j / 24 - 0.5)) + 0.475,
          )
        bar(corner(i), corner(i + 1), 0.419, ink)
        const out = s === a ? -0.36 : 0.36
        bar(
          advance(corner(i), port.forward, out),
          advance(corner(i + 1), port.forward, out),
          0.17,
          i % 4 ? mint : cerise,
          2.131,
        )
      }
    }
  }
  for (let s = skyway.entry + 36; s < skyway.exit - 13; s += 48) {
    const p = skyway.at(s)
    if (skyway.enclosure(s) > 0.06 || p.section.kind === 'jump' || p.pos.y < 6) continue
    const floating =
      p.section.kind === 'loop' ||
      p.section.kind === 'roll' ||
      (skyway.dive && (p.section.kind === 'spiral' || p.pos.y > 80))
    const x = p.pos.x,
      z = p.pos.z
    if (!floating && p.pos.y > 18 && !(z > -1230 && z < -1110 && Math.abs(x - 34) < 61)) {
      const h = p.pos.y - 3.2
      rim.post(x, h * 0.5, z, 1.56, h + 3.6, ink, -2)
      rim.post(x, h - 5.84, z, 1.69, 1.34, cerise, 1.6)
      rim.post(x, h - 4.03, z, 1.72, 0.58, mint, 2)
      for (const side of [-1, 1]) bar({ x, y: h - 8, z }, onTrack(p, side * 6, -0.94), 0.671, ink, -2)
    }
    if (p.pos.y > 10 && p.up.y > 0.89 && !floating) {
      for (const side of [-1, 1]) {
        bar(onTrack(p, side * 8.82, -0.31), onTrack(p, side * 8.82, 3.59), 0.124, ink)
        bar(onTrack(p, side * 8.82, 1.25), onTrack(p, side * 8.82, 3.723), 0.093, s % 2 ? mint : cerise, 2.35)
      }
    }
  }
  group.add(new T.Mesh(rim.geometry(), city))
}

function cushions(group: T.Group, stage: Stage, city: T.Material) {
  const env = cubeTexture(stage.probe.texture)
  const contact = uniform(new T.Vector4(0, 0, -1, 0))
  const pad = material(
    'Bounce pools',
    shader(
      `fn cushion(p:vec3f,eye:vec3f,local:vec2f,hit:vec4f,env:texture_cube<f32>,s:sampler,wx:vec4f)->vec4f{
      let v=normalize(eye-p);
      let distance=length(p.xz-hit.xy);
      let a=max(0.,hit.z);
      let wave=exp(-.127*distance-abs(distance-14.*a)*.21)*step(0.,hit.z);
      let crest=sin(distance*2.14-a*30.);
      let n=normalize(vec3f(.043*wave*crest*(p.x-hit.x),1.,.043*wave*crest*(p.z-hit.y)));
      let r=reflect(-v,n);
      let probe=textureSampleLevel(env,s,vec3f(-r.x,r.yz),0.).rgb;
      let rim=pow(clamp(1.-dot(v,n),0.,1.),4.);
      let edge=smoothstep(.936,.999,max(abs(local.x-.5),abs(local.y-.5))*2.);
      let q=abs(fract(p.xz*.45)-.5);
      let dots=1.-smoothstep(.016,.042+.2*length(fwidth(p.xz)),length(q));
      let net=1.-smoothstep(.001,.012+.05*length(fwidth(p.xz)),min(q.x,q.y));
      let ring=1.-smoothstep(.01,.066,abs(fract(length(local-.5)*6.4-.461*wx.x)-.5));
      let dye=mix(vec3f(.157,.036,.482),vec3f(.603,.075,.482),.5+.5*cos(.319*p.z+.49*p.x));
      var col=dye*(.49+.3*cos(n.y*18.)+.36*ring)+probe*(.159+.497*rim);
      col+=vec3f(.18,.881,1.13)*(.82*dots+.133*net+wave*(.68+.64*crest)+edge*.53);
      let shade=exp(-distance*distance*.129)*step(0.,hit.w)*exp(-.287*abs(p.y-hit.w));
      return vec4f(col*(1.-.8*shade),1.);
    }`,
      positionWorld,
      cameraPosition,
      uv(),
      contact,
      env,
      sampler(env),
      stage.light.weather,
    ),
  )
  pad.positionNode = shader(
    `fn sink(p:vec3f,hit:vec4f)->vec3f{
      let d=length(p.xz-hit.xy);
      let t=max(0.,hit.z);
      let sag=-.48*exp(-t*6.-d*d*.052)*cos(t*21.);
      let wake=.17*exp(-.143*d-abs(d-14.*t)*.4)*sin(d*2.14-t*30.);
      return p+vec3f(0.,step(0.,hit.z)*(sag+wake),0.);
    }`,
    positionGeometry,
    contact,
  )
  const rim = new District()
  for (const sec of skyway.sections.filter((a) => a.kind === 'loop' || a.kind === 'roll')) {
    const first = skyway.at(sec.start).pos,
      last = skyway.at(sec.end).pos
    const x = (first.x + last.x) / 2,
      z = (first.z + last.z) / 2,
      y = first.y - 5.3
    const width = sec.kind === 'loop' ? 72 : 89
    const depth = sec.kind === 'loop' ? sec.radius * 2.78 : Math.abs(last.z - first.z) + 18
    const surface = new T.PlaneGeometry(width, depth, 54, Math.ceil(depth / 1.3))
      .rotateX(-Math.PI / 2)
      .translate(x, y, z)
    const obj = new T.Mesh(surface, pad)
    obj.layers.set(ACTORS)
    group.add(obj)
    rim.slab(x, y - 1.76, z, width + 1, 2.43, depth + 1, 1.222, 0.85, 0x451578, -2)
    rim.slab(x, y - 1.16, z, width + 1.31, 0.218, depth + 1.31, 1.31, 0.085, mint, 1.59)
    for (const side of [-1, 1]) {
      rim.slab(x + side * width * 0.5, y - 0.32, z, 1.48, 1.57, depth + 0.22, 0.69, 0.65, 0xff38a4, -2)
      rim.slab(x, y - 0.32, z + side * depth * 0.5, width + 0.14, 1.57, 1.48, 0.69, 0.65, 0x696af0, -2)
    }
  }
  group.add(new T.Mesh(rim.geometry(), city))
  return (game: Game) => {
    const r = game.drivers.find((car) => car.ride?.air && car.ride.air.floor > 45)?.ride
    if (r?.air) contact.value.set(r.pos.x, r.pos.z, r.air.bounces ? r.air.settled : -1, r.pos.y)
    else contact.value.set(0, 0, -1, -1)
  }
}

function roadFurniture(group: T.Group, city: T.Material, tiles: Tiles, skyway: Skyway) {
  const d = new District()
  const bar = (a: Axis, b: Axis, r: number, color: number, power = 0) =>
    d.rod([a.x, a.y, a.z], [b.x, b.y, b.z], r, color, power)
  if (!skyway.dive) {
    // The loop thresholds use the same minimum speeds as the navigator.
    const approaches = ['Sky loop', 'Sun loop', 'Cloud roll', 'Nova roll', 'Harbour jump']
    for (const [index, name] of approaches.entries()) {
      const start = skyway.sections.find(
        (p) => p.name === name && (name !== 'Harbour jump' || p.kind === 'jump'),
      )!.start
      const s = start - (index < 2 ? 97 : index === 4 ? 119 : 58)
      const p = skyway.at(s)
      for (const sign of [-1, 1]) {
        const panel = onTrack(p, sign * 12.42, 5.29)
        const foot = onTrack(p, sign * 9.26, -0.72)
        d.at(0, 0)
        bar(foot, advance(panel, p.up, -1.03), 0.32, ink)
        bar(advance(foot, p.forward, -3.3), advance(panel, p.up, -1.13), 0.19, mint, 1.42)
        d.at(panel.x, panel.z, Math.atan2(-p.forward.x, p.forward.z) - Math.PI - sign * 0.2)
        d.slab(0, panel.y, 0, 9.87, 2.98, 0.73, 0.353, 0.32, ink, -2)
        d.panel(0, panel.y, 0.39, 9.62, 2.48, tiles.sky[index + 2], 0, 1.87)
        for (const x of [-4.52, 4.52]) d.ball(x, panel.y + 1.65, 0, 0.21, 0.264, 0.21, cerise, 3.6)
      }
    }
    // The two spans form a gateway over the landing, leaving the loop visible
    // through the open centre. Hanging lights outline the arch from below.
    const arch = skyway.at(623)
    const top = onTrack(arch, 0, 15)
    d.at(0, 0)
    for (const side of [-1, 1]) {
      const a = onTrack(arch, side * 10.5, -1)
      const b = onTrack(arch, side * 13.01, 11.62)
      const c = onTrack(arch, side * 8.69, 15)
      bar(a, b, 0.924, ink, -2)
      bar(b, c, 0.918, ink, -2)
      for (const [v, w] of [
        [a, b],
        [b, c],
      ]) {
        bar(
          advance(v, arch.forward, -0.88),
          advance(w, arch.forward, -0.88),
          0.172,
          side > 0 ? mint : cerise,
          2.35,
        )
      }
      d.ball(b.x, b.y, b.z, 1.11, 1.11, 1.11, side < 0 ? mint : cerise, -2)
    }
    d.at(top.x, top.z)
    d.slab(0, top.y, 0, 21.9, 5.03, 1.34, 0.64, 0.62, ink, -2)
    d.panel(0, top.y, 0.703, 21, 4.42, tiles.sky[1], 0, 1.54)
    const portal = skyway.at(skyway.covers[1][0])
    const head = onTrack(portal, 0, 12.34)
    d.at(head.x, head.z, Math.PI / 2)
    d.slab(0, head.y, 0, 14.52, 3.291, 0.944, 0.459, 0.44, ink, -2)
    d.panel(0, head.y, 0.504, 14, 2.859, tiles.sky[7], 0, 1.67)
    d.at(0, 0)
  }
  // Recessed walkway lights and service rails give the tube scale.
  for (const [a, b] of skyway.covers) {
    for (let s = skyway.dive ? skyway.gap!.end + 137 : a + 1; s < b - 0.4; s += 11.2) {
      const p = skyway.at(s),
        q = skyway.at(Math.min(b, s + 11.2))
      for (const side of [-1, 1]) {
        const lamp = onTrack(p, side * 9.26, 0.788)
        bar(lamp, onTrack(q, side * 9.26, 0.788), 0.163, ink, -2)
        bar(onTrack(p, side * 9.26, 0.747), onTrack(p, side * 9.26, -0.736), 0.126, ink)
        bar(
          onTrack(p, side * 9.13, 0.87),
          onTrack(q, side * 9.13, 0.87),
          0.057,
          side < 0 ? mint : cerise,
          1.76,
        )
        bar(onTrack(p, side * 10.87, 1.19), onTrack(p, side * 10.72, 3.81), 0.181, ink)
        bar(onTrack(p, side * 10.68, 1.98), onTrack(p, side * 10.54, 3.67), 0.081, 0xfed379, 2.36)
      }
    }
  }
  group.add(new T.Mesh(d.geometry(), city))
}

function hotel(group: T.Group, city: T.Material, tiles: Tiles) {
  const d = new District().at(34, -918)
  // Four volumes leave a real opening through floors 17–21. The tower bore
  // joins the elevated track at the two exterior wall planes.
  const berry = 0x9338b5
  d.slab(0, 30, 0, 84, 66, 84, 12, 3, berry, -3, 6)
  d.slab(0, 161, 0, 84, 165, 84, 12, 3.5, 0x364fbc, -4, 6)
  for (const side of [-1, 1]) {
    d.slab(side * 27, 70, 0, 29, 23, 84, 5, 2, berry, -3)
    d.slab(side * 36, 119, 0, 12, 241, 67, 5, 3, ink, -2)
    for (const face of [-1, 1]) {
      const angle = face > 0 ? 0 : Math.PI
      d.slab(side * 15.5, 70, face * 42, 1.93, 19.16, 1.63, 0.772, 0.761, mint, 2.15)
      d.slab(side * 26, 123, face * 42, 5.73, 63, 1.4, 0.47, 0.428, ink, -2)
      d.panel(side * 26, 123, face * 42.858, 5.45, 62, tiles.blade[face === 1 ? 7 : 2], angle, 1.68)
      d.slab(side * 21.14, 72, face * 42, 1.14, 8.6, 1.082, 0.51, 0.47, cerise, 1.94)
    }
  }
  for (const side of [-1, 1]) {
    d.panel(0, 88, side * 42.25, 33, 7.05, tiles.sky[0], side === 1 ? 0 : Math.PI, 1.92)
    d.panel(0, 129, side * 42.335, 24, 59, tiles.poster[3], side === 1 ? 0 : Math.PI, 1.214)
    d.slab(0, 80.26, side * 42.067, 36, 1.74, 1.674, 0.621, 0.641, mint, 1.996)
  }
  for (const y of [22, 41, 60, 82, 162, 165, 213, 238]) {
    d.slab(0, y, 0, 84.553, 1.039, 84.553, 12, 0.37, y === 82 ? cerise : mint, 1.886)
  }
  d.slab(0, 245, 0, 58, 23, 58, 24, 6, cerise, -2, 6)
  d.post(0, 267, 0, 1.06, 31, mint, 1.43)
  d.ball(0, 284, 0, 5.1, 6.42, 5.1, cerise, 3.1)
  group.add(new T.Mesh(d.geometry(), city))
}

function highRises(group: T.Group, city: T.Material, tiles: Tiles, skyway: Skyway) {
  const rnd = random(2938)
  const district = random(5442)
  const towers = [0x2445aa, 0x391877, 0x3466ba, 0x873a85, 0x181842, 0x413a9e, 0x166397, 0xa63279]
  const marquees = [mint, cerise, 0xffed79, 0x9393ff, 0x64aaff, 0xff87de, 0x9af6ff, sunset]
  const rows = skyway.points.filter(
    (p, i) => !(i % 6) && p.s > skyway.entry && p.s < skyway.exit && p.pos.y > -9,
  )
  const batches = new Map<number, District>()
  for (let i = -11; i <= 10; i++)
    for (let j = 0; j < 20; j++) {
      const x = i * 62 + 9 + 14 * rnd()
      const z = -588 - j * 61 + 13 * rnd()
      const w = 28 + 25 * rnd()
      const h = 43 + rnd() ** 1.55 * 211 + (j % 5 === 3 ? 24 : 0)
      const radius = w * (0.137 + 0.311 * rnd())
      if (skyway.dive) {
        if (Math.hypot(x - spire.x, z - spire.z) < 102 + w * 0.61) continue
        if (Math.abs(x) < 62 + w * 0.66 && z > targetZ - 257 && z < spire.launchZ + 12) continue
        if (Math.abs(x - 240) < 31 + w * 0.61 && z > -765) continue
      } else if (Math.abs(x - 34) < 55 + w / 2 && Math.abs(z + 918) < 55 + w / 2) continue
      const clearance = 0.686 * w + 20
      const nearby = rows.filter(
        (p) => Math.abs(p.pos.x - x) < clearance && Math.abs(p.pos.z - z) < clearance,
      )
      // Keep the skyway corridor open, with smaller station buildings
      // and illuminated roof gardens below it instead of vacant lots.
      if (nearby.length && nearby.some((p) => p.pos.y < 35)) continue
      const key = Math.floor((i + 11) / 5) + Math.floor(j / 5) * 10
      const d = batches.get(key) ?? new District()
      batches.set(key, d)
      if (nearby.length) {
        const deck = 4 + district() * 9,
          paint = towers[Math.floor(district() * towers.length)]
        const neon = marquees[Math.floor(district() * marquees.length)]
        d.at(x, z)
        d.slab(0, deck * 0.5, 0, w, deck, w * 0.948, 5.5, 1.66, paint, -4, 2)
        d.slab(0, deck - 0.83, 0, w + 0.33, 0.37, w * 0.948 + 0.33, 5.5, 0.156, neon, 1.62, 2)
        const inner = 0.54 * w
        d.slab(0, deck + 2.14, 0, inner, 5.22, inner, 3.5, 1.28, ink, -3, 2)
        d.slab(0, deck + 4.75, 0, inner * 0.715, 0.407, inner * 0.715, 3.1, 0.191, neon, 1.6, 2)
        for (const side of [-1, 1]) {
          d.panel(
            0,
            deck * 0.51,
            side * (0.474 * w + 0.14),
            w * 0.582,
            deck * 0.5,
            tiles.banner[Math.floor(district() * 16)],
            side > 0 ? 0 : Math.PI,
            1.485,
          )
          d.ball(w * 0.37 * side, deck + 1.22, 0, 2.18, 3.21, 2.18, neon, -2)
        }
        continue
      }
      d.at(x, z, (Math.floor(rnd() * 4) * Math.PI) / 2)
      const paint = towers[Math.floor(8 * rnd())]
      const neon = marquees[Math.floor(8 * rnd())]
      const style = Math.floor(5 * rnd())
      d.slab(
        0,
        h * 0.5 - 1,
        0,
        w,
        h + 3,
        w,
        radius,
        clamp(h * 0.05, 1.77, 5.85),
        paint,
        style === 0 ? -1 : style % 2 ? -3 : -4,
        3,
      )
      d.slab(0, h - 4, 0, w + 0.57, 1.327, w + 0.57, radius, 0.25, neon, 1.62, 3)
      if (style === 1 || style === 3) {
        d.slab(0, h + 6, 0, w * 0.69, 19.3, w * 0.69, w * 0.304, 4, paint, -2)
        d.slab(0, h + 11, 0, w * 0.712, 0.726, w * 0.712, w * 0.304, 0.14, neon, 2.12)
        d.post(0, h + 19, 0, 0.649, 23, ink)
        d.ball(0, h + 31, 0, 1.031, 1.512, 1.031, cerise, 4)
      } else if (style === 2) {
        for (let y = 21; y < h - 12; y += 29) {
          d.slab(0, y, 0, w + 0.33, 0.96, w + 0.33, radius, 0, neon, 1.28, 2)
        }
      }
      const banner = Math.floor(rnd() * 16)
      const half = w * 0.5
      for (const s of [-1, 1]) {
        if (style === 0 || style === 4)
          d.box(s * 0.16 * w, h * 0.49, half, 0.938, h * 0.91, 1.12, neon, 1.154)
        if (radius < w * 0.37) {
          const brand = (banner + (s < 0 ? 4 : 0)) % 16
          d.panel(
            0,
            h * 0.56,
            s * (half + 0.41),
            w * 0.319,
            Math.min(h * 0.67, w * 1.121),
            tiles.poster[brand % 8],
            s === 1 ? 0 : Math.PI,
            1.27,
          )
          d.panel(
            s * (half + 0.42),
            h * 0.51,
            0,
            w * 0.14,
            Math.min(h * 0.88, w * 1.757),
            tiles.blade[brand],
            s * Math.PI * 0.5,
            1.66,
          )
          d.panel(
            0,
            14,
            s * (half + 0.36),
            w * 0.451,
            w * 0.081,
            tiles.banner[brand],
            s === 1 ? 0 : Math.PI,
            1.821,
          )
        }
      }
    }
  for (const d of batches.values()) {
    const mesh = new T.Mesh(d.geometry(), city)
    group.add(mesh)
  }
}
function skyTaxis(group: T.Group, city: T.Material) {
  const d = new District()
  d.slab(0, 0, 0, 6.84, 1.76, 2.45, 0.98, 0.823, cerise, -2)
  d.slab(0, 0.94, 0, 4.17, 1.48, 2.29, 1.14, 0.67, mint, -2)
  for (const s of [-1, 1]) {
    d.ball(2.82, 0, s * 0.846, 0.65, 0.341, 0.26, 0x99eeff, 4)
    d.box(-4.62, -0.06, s * 0.723, 4.4, 0.113, 0.155, 0xff52ab, 2.31)
  }
  const cars = new T.InstancedMesh(d.geometry(), city, 52)
  cars.instanceMatrix.setUsage(T.DynamicDrawUsage)
  cars.frustumCulled = false
  group.add(cars)
  const tmp = new T.Object3D()
  return (time: number) => {
    for (let i = 0; i < cars.count; i++) {
      const lane = i % 8
      const sign = lane % 2 === 0 ? 1 : -1
      const y = 155 + lane * 8.697
      const z = -665 - 124 * lane
      tmp.position.set(
        sign * (((time * (27 + lane * 3) + i * 383.36) % 1135) - 567),
        y + 2.33 * Math.sin(time + i * 2.18),
        z,
      )
      tmp.rotation.set(0, sign > 0 ? 0 : Math.PI, 0.042 * Math.cos(i * 2.18 + time))
      tmp.updateMatrix()
      cars.setMatrixAt(i, tmp.matrix)
    }
    cars.instanceMatrix.needsUpdate = true
  }
}

// Boulevard grid on the floor of the new island. The underpass lining
// encloses the camera before the surface is turned off at grade.
function streets(group: T.Group, stage: Stage, skyway: Skyway) {
  const mat = material(
    'Midnight district',
    shader(
      `fn nightGrid(p:vec3f,eye:vec3f,wx:vec4f)->vec4f{
        let block=vec2f(62.,61.);
        let cell=fract((p.xz-vec2f(14.,-581.))/block)-.5;
        let q=abs(cell)*block;
        let line=min(q.x,q.y);
        let along=max(q.x,q.y);
        let dir=select(cell.y,cell.x,q.x<q.y);
        let road=select(p.x,p.z,q.x<q.y);
        let speed=select(-1.,1.,dir>0.)*(15.+3.*sin(floor(p.x/62.)*.94));
        let tail=abs(fract((road-speed*wx.x)*.047)-.5)*21.;
        let pair=exp(-abs(abs(line-2.84)-.667)*4.44);
        let runningLights=pair*exp(-tail*.89)*smoothstep(5.,12.,along);
        let banks=1.-smoothstep(.13,.59,abs(line-6.82));
        let median=1.-smoothstep(.013,.144,line);
        let dash=(1.-smoothstep(.04,.19,abs(line-3.26)))*step(.45,fract(road*.21));
        let lamps=exp(-.429*abs(line-6.94)-abs(fract(road*.066)-.5)*5.);
        let side=select(vec3f(.51,.041,.198),vec3f(.037,.281,.452),q.x>q.y);
        let tile=step(.918,fract(road*.42))*.009;
        let asphalt=vec3f(.019,.021,.067)+vec3f(.24,.241,.389)*(dash+median*.85);
        let foot=vec3f(.066,.034,.097)+side*.12-tile;
        let glow=select(vec3f(1.433,.031,.064),vec3f(.472,1.203,1.78),dir>0.);
        let tone=mix(asphalt,foot,smoothstep(5.77,6.17,line))+side*(banks+.821*lamps)+glow*runningLights*1.69;
        return vec4f(mix(tone,vec3f(.077,.072,.233),smoothstep(90.,678.,distance(p,eye))),1.);
      }`,
      positionWorld,
      cameraPosition,
      stage.light.weather,
    ),
  )
  const terrain = new T.Shape()
  terrain.moveTo(-790, -655)
  terrain.lineTo(-790, 655)
  terrain.lineTo(790, 655)
  terrain.lineTo(790, -655)
  terrain.closePath()
  if (skyway.dive) {
    const pit = new T.Path()
    pit.absellipse(41, -(targetZ + 1196), spire.width, spire.reach, 0, Math.PI * 2, false, 0)
    terrain.holes.push(pit)
  }
  const base = skyway.dive ? new T.ShapeGeometry(terrain, 52) : new T.PlaneGeometry(1580, 1310)
  const plane = new T.Mesh(base.rotateX(-Math.PI / 2), mat)
  plane.position.set(-41, 0.11, -1196)
  group.add(plane)
  return plane
}
export function buildSkyline(
  stage: Stage,
  city: T.Material,
  tiles: Tiles,
  skyway: Skyway,
  valley: ValleyModels,
) {
  const { light } = stage
  const group = new T.Group()
  const environment = cubeTexture(stage.probe.texture)
  const asphalt = texture(stage.grain)
  const drivers = uniform(new T.Vector4(-100, 0, -100, 0))
  const others = uniform(new T.Vector4(-100, 0, -100, 0))
  const snow = skyway.alpine ? snowSheet(skyway) : new Uint8Array(snowWidth)
  const powder = new T.DataTexture(snow, snowWidth, snow.length / snowWidth, T.RedFormat)
  powder.magFilter = powder.minFilter = T.LinearFilter
  powder.needsUpdate = true
  const cover = texture(powder)
  const mat = material(
    skyway.alpine ? 'Ploughed mountain pass' : skyway.country ? 'Valley asphalt' : 'Jellyway',
    shader(
      (skyway.rural ? countryCode : trackCode) + common + surfaceWater,
      positionWorld,
      normalWorld,
      cameraPosition,
      uv(),
      attribute('pigment', 'vec4'),
      drivers,
      others,
      light.weather,
      light.night,
      light.sun,
      environment,
      sampler(environment),
      asphalt,
      sampler(asphalt),
      ...(skyway.rural ? [...stage.sunlight.nodes, cover, sampler(cover)] : []),
    ),
  )
  mat.side = T.DoubleSide
  infrastructure(group, mat, city, skyway)
  const nova = skyway.variant === 'skyline'
  const splash = nova ? cushions(group, stage, city) : undefined
  const landscape = skyway.alpine
    ? buildAlpine(group, stage, city, tiles, skyway, valley)
    : skyway.country
      ? buildValley(group, stage, city, tiles, skyway, valley)
      : undefined
  if (!skyway.rural) {
    roadFurniture(group, city, tiles, skyway)
    highRises(group, city, tiles, skyway)
  }
  const spireUpdate = skyway.dive ? buildSpire(group, city, mat, tiles, skyway) : undefined
  if (nova) hotel(group, city, tiles)
  const traffic = nova ? skyTaxis(group, city) : undefined
  const plane = skyway.rural ? undefined : streets(group, stage, skyway)
  stage.scene.add(group)
  return (game: Game, visible: boolean) => {
    group.visible = visible
    if (!visible) return
    traffic?.(game.time)
    landscape?.(game)
    spireUpdate?.(game.time, !game.viewCar.ride && stage.camera.position.z > exitGateZ)
    splash?.(game)
    const me = game.viewCar.ride
    if (plane) plane.visible = !me || me.tube < 0.64
    for (let i = 0; i < 4; i += 2) {
      const a = game.drivers[i]?.ride,
        b = game.drivers[i + 1]?.ride
      const pair = i === 0 ? drivers : others
      const grounded = (s: number) => !skyway.dive || s < skyway.gap!.start || s > skyway.gap!.end + 114
      pair.value.set(
        a && !a.air && grounded(a.s) ? a.s : -100,
        a?.u ?? 0,
        b && !b.air && grounded(b.s) ? b.s : -100,
        b?.u ?? 0,
      )
    }
  }
}
