import * as T from 'three/webgpu'
import { belts, factory, splitZ } from '../game/candy.ts'
import { lines, pitch, die, shaft, type Line, type Pose } from '../game/moulds.ts'
import { smooth, TAU } from '../game/math.ts'
import type { Builder, InSight } from './candyworks.ts'
import { District } from './district.ts'
import { ACTORS, DETAILS } from './gpu.ts'
import { Batch, DynamicMesh, type Part } from './mesh.ts'

const steel = 0x241a46,
  grape = 0x592d8f,
  copper = 0xf88b4c,
  vanilla = 0xffefcc,
  lemon = 0xffd648
const colours = [0xff4064, 0x45f7c1, 0xff931c, 0xce63ff]
const sides = [-1, 1]
const { floor, roof } = factory

function machinery(add: Builder, line: Line) {
  const { y, count, at, side } = line
  const colour = colours[line.dye]
  const d = new District()
  for (let segment = 0; segment < count * 2; segment++) {
    const { x, z, yaw } = at(((segment + 0.5) * pitch) / 2)
    d.at(x, z, yaw)
    d.box(0, y - 1.22, 0, 6.23, 1.88, 6.2, steel, -2)
    for (const s of sides) {
      d.box(0, y - 1.87, s * 3.15, 6.24, 0.25, 0.36, colour, 1.97)
      d.box(0, y - 0.34, s * 3.15, 6.24, 0.5, 0.38, vanilla, 0.55)
      if (segment % 3 === 1 && y < 24) {
        d.post(0, (y + floor) * 0.5 - 1, s * 2.53, 0.38, y - floor, grape, -2)
        d.post(0, floor + 0.61, s * 2.53, 0.61, 1.26, copper, -2)
      }
    }
    for (let u = -2; u <= 2; u += 2) {
      d.rod([u, y - 0.42, -3.26], [u, y - 0.42, 3.26], 0.362, copper, -2)
      d.rod([u, y - 0.42, -side * 3.2], [u, y - 0.42, -side * 3.36], 0.25, lemon, 1.61)
    }
  }
  for (const m of [0, count * pitch]) {
    const { x, z, yaw } = at(m)
    d.at(x, z, yaw)
    const h = y + 8
    // The two ends of the loop disappear inside the feed and return cabinets.
    d.slab(0, (floor + y) * 0.5 - 1, 0, 7, y - floor + 1, 8, 1.17, 0.51, grape, -2, 2)
    for (const s of sides) {
      d.slab(0, y + 2.23, s * 3.72, 6.6, 10, 1.05, 0.49, 0.29, steel, -2, 2)
      d.box(0, y + 4.45, s * 4.24, 4.7, 2.4, 0.18, colour, 0.53)
      for (let j = -2; j <= 2; j++) d.box(j * 0.79, y + 4.44, s * 4.34, 0.255, 1.72, 0.19, steel)
    }
    d.slab(0, h, 0, 7.3, 2.75, 9, 1.64, 1.15, colour, -2)
    d.box(m === 0 ? -3.28 : 3.28, y + 3, 0, 0.61, 8.1, 7.25, steel)
    d.box(0, h - 1.36, 0, 7.24, 0.24, 7.39, vanilla, 1.87)
    d.post(0, h + 1.66, 0, 1.18, 1.18, steel, -2)
    d.ball(0, h + 2.44, 0, 0.8, 0.85, 0.8, lemon, 2.43)
  }
  // Syrup reservoir, sliding plunger guide, and a shaped brass nozzle.
  const { x, z, yaw } = at(die)
  d.at(x, z, yaw)
  d.post(0, (roof + y + 11) * 0.5, 0, 1.36, roof - y - 11, copper, -2)
  d.post(0, y + 13, 0, 3.25, 5.5, colour, -2)
  for (const v of [10.45, 14.91, 15.71]) {
    d.post(0, y + v, 0, 3.56, 0.73, steel, -2)
    d.post(0, y + v + 0.34, 0, 3.61, 0.22, vanilla, 2.06)
  }
  for (const s of sides) {
    d.post(2.07 * s, y + 12.64, -side * 2.43, 0.226, 5.6, lemon, 1.21)
    d.rod([s * 1.64, y + 12.23, side * 1.2], [s * 4.55, y + 12.23, side * 1.2], 0.51, copper, -2)
    d.post(s * 4.55, (y + floor + 12.23) * 0.5, side * 3.65, 0.54, y + 12.23 - floor, steel, -2)
    d.rod([s * 4.55, y + 12.23, side * 1.2], [s * 4.55, y + 12.23, side * 3.65], 0.54, steel, -2)
  }
  add(d, 'Gummy moulding line', DETAILS)
}

