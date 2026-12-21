import * as T from 'three/webgpu'
import { cameraPosition, positionWorld } from 'three/tsl'
import { countryTrack, onTrack, type Axis, type Skyway } from '../game/skyway.ts'
import { roadYaw } from '../game/ride.ts'
import { hairpin } from '../game/snow.ts'
import { random, TAU } from '../game/math.ts'
import type { Game } from '../game/game.ts'
import { ACTORS, CITY, DETAILS, SHADOW, material, shader } from './gpu.ts'
import { Batch, type Palette } from './mesh.ts'
import { District } from './district.ts'
import { Groves } from './groves.ts'
import { detail, terrain } from './meadow.ts'
import { liftPitch, liftRoutes, mountain } from './mountain.ts'
import type { Hills } from './hills.ts'
import { crossing } from './bridges.ts'
import { farm, floatingFestival, type ValleyModels } from './valley.ts'
import type { makeSigns } from './signs.ts'
import type { Stage } from './stage.ts'
import common from './common.wgsl?raw'

const lake = `fn lake(p:vec3f,eye:vec3f,wx:vec4f,night:f32,sun:vec3f)->vec4f {
  let v=normalize(eye-p);
  let waves=sin(p.x*.22+p.z*.458+wx.x*1.28)+.6*sin(p.z*.77+wx.x*1.52);
  let n=normalize(vec3f(waves*.042,1.,-.055*waves));
  let glint=pow(max(0.,dot(reflect(-v,n),sun)),38.);
  let blue=mix(vec3f(.028,.29,.521),vec3f(.18,.237,.63),pow(1.-max(.01,v.y),3.));
  let water=blue*(.87+.088*waves)*mix(1.,.19,night)+vec3f(1.46,.579,.397)*glint;
  let city=1.-smoothstep(-3.,4.,max(abs(p.x)-378.,abs(p.z)-436.));
  let lane=1.-smoothstep(.018,.034,min(abs(fract(p.x/120.+.5)-.5),abs(fract(p.z/120.)-.5)));
  let streets=vec3f(.048,.032,.137)+vec3f(.144,.652,.862)*lane*(.41+.42*night);
  let haze=mix(vec3f(.414,.37,.68),vec3f(.033,.04,.159),night);
  let coast=mix(water,haze,smoothstep(650.,1750.,p.z));
  return vec4f(mist(mix(coast,streets,city),p,eye,sun,wx,night),1.);
}`
type Tiles = ReturnType<typeof makeSigns>['tiles']
const snow = 0xe9faff,
  frost = 0x86e2ff,
  jam = 0xff2858,
  gold = 0xffb130,
  ink = 0x281953,
  ice = 0x207bbc
const xyz = (p: Axis) => [p.x, p.y, p.z]
const sides = [-1, 1]
function add(root: T.Group, d: District, mat: T.Material, name: string) {
  const mesh = new T.Mesh(d.geometry(), mat)
  mesh.name = name
  root.add(mesh)
  return mesh
}

