import * as T from 'three/webgpu'
import { factory, feed, liftX } from '../game/candy.ts'
import {
  arm,
  bridge,
  carryReach,
  forkReach,
  chutes,
  dispatch,
  docked,
  domino,
  dropAt,
  flavours,
  floorY,
  gapRadius,
  rollHeight,
  shuttles,
  stacks,
  tippedAt,
  vats,
  workers,
} from '../game/works.ts'
import { distance, mod, random, smooth, TAU } from '../game/math.ts'
import type { Game } from '../game/game.ts'
import { seeProduction } from './headroom.ts'
import { District } from './district.ts'
import { cast, wardrobe, type Visitor } from './crowd.ts'
import { barrier, fixtures, rotatingSpan, warehouseSigns } from './plant.ts'
import { Batch, DynamicMesh, sculta } from './mesh.ts'
import { ACTORS } from './gpu.ts'
import type { Stage } from './stage.ts'
const ink = 0x271e43,
  yellow = 0xffac22,
  steel = 0x776993,
  cream = 0xffedbb
const sides = [-1, 1]

function tote(c: number) {
  const d = new District()
  d.slab(0, 0, 0, 1.92, 1.54, 1.84, 0.26, 0.14, c, -2)
  for (const s of sides) {
    d.slab(0, s * 0.66, 0, 1.978, 0.164, 1.91, 0.25, 0.051, ink, -2)
    d.box(0, 0, 0.927 * s, 0.86, 0.77, 0.037, cream, 0.19)
    d.ball(0, -0.04, 0.953 * s, 0.24, 0.24, 0.042, c, 0.61)
    d.box(0.976 * s, 0.16, 0, 0.022, 0.23, 0.57, ink)
    d.box(0.98 * s, -0.11, 0, 0.023, 0.089, 1.49, cream, 0.45)
    for (const k of sides) d.box(s * 0.78, 0, k * 0.903, 0.12, 1.34, 0.053, cream, -2)
  }
  return d
}

function carriage() {
  const d = new District()
  for (const s of sides) {
    d.box(s * 0.69, 0.91, 1.74, 0.17, 1.79, 0.14, steel, -2)
    d.box(s * 0.55, 0, 2.59, 0.25, 0.16, 1.86, ink, -2)
    d.box(s * 0.55, 0, 3.45, 0.26, 0.17, 0.21, yellow, 0.74)
  }
  for (const h of [0.19, 0.96, 1.63]) d.box(0, h, 1.76, 1.78, 0.17, 0.17, ink, -2)
  return d
}
function hardhat() {
  const d = new District()
  d.ball(0, 1.314, 0, 0.54, 0.31, 0.51, yellow, -2)
  d.ball(0, 1.32, 0.159, 0.602, 0.055, 0.55, yellow, -2)
  d.box(0, 1.443, 0.448, 0.267, 0.135, 0.041, cream, 0.9)
  for (const s of sides) d.ball(0.604 * s, 0.777, 0.035, 0.105, 0.185, 0.177, ink, -2)
  d.slab(0, 0.304, 0, 1.347, 0.173, 1.31, 0.635, 0.069, yellow, 0.47)
  return d
}
function lamp(c: number) {
  const d = new District()
  d.ball(0, 0, 0, 1, 1, 1, c, 3.71)
  return d
}
function warning() {
  const d = new District()
  d.part(new T.RingGeometry(2.62, 3.41, 36).rotateX(-Math.PI / 2), 0xff3d23, 2.47)
  for (const s of sides) d.box(0, 0.021, 0, 4, 0.021, 0.42, 0xff5f28, 1.53, s * 0.82)
  return d
}