export const mixer = { x: 895, z: splitZ, r: 8.33, h: 27.2 }

// Counter-rotating sugar wheels above the kettle in the middle of the
// fork. The teeth are offset by half a pitch and the shafts feed a whisk.
function beaters(add: Builder, root: T.Group, city: T.Material) {
  const { x, z, h } = mixer
  const y = 41.6,
    r = 4.48,
    teeth = 16
  const frame = new District().at(x, z, -Math.PI / 2)
  frame.slab(0, y, 0, 18.52, 3.17, 3.55, 1.44, 0.84, steel, -2)
  frame.post(0, 49, 0, 2.07, 14, copper, -2)
  for (const side of sides) {
    frame.post(side * 6, 50, 0, 0.51, 12.63, steel, -2)
    frame.rod([side * 6, 44, 0], [side * 1.5, 39, 0], 0.55, vanilla, -2)
    frame.rod([side * r, y, 0], [side * r, y, 4.56], 0.66, steel, -2)
  }
  frame.post(0, y - 2.7, 0, 2.164, 3, grape, -2)
  frame.post(0, y - 4.25, 0, 2.2, 0.423, lemon, 1.65)
  add(frame, 'Mixer head', DETAILS)
  const wheels = sides.map((side) => {
    const c = side < 0 ? belts.outside.colour : belts.inside.colour
    const d = new District()
    d.part(new T.TorusGeometry(r - 0.72, 0.46, 7, 48), c, -2)
    d.part(new T.TorusGeometry(r - 0.81, 0.093, 5, 48), vanilla, 1.81, d.place(0, 0, 0.474))
    d.rod([0, 0, -0.66], [0, 0, 0.66], 1.21, c, -2)
    for (let i = 0; i < teeth; i++) {
      const a = (i * TAU) / teeth
      const u = Math.sin(a),
        v = Math.cos(a)
      d.rod([u * (r - 0.51), v * (r - 0.51), 0], [u * (r + 0.34), v * (r + 0.34), 0], 0.438, c, -2)
      if (i % 2 === 0) {
        d.rod([u, v, 0], [u * (r - 0.72), v * (r - 0.72), 0], 0.255, c, -2)
        d.ball(u * (r - 0.73), v * (r - 0.73), 0.48, 0.156, 0.156, 0.17, lemon, 1.78)
      }
    }
    const wheel = new T.Mesh(d.geometry(), city)
    wheel.position.set(x - 3.4, y, z + r * side)
    wheel.name = 'Sugar wheel'
    wheel.layers.set(DETAILS)
    root.add(wheel)
    return wheel
  })
  const d = new District()
  d.post(0, 8.46, 0, 0.855, 4.38, copper, -2)
  for (let i = 0; i < 6; i++) {
    d.at(0, 0, (i * TAU) / 6)
    d.rod([0, 8.4, 0.57], [0, 4.7, 5.86], 0.29, i % 2 ? vanilla : lemon, 0.75)
    d.rod([0, 4.7, 5.86], [0, -0.85, 4.21], 0.29, i % 2 ? vanilla : lemon, 0.75)
  }
  const whisk = new T.Mesh(d.geometry(), city)
  whisk.position.set(x, h, z)
  whisk.name = 'Taffy whisk'
  whisk.layers.set(DETAILS)
  root.add(whisk)
  return (time: number, open: boolean) => {
    whisk.visible = wheels[0].visible = wheels[1].visible = open
    if (!open) return
    const turn = time * 1.55
    whisk.rotation.y = turn
    for (const [i, wheel] of wheels.entries())
      wheel.rotation.set(0, -Math.PI / 2, sides[i] * turn + (i * Math.PI) / teeth, 'YXZ')
  }
}