// Use the actual road survey, hills, balloon positions and rotating
// windmills from Meadow Run. At this distance the farm road only needs
// two shoulders and a ribbon of tarmac.
function lowlands(root: T.Group, city: T.Material, hills: Hills, models: ValleyModels, groves: Groves) {
  const road = new District()
  const rng = random(1842)
  const balloons = floatingFestival(root, city, countryTrack, models, hills)
  for (let s = 744; s < 2990; s += 4) {
    const p = countryTrack.at(s),
      q = countryTrack.at(s + 4)
    for (const [side, w, color] of [
      [0, 12, 0x443359],
      [-6.2, 0.7, 0xffefaa],
      [6.2, 0.7, 0xffefaa],
    ]) {
      const a = onTrack(p, side),
        b = onTrack(q, side)
      const mid = roadYaw(p)
      road.at(a.x, a.z, -mid)
      road.box(0, (a.y + b.y) * 0.5 - 0.04, -2, w, 0.32, 4.41, color)
    }
  }
  add(root, road, city, 'Meadow Run')
  groves.type('Mill', models.windmill, farm, city)
  groves.type('Farm', models.cottage, farm, city, 1960)
  groves.type(
    'Plum',
    models.orchard,
    {
      bark: [0x703e50, 0],
      shade: [0xce4185, -2],
      leaf: [0xf77992, -2],
      tip: [0xffc588, -2],
      fruit: [0xffcb41, 1.3],
    },
    city,
    1600,
  )
  const blades = new Batch().model(models.sails, farm).geometry()
  const mills: T.Mesh[] = []
  for (const [s, u, k, a] of [
    [728, 65, 1.59, -0.31],
    [1117, -71, 1.92, 0.79],
    [1822, -42, 1.56, 0.73],
    [1938, 45, 1.81, -0.68],
    [2072, -68, 2.07, 0.42],
    [2312, -93, 1.7, 0.19],
    [2663, 42, 1.47, -0.83],
  ]) {
    const p = countryTrack.at(s),
      q = onTrack(p, u)
    if (hills.clearance(q.x, q.z) < 26) continue
    const y = hills.at(q.x, q.z) - 0.56,
      yaw = a - roadYaw(p)
    groves.put('Mill', q.x, y, q.z, k, yaw)
    const mesh = new T.Mesh(blades, city)
    mesh.name = 'Meadow mill sails'
    mesh.rotation.order = 'YXZ'
    mesh.rotation.y = yaw
    mesh.scale.setScalar(k)
    mesh.position.set(q.x + Math.sin(yaw) * 5.48 * k, y + 13.03 * k, q.z + Math.cos(yaw) * 5.48 * k)
    mesh.layers.set(ACTORS)
    root.add(mesh)
    mills.push(mesh)
  }
  for (let s = 808; s < 2977; s += 15) {
    const p = countryTrack.at(s),
      side = rng() < 0.5 ? -1 : 1
    const q = onTrack(p, (18 + rng() * 43) * side)
    if (hills.clearance(q.x, q.z) < 25) continue
    const home = (s < 1050 || s > 2590) && rng() < 0.48
    groves.put(
      home ? 'Farm' : 'Plum',
      q.x,
      hills.at(q.x, q.z) - 0.37,
      q.z,
      1.42 + 0.65 * rng(),
      -roadYaw(p) - side * 1.57,
    )
  }
  return (g: Game) => {
    balloons(g.time, g.weather.rain)
    for (const [i, mesh] of mills.entries()) mesh.rotation.z = i * 0.734 - g.time * (0.315 + 0.039 * (i % 3))
  }
}

function cableway(root: T.Group, city: T.Material, track: Skyway, hills: Hills, models: ValleyModels) {
  const cabins = [jam, gold, 0x05ccdd].map((c) =>
    new Batch()
      .model(models.gondola, {
        shell: [c, -2],
        window: [0x33346e, -2],
        metal: [ink, 0],
        mount: [ice, -2],
        snow: [snow, -2],
        light: [gold, 2.6],
        glint: [frost, 1.18],
      })
      .geometry(),
  )
  const lifts: ((time: number) => void)[] = []
  const extent = 1.5 * liftPitch
  const step = liftPitch / 12
  for (const { s, side } of liftRoutes(track)) {
    const p = track.at(s)
    const d = new District()
    const yaw = -roadYaw(p)
    const heights: number[] = []
    for (let i = 0; i < 4; i++) {
      const u = side * (i - 1.5) * liftPitch
      const q = onTrack(p, u)
      const h = hills.at(q.x, q.z)
      const y = Math.max(h + 22, p.pos.y + 48 - side * u * 0.485)
      heights.push(y)
      d.at(q.x, q.z, yaw)
      for (const sign of sides) {
        d.rod([sign * 2.36, h - 7, 0], [sign * 1.15, y, 0], 0.54, ink)
        d.rod([sign * 2.05, h, 0], [-sign * 1.25, y, 0], 0.21, ice)
      }
      d.slab(0, y - 0.16, 0, 5.78, 1.24, 15.3, 0.62, 0.33, ice, -2)
      d.box(0, y + 0.55, 0, 6, 0.39, 15.41, snow)
      d.box(0, y - 1.06, 0, 4.92, 0.481, 14.5, gold, 1.6)
    }
    const height = (u: number) => {
      const v = u / liftPitch + 1.5,
        i = Math.min(2, Math.floor(v)),
        t = v - i
      return heights[i] * (1 - t) + heights[i + 1] * t - 11.8 * t * (1 - t)
    }
    d.at(p.pos.x, p.pos.z, yaw)
    for (const sign of sides) {
      for (let u = -extent; u < extent; u += step)
        d.rod(
          [side * u, height(u) + 1, sign * 5.91],
          [side * (u + step), height(u + step) + 1, sign * 5.91],
          0.083,
          ink,
        )
      for (let i = 0; i < 7; i++) {
        const mesh = new T.Mesh(cabins[i % 3], city)
        mesh.name = 'Sorbet gondola'
        mesh.layers.set(ACTORS)
        mesh.rotation.order = 'YXZ'
        mesh.rotation.y = yaw
        mesh.scale.setScalar(1.49)
        root.add(mesh)
        lifts.push((t) => {
          const u = sign * (((t * 5.4 + (2 * extent * i) / 7 + 24) % (2 * extent)) - extent)
          mesh.position.set(d.worldX(u * side, sign * 5.91), height(u) + 1, d.worldZ(u * side, sign * 5.91))
          mesh.rotation.x = 0.064 * Math.sin(t * 1.61 + i)
        })
      }
    }
    add(root, d, city, 'Gondola lift')
  }
  return (time: number) => {
    for (const update of lifts) update(time)
  }
}