export async function buildFloor(stage: Stage, city: T.Material, jelly: T.Material, visitors: Visitor[]) {
  const root = new T.Group()
  root.name = 'Candyworks • production floor'
  root.visible = false
  fixtures(root, city, warehouseSigns())
  const draws: DynamicMesh[] = []
  const pose = new T.Object3D()
  const instances = (source: Batch, n: number, name: string, material = city) => {
    const mesh = new DynamicMesh(source.geometry(), material, n)
    mesh.layers.set(ACTORS)
    mesh.name = name
    root.add(mesh)
    draws.push(mesh)
    mesh.active = 0
    return mesh
  }
  type Draw = ReturnType<typeof instances>
  function put(mesh: Draw, x: number, y: number, z: number, yaw = 0, w = 1, h = w, d = w) {
    pose.position.set(x, y, z)
    pose.rotation.set(0, yaw, 0)
    pose.scale.set(w, h, d)
    pose.updateMatrix()
    mesh.setMatrixAt(mesh.active++, pose.matrix)
  }
  const trucks = instances(
    new Batch().model(await sculta('forklift'), {
      lemon: [yellow, -2],
      bumper: [ink, -2],
      dark: [0x372444, -2],
      plum: [0xbb3975, -2],
      tire: [0x171323, 0],
      rim: [cream, -2],
      white: [0xffffff, 2.9],
      tail: [0xff1d50, 2.3],
      amber: [yellow, 2.1],
      cream: [cream, 0.39],
    }),
    shuttles.length,
    'Gumdrop fork trucks',
  )
  const forks = instances(carriage(), shuttles.length, 'Pallet lifts')
  const hats = instances(hardhat(), workers.length + shuttles.length, 'Crew helmets')
  const gates = instances(barrier(), 2, 'Closed exits')
  const arms = instances(rotatingSpan(), vats.length, 'Syrup transfer arms')
  const care = instances(warning(), chutes.length, 'Falling cargo warning')
  const red = instances(lamp(0xff4222), vats.length * 4, 'Kicker armed')
  const green = instances(lamp(0x2dffc3), vats.length * 4, 'Bridge aligned')
  const load = flavours.map((c) => instances(tote(c), 80, 'Jam crates'))
  const gel = flavours.map((c) =>
    instances(new Batch().part(new T.SphereGeometry(1, 12, 8), c, 4), 160, 'Boiling syrup', jelly),
  )
  const shade = new T.MeshBasicMaterial({
    color: 0x130626,
    transparent: true,
    opacity: 0.41,
    depthWrite: false,
  })
  const shadows = instances(
    new Batch().part(new T.CircleGeometry(1, 14).rotateX(-Math.PI / 2), ink),
    160,
    'Equipment shadows',
    shade,
  )
  const rnd = random(43)
  const pearls = Array.from({ length: 58 }, () => ({
    a: TAU * rnd(),
    r: Math.sqrt(rnd()) * 0.95,
    size: 0.31 + 1.55 * rnd(),
    phase: rnd(),
    rate: 0.3 + 0.53 * rnd(),
  }))
  const axis = new T.Vector3()
  // Open stacks glisten above the lid and drip over all four sides. The
  // spill travels with the upper tote until that tote lands on its side.
  const overflow = [
    [0, 0.85, 0, 1.03, 0.38, 1],
    ...sides.flatMap((s) => [
      [s * 0.47, 0.66, s * 0.92, 0.33, 0.36, 0.2],
      [s * 0.47, 0.42, s * 0.976, 0.14, 0.43, 0.12],
      [s * 0.94, 0.68, -s * 0.26, 0.19, 0.31, 0.36],
      [s * 1.012, 0.32, -s * 0.26, 0.14, 0.54, 0.15],
    ]),
  ].map(([x, y, z, w, h, d]) => new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z))
  const syrupPose = new T.Matrix4()
  stage.scene.add(root)
  function visitor(
    i: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    size: number,
    stride: number,
    age = Infinity,
    air = 0,
  ) {
    const turn = age < 1.65 ? Math.sin(age * 5.6) * 0.54 : 0
    visitors.push({
      x,
      y,
      z,
      yaw,
      scale: size,
      kind: i % cast.length,
      tone: i % wardrobe.length,
      tilt: 0,
      ground: y - air,
      phase: i * 0.49,
      stride,
      compression: 0,
      lean: turn,
      cooldown: Math.max(0, 0.91 - age),
      cheer: false,
    })
    if (!turn) put(hats, x, y, z, yaw, size)
  }
  return (game: Game) => {
    const eye = stage.camera.position
    root.visible = seeProduction(eye)
    if (!root.visible) return
    const t = game.railTime
    // Keep the chase boom clear when a loader crosses just behind us.
    // Nothing in front of the bonnet is hidden, including in the cabin.
    const car = game.viewCar
    const bx = car.x - eye.x,
      bz = car.z - eye.z
    const len2 = bx * bx + bz * bz
    const blocking = (x: number, z: number, r: number, h: number) => {
      if (!car.onFloor || len2 < 2) return false
      const f = ((x - eye.x) * bx + (z - eye.z) * bz) / len2
      if (f > 1 || f < -r / Math.sqrt(len2)) return false
      const u = Math.max(0, f)
      if (eye.y + (car.elevation + 1 - eye.y) * u > floorY + h + 0.43) return false
      return (x - eye.x - bx * u) ** 2 + (z - eye.z - bz * u) ** 2 < r * r
    }
    for (const d of draws) d.active = 0
    if (game.tag || (car.onFloor && eye.x > factory.west + 5))
      put(gates, factory.west + 3.92, floorY, feed, Math.PI / 2)
    if (game.tag) put(gates, liftX + 8.5, floorY, 1326, Math.PI / 2)
    for (const v of vats) {
      const theta = arm(v, t)
      put(arms, v.x, floorY, v.z, -theta)
      const lights = docked(v, t) ? green : red
      for (const s of sides)
        for (const k of sides) {
          const a = s * (gapRadius + 1),
            b = k * 9.31
          put(lights, v.x + (v.axis ? b : a), floorY + 4.32, v.z + (v.axis ? a : b), 0, 0.532, 0.61, 0.532)
        }
      if (distance(eye, v) > 156) continue
      for (const b of pearls) {
        const phase = mod(t * b.rate + b.phase, 1)
        const a = b.a + 0.021 * t
        const x = v.x + Math.cos(a) * b.r * v.r,
          z = v.z + Math.sin(a) * b.r * v.r
        if (bridge(v, { x, z }, t) !== 'syrup') continue
        const r = b.size * Math.sqrt(phase) * smooth((1 - phase) * 6.8)
        put(
          gel[v.dye],
          x,
          floorY + 0.15 + 3.6 * Math.max(0, phase - 0.68),
          z,
          0,
          r,
          r * (0.61 + phase * 0.47),
          r,
        )
      }
    }
    for (const p of stacks) {
      if (distance(eye, p) > 204) continue
      const age = tippedAt(game.plant.topples, p.id, t)
      for (let i = 0; i < 4; i++) {
        const q = domino(p, i, age)
        if (blocking(q.x, q.z, 1.33, q.y + 0.89)) continue
        const y = floorY + rollHeight(q.x, q.z)
        pose.position.set(q.x, y + q.y, q.z)
        pose.quaternion.setFromAxisAngle(axis.set(p.dz, 0, -p.dx), q.angle)
        pose.scale.setScalar(q.scale)
        pose.updateMatrix()
        const mesh = load[p.dye]
        mesh.setMatrixAt(mesh.active++, pose.matrix)
        if (i === 3 && p.open && age < 0.66) {
          const syrup = gel[p.dye]
          for (const drip of overflow) {
            syrupPose.multiplyMatrices(pose.matrix, drip)
            syrup.setMatrixAt(syrup.active++, syrupPose)
          }
        }
        if (i === 0 || age >= 0) put(shadows, q.x, y + 0.036, q.z, 0, q.scale * 1.32, 0.1, q.scale * 1.27)
      }
    }
    function pallet(dye: number, x: number, y: number, z: number, yaw: number, scale = 1) {
      put(load[dye], x, y, z, yaw, 0.91 * scale)
      put(gel[dye], x, y + 0.89 * scale, z, yaw, 0.72 * scale, 0.46 * scale, 0.72 * scale)
    }
    for (const [i, line] of shuttles.entries()) {
      const q = dispatch(line, i, t)
      if (distance(q, eye) > 174) continue
      const { x, z, yaw } = q
      const y = floorY + rollHeight(x, z)
      const dx = Math.sin(yaw),
        dz = Math.cos(yaw)
      if (blocking(x, z, 2.2, 4.76) || blocking(x + dx * 2.38, z + dz * 2.38, 1.44, 3.5)) continue
      put(shadows, x, y + 0.031, z, yaw, 1.52, 0.01, 2.58)
      put(trucks, x, y, z, yaw)
      const h = y + 0.21 + q.lift * 1.23
      put(forks, x, h, z, yaw)
      if (q.loaded) pallet(line.dye, x + dx * forkReach, h + 0.74, z + dz * forkReach, yaw)
      visitor(i + 6, x - dx * 0.25, y + 1.49, z - dz * 0.25, yaw, 1.12, 0)
    }
    for (const [i, w] of workers.entries()) {
      const q = game.plant.worker(i, t)
      if (distance(q, eye) > 109 || blocking(q.x, q.z, 1.38, q.y + 3.13)) continue
      const { x, z, yaw } = q
      const y = floorY + rollHeight(x, z) + q.y
      const size = 1.43 + 0.11 * (i % 4)
      visitor(i, x, y, z, yaw, size, t * 6 + i, q.age, q.y)
      if (w.job > 1) continue
      const line = shuttles[w.line]
      const facing = Math.atan2(line.x1 - line.x, line.z1 - line.z)
      const direction = facing + Math.PI * (w.job - 0.5)
      const dx = Math.sin(direction) * carryReach,
        dz = Math.cos(direction) * carryReach
      if (q.carrying) pallet(line.dye, x + dx, y + 0.95 + q.lift * 0.51, z + dz, facing)
      if (q.waiting) {
        const gx = w.x1 + dx,
          gz = w.z1 + dz
        pallet(line.dye, gx, floorY + rollHeight(gx, gz) + 0.95 * q.waiting, gz, facing, q.waiting)
      }
    }
    for (const p of chutes) {
      const { age, height, warning } = dropAt(p, t)
      const y = floorY + rollHeight(p.x, p.z)
      if (warning || age < 1.25) put(care, p.x, y + 0.14, p.z, 0, 0.91 + 0.08 * Math.cos(20 * t))
      if (age < 1.05 && !blocking(p.x, p.z, 1.32, height + 1.62))
        pallet(p.dye, p.x, y + height + 0.8, p.z, t * 2)
      if (age >= 1 && age < 2.12) {
        const dt = age - 1
        const r = (1 + 3.64 * smooth(dt * 5)) * smooth((1.12 - dt) * 1.73)
        put(gel[p.dye], p.x, y + 0.055, p.z, 0, r, Math.max(0.04, 0.6 - dt), r)
        for (let k = 0; k < 9; k++)
          put(
            gel[p.dye],
            p.x + r * Math.cos(k * 2.39),
            y + 0.08 + Math.max(0, dt * (7 + (k % 4) - 14 * dt)),
            p.z + r * Math.sin(k * 2.39),
            0,
            r * 0.095,
          )
      }
    }
    for (const car of game.drivers) {
      if (!car.syrup || car === game.viewCar || distance(eye, car) > 100) continue
      for (let i = 0; i < 7; i++) {
        const r = Math.min(0.83, car.syrup * 1.48)
        put(
          gel[car.dye],
          car.x + 0.7 * Math.sin(i * 4),
          car.elevation + 1.08,
          car.z + 0.7 * Math.cos(i * 4),
          car.heading,
          r,
          r * 0.84,
          r,
        )
      }
    }
    for (const d of draws) {
      d.visible = !!d.active
      if (d.visible) d.instanceMatrix.needsUpdate = true
    }
  }
}