// Each press and its trays share a shaft. A tray arrives at the
// end of the downstroke, catches a drop, and carries the bear away as the
// die retracts. There is no dependence on the renderer's frame rate.
export function production(add: Builder, root: T.Group, city: T.Material, jelly: T.Material, parts: Part[]) {
  const mix = beaters(add, root, city)
  for (const line of lines) machinery(add, line)
  const total = lines.reduce((n, l) => n + l.count, 0)
  const instances = (geometry: T.BufferGeometry, mat: T.Material, count: number, name: string) => {
    const mesh = new DynamicMesh(geometry, mat, count)
    mesh.name = name
    mesh.layers.set(ACTORS)
    root.add(mesh)
    return mesh
  }
  const candy = colours.map((c) =>
    instances(
      new Batch()
        .model(parts, {
          gel: [c, 4],
          fruit: [0xffc368, 4],
          nose: [0x290e38, 7],
          blush: [0xff2974, 5],
          shine: [0xfff6dd, 6],
        })
        .geometry(),
      jelly,
      total,
      'Pressed gummy bear',
    ),
  )
  const carrier = new District()
  carrier.slab(0, 0.173, 0, 6.61, 0.51, 5.31, 1.6, 0.19, grape, -2, 2)
  carrier.post(0, 0.454, 0, 2.449, 0.35, vanilla, 0.77)
  carrier.post(0, 0.596, 0, 2.18, 0.22, steel, -2)
  const trays = instances(carrier.geometry(), city, total, 'Moving moulds')
  const ram = new District()
  ram.post(0, 4.758, 0, 0.88, 7.48, vanilla, 0.38)
  ram.post(0, 1.217, 0, 2.46, 1.89, grape, -2)
  ram.post(0, 0.48, 0, 2.62, 0.329, lemon, 2.19)
  ram.post(0, 0, 0, 1.97, 0.65, copper, -2)
  const pistons = instances(ram.geometry(), city, lines.length, 'Gummy presses')
  const drop = new Batch().part(new T.SphereGeometry(1, 14, 10), 0xff9043, 4).geometry()
  const stream = instances(drop, jelly, lines.length, 'Syrup drops')
  const groups = [...candy, trays, pistons, stream]
  const matrix = new T.Matrix4(),
    p = new T.Vector3(),
    turn = new T.Quaternion(),
    up = new T.Vector3(0, 1, 0),
    size = new T.Vector3()
  const place = (mesh: DynamicMesh, q: Pose, y: number, yaw: number, w = 1, h = 1, l = w) => {
    p.set(q.x, y, q.z)
    turn.setFromAxisAngle(up, yaw)
    mesh.setMatrixAt(mesh.active++, matrix.compose(p, turn, size.set(w, h, l)))
  }
  return (time: number, eye: T.Vector3, open: boolean, see: InSight) => {
    mix(time, open)
    for (const g of groups) g.active = 0
    if (open) {
      for (const [index, line] of lines.entries()) {
        const { at, count, y, side, dye } = line
        const clock = shaft(time, index)
        const cycle = Math.floor(clock)
        const phase = clock - cycle
        const head = at(die)
        if ((head.x - eye.x) ** 2 + (head.z - eye.z) ** 2 < 220 ** 2) {
          const h = y + 8.55 - 4.92 * Math.exp(-11.65 * (1 - Math.cos(TAU * (phase - 0.5))))
          place(pistons, head, h, head.yaw)
          const dropTime = (phase + 0.79) % 1
          if (dropTime < 0.31) {
            const t = dropTime / 0.31
            place(stream, head, y + 8.32 - 6.86 * t * t, 0, 0.83, 1.25 + 0.51 * t)
          }
        }
        for (let i = 0; i < count; i++) {
          const m = (i + phase) * pitch
          const q = at(m)
          if ((q.x - eye.x) ** 2 + (q.z - eye.z) ** 2 > 193 ** 2 || !see(q.x, y + 3, q.z, 6)) continue
          place(trays, q, y, q.yaw)
          if (m < die) continue
          const release = smooth((m - die) / 4.1)
          const wobble = 1 + 0.069 * Math.sin(phase * TAU * 2 + m * 0.072) * Math.exp((die - m) * 0.017)
          const scale = 1.96 / Math.sqrt(wobble)
          const bear = candy[(dye + i - (cycle % 4) + 4) % 4]
          place(
            bear,
            q,
            y + 0.7,
            q.yaw + (side < 0 ? -0.77 : 0.77 - Math.PI),
            scale,
            1.96 * wobble * (0.19 + 0.81 * release),
            scale,
          )
        }
      }
    }
    for (const g of groups) {
      g.visible = g.active > 0
      if (g.visible) g.instanceMatrix.needsUpdate = true
    }
  }
}