// Guardrails and marshals are split into short runs. Camera, probe and
// shadow map can reject distant furniture independently.
function courseEdges(root: T.Group, city: T.Material, tiles: Tiles, track: Skyway) {
  const spans = new District()
  crossing(spans, 0, false)
  crossing(spans, 240, true)
  add(root, spans, city, 'Sundew and Rainbow river crossings')
  const gantries = new District()
  const driftZones = track.sections.filter(hairpin).map((a) => [a.start - 80, 10])
  const summit = track.sections.find((a) => a.name === 'Alpine Summit')!
  for (const [s, id] of [[419, 9], ...driftZones, [summit.start + 38, 11], [track.exit - 243, 8]]) {
    const p = track.at(s),
      y = p.pos.y
    gantries.at(p.pos.x, p.pos.z, -roadYaw(p))
    for (const k of sides) {
      gantries.post(k * 9.65, y + 3.3, 0, 0.35, 12.4, ink, -2)
      gantries.post(k * 9.65, y + 6, 0, 0.4, 2.54, id === 10 ? gold : frost, 1.85)
      gantries.ball(k * 9.65, y + 9.56, 0, 0.79, 0.91, 0.79, jam, -2)
    }
    gantries.slab(0, y + 8.4, 0, 19.8, 2.98, 1.07, 0.53, 0.39, ink, -2)
    gantries.slab(0, y + 9.89, 0, 19.96, 0.52, 1.32, 0.51, 0.239, snow, -2)
    gantries.panel(0, y + 8.4, 0.56, 11.27, 2.69, tiles.travel[id], 0, 1.64)
    for (const side of sides) {
      const turn = id === 10 ? track.at(s + 90).section.turn : 0
      for (const dir of sides)
        gantries.rod(
          [side * 7.86 - 0.51 * turn, y + 8.42 + dir * 0.77, 0.65],
          [side * 7.86 + 0.61 * turn, y + 8.42, 0.65],
          0.19,
          gold,
          2.6,
        )
    }
  }
  add(root, gantries, city, 'Alpine rally arches')
  for (let start = track.entry + 5; start < track.exit - 6; start += 180) {
    const d = new District()
    for (let s = start; s < Math.min(start + 180, track.exit - 6); s += 9) {
      const p = track.at(s),
        q = track.at(Math.min(s + 9, track.exit - 4))
      const pin = hairpin(p.section)
      const bridge = p.pos.z > -645
      const red = !!(Math.floor((s - track.entry) / 18) % 2)
      for (const side of sides) {
        const outer = pin && p.section.turn === -side
        const u = side * 8.96
        const a = onTrack(p, u, 1),
          b = onTrack(q, u, 1)
        d.at(0, 0)
        d.rod(xyz(a), xyz(b), outer ? 0.36 : 0.13, outer ? (red ? jam : snow) : bridge ? ink : ice, -2)
        d.rod(xyz(onTrack(p, u, 0.67)), xyz(onTrack(q, u, 0.67)), 0.065, outer ? gold : frost, 1.23)
        d.post(a.x, a.y - 0.4, a.z, 0.139, 1.86, ink)
        d.post(a.x, a.y + 0.53, a.z, 0.166, 0.34, red ? gold : frost, 2.19)
        if (outer || (p.section.turn === -side && red)) {
          d.at(a.x, a.z, -roadYaw(p) - side * 0.566)
          d.post(0, a.y + 1.03, 0, 0.094, 1.92, ink)
          d.box(0, a.y + 2.08, 0, 2.27, 2.36, 0.31, ink, -2)
          for (const sign of sides)
            d.rod(
              [side * 0.416, a.y + 2.08 + sign * 0.74, 0.212],
              [-side * 0.43, a.y + 2.08, 0.212],
              0.192,
              gold,
              2.7,
            )
        } else if (!pin && Math.floor((s - track.entry) / 9) % 6 === 0) {
          d.post(a.x, a.y + 1.14, a.z, 0.109, 3.97, ink)
          d.post(a.x, a.y + 2.76, a.z, 0.14, 1.81, red ? jam : ice, -2)
          d.ball(a.x, a.y + 3.61, a.z, 0.26, 0.41, 0.26, 0xffd59e, 2.83)
        }
      }
    }
    add(root, d, city, 'Rally markers')
  }
}

function forest(track: Skyway, hills: Hills, groves: Groves, models: ValleyModels, city: T.Material) {
  const rng = random(135234)
  for (const [i, dye] of [0x0a746f, 0x155a82, 0x454897].entries()) {
    groves.type(
      'Spruce' + i,
      models.spruce,
      { bark: [0x512951, 0], needle: [dye, -2], snow: [i === 1 ? 0xcbdcff : snow, -2] },
      city,
      490,
    )
    const cabin: Palette = {
      ...farm,
      roof: [i === 0 ? jam : i === 1 ? ice : 0xde7438, -2],
      cream: [snow, 0],
      window: [0xffb44a, 2.08],
    }
    groves.type('Chalet' + i, models.cottage, cabin, city, 853)
  }
  groves.type(
    'Fir',
    models.fir,
    { bark: [0x582436, 0], shade: [0x17655b, -2], leaf: [0x149268, -2], tip: [0x5de79c, -2] },
    city,
    530,
  )
  groves.type(
    'Snow pal',
    models.snowpal,
    {
      bark: [0x70403a, 0],
      snow: [snow, -2],
      cream: [0xffedb6, -2],
      nose: [0xff8325, -2],
      wool: [jam, -2],
      eye: [ink, 0],
      cheek: [0xff79b5, -2],
      glint: [snow, 1.6],
    },
    city,
    551,
  )
  const occupied: { x: number; z: number; r: number }[] = []
  function place(kind: string, p: Axis, k: number, yaw: number, r: number, h = 1) {
    if (hills.clearance(p.x, p.z) < r + 9.26 || p.z > -665) return
    const ground = hills.at(p.x, p.z)
    if (ground < 4 || Math.abs(ground - p.y) > 35) return
    if (occupied.some((o) => (o.x - p.x) ** 2 + (o.z - p.z) ** 2 < (r + o.r) ** 2)) return
    if (r > 4) occupied.push({ x: p.x, z: p.z, r })
    groves.put(kind, p.x, ground - 0.38 * k, p.z, k, yaw, h)
  }
  for (const s of track.sections.filter(hairpin)) {
    const p = track.at(s.start + 16)
    place('Snow pal', onTrack(p, 16 * s.turn), 2.28, -roadYaw(p) - s.turn * 0.34, 4.6)
  }
  for (const name of [
    'Larch Road',
    'Chairlift Run',
    'Sky Lodge',
    'Diamond Chute',
    'Alpenglow',
    'Orchard View',
  ]) {
    const a = track.sections.find((p) => p.name === name)!
    for (let s = a.start + 16; s < a.end - 36; s += 29 + 12 * rng()) {
      const p = track.at(s),
        side = s < 6000 ? -1 : 1
      const k = 0.96 + rng() * 0.51
      place(
        'Chalet' + Math.floor(rng() * 3),
        onTrack(p, side * (23 + rng() * 11)),
        k,
        -roadYaw(p) - side * (1.3 + 0.39 * rng()),
        9.4 * k,
      )
    }
  }
  for (let s = track.entry + 278; s < track.exit - 269; s += 7.6 + rng() * 5) {
    const p = track.at(s)
    for (const side of sides) {
      // Keep the downhill shoulder open all the way across each lookout.
      if (p.section.name === 'Skyline Vista' && side === 1) continue
      if (
        p.pos.y > 104 &&
        (p.right.x * (p.pos.x - 120) + p.right.z * (p.pos.z + 1010)) * side < 0 &&
        rng() < 0.96
      )
        continue
      if (hairpin(p.section) && p.section.turn === -side && rng() < 0.78) continue
      for (let i = 0; i < 3; i++) {
        const q = onTrack(p, side * (15.7 + rng() * (8 + i * 31)))
        const size = 1.24 + 1.39 * rng()
        const kind = q.y > 92 + rng() * 24 ? 'Spruce' + Math.floor(rng() * 3) : 'Fir'
        place(kind, q, size, rng() * TAU, size * 1.65, 0.95 + 0.38 * rng())
      }
    }
  }
}

export function buildAlpine(
  root: T.Group,
  stage: Stage,
  city: T.Material,
  tiles: Tiles,
  track: Skyway,
  models: ValleyModels,
) {
  const hills = mountain(track, countryTrack)
  terrain(root, stage, hills, true)
  const sea = new T.Mesh(
    new T.PlaneGeometry(6200, 3070).rotateX(-Math.PI / 2),
    material(
      'Jelly Bay from above',
      shader(
        lake + common,
        positionWorld,
        cameraPosition,
        stage.light.weather,
        stage.light.night,
        stage.light.sun,
      ),
    ),
  )
  sea.position.set(100, -2.1, 905)
  sea.layers.set(DETAILS)
  root.add(sea)
  const groves = new Groves()
  const valley = lowlands(root, city, hills, models, groves)
  courseEdges(root, city, tiles, track)
  forest(track, hills, groves, models, city)
  const cables = cableway(root, city, track, hills, models)
  const trees = groves.finish(root)
  const runs = root.children.flatMap((o) => {
    if (
      !(o instanceof T.Mesh) ||
      ![
        'Rally markers',
        'Glacier slopes',
        'Ribbon roadway',
        'Sundew and Rainbow river crossings',
        'Sorbet gondola',
        'Sundew sky parade',
      ].includes(o.name)
    )
      return []
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere()
    const { center, radius } = o.geometry.boundingSphere as T.Sphere
    const reach: Record<string, number> = {
      'Rally markers': 282,
      'Ribbon roadway': 955,
      'Sundew and Rainbow river crossings': 770,
      'Sorbet gondola': 664,
      'Sundew sky parade': 1910,
    }
    return [{ o, center, near: (radius + 190) ** 2, far: (radius + (reach[o.name] ?? 4200)) ** 2 }]
  })
  return (game: Game) => {
    const eye = stage.camera.position
    for (const { o, center, near, far } of runs) {
      const d = eye.distanceToSquared(
        o.name === 'Sorbet gondola' || o.name === 'Sundew sky parade' ? o.position : center,
      )
      if (o.name === 'Glacier slopes') detail(o.geometry, d)
      if (o.layers.isEnabled(ACTORS)) o.visible = d < far
      else o.layers.set(d > far ? SHADOW : d > near ? DETAILS : CITY)
    }
    trees(stage.camera, stage.planar)
    valley(game)
    cables(game.time)
  }
}
