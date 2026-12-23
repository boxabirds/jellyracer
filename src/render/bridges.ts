import * as T from 'three/webgpu'
import { District } from './district.ts'
import type { makeSigns } from './signs.ts'
import { onTrack, type Axis, type Skyway } from '../game/skyway.ts'
import { roadYaw } from '../game/ride.ts'
import { passHeight } from '../game/valley.ts'

type Tiles = ReturnType<typeof makeSigns>['tiles']
const iris = 0x493684,
  berry = 0xeb396a,
  mango = 0xff9e23,
  mint = 0x22e3c8,
  cream = 0xffefc6,
  plum = 0x79365c
const xyz = (p: Axis) => [p.x, p.y, p.z]
const sides = [-1, 1]
export function crossing(d: District, x: number, returning: boolean) {
  // The west crossing hangs from two parabolic candy cables. On the
  // return the cars pass through a tied arch with a clear view of town.
  d.at(x, 0)
  const gel = returning ? mint : berry
  for (const side of sides) {
    const xo = side * 10.38
    for (const z of [-451, -568]) {
      const h = passHeight(x, z)
      d.slab(xo, h * 0.5 - 1, z, 5.86, h + 1.36, 7, 1.9, 0.54, iris, -2)
      d.slab(xo, h - 1.95, z, 6.15, 1, 7.31, 1.91, 0.49, mango, -2)
      if (returning) {
        d.slab(xo, h + 0.994, z, 4.5, 5.37, 6.12, 1.51, 0.91, iris, -2)
        d.slab(xo, h + 2.12, z, 4.83, 0.57, 6.51, 1.51, 0.22, mango, 1.5)
      } else {
        d.slab(xo, h + 18, z, 3.08, 40, 5, 1.51, 1.43, gel, -2)
        for (let j = 0; j < 5; j++) d.slab(xo, h + 14 + j * 5, z, 3.26, 0.38, 5.2, 1.52, 0.13, cream, 1.7)
        d.ball(xo, h + 38, z, 2.14, 2.61, 2.14, mango, -2)
        d.ball(xo, h + 40.37, z, 0.61, 0.88, 0.61, cream, 3)
        d.rod([xo, h + 16, z], [0, h + 18.4, z], 1.04, iris, -2)
        d.rod([xo, h + 15.1, z], [0, h + 17.5, z], 0.159, cream, 2)
        d.rod([xo, h + 35, z], [0, h + 36.9, z], 1.17, gel, -2)
      }
    }
    const step = 3
    let prev: number[] | undefined
    for (let i = 0; i <= 79; i++) {
      const z = -391 - i * step
      const h = passHeight(x, z)
      const t = (-451 - z) / 117
      const center = t >= 0 && t <= 1
      const edge = Math.min(1, Math.max(-t, t - 1) * 2)
      const y = returning
        ? h + 2.5 + 34 * Math.max(0, 1 - (2 * t - 1) ** 2)
        : center
          ? 21 + 29 * (2 * t - 1) ** 2
          : 50 + (h + 1.73 - 50) * edge
      const point = [xo, y, z]
      if (prev && (!returning || (center && t > 0))) {
        d.rod(prev, point, returning ? 1.33 : 0.58, gel, -2)
        d.rod(
          [prev[0] - side * 0.45, prev[1] - 0.68, prev[2]],
          [xo - side * 0.45, y - 0.68, z],
          returning ? 0.24 : 0.125,
          cream,
          1.61,
        )
      }
      if (i % 2 === 0 && y > h + 2.71) {
        d.rod([xo, y, z], [side * 8.91, h + 0.31, z], 0.122, returning ? mango : mint, -2)
        d.ball(
          xo,
          y,
          z,
          returning ? 1.43 : 0.739,
          returning ? 1.43 : 0.739,
          returning ? 1.43 : 0.739,
          returning ? mint : cream,
          -2,
        )
      }
      if (returning && center && i % 5 === 0 && y > h + 13) {
        d.rod([xo, y, z], [0, y + 2, z], 0.268, iris, -2)
        d.rod([xo, y - 0.3, z], [0, y + 1.7, z], 0.093, mango, 1.9)
      }
      prev = point
    }
    // Piers on land, clear of the two shipping lanes.
    for (const z of [-401, -428, -596, -625]) {
      const h = passHeight(x, z)
      // Bury the whole cap in the deck, including its downhill edge.
      const top = Math.min(passHeight(x, z - 1.52), passHeight(x, z + 1.52)) - 0.68
      d.post(side * 6, top * 0.5 - 1.2, z, 1.52, top + 2.4, iris, -2)
      d.post(side * 6, h - 1.9, z, 1.75, 0.81, gel, -2)
    }
  }
  for (const z of [-451, -568]) {
    d.slab(0, passHeight(x, z) - 2.44, z, 24, 2.6, 4.62, 1.11, 0.78, iris, -2)
    d.slab(0, passHeight(x, z) - 1.38, z, 24.6, 0.53, 5.1, 1.13, 0.19, cream, 1.36)
  }
}

export function bridges(root: T.Group, city: T.Material, tiles: Tiles, track: Skyway) {
  const bridges = new District()
  crossing(bridges, 0, false)
  crossing(bridges, 240, true)
  const spans = new T.Mesh(bridges.geometry(), city)
  spans.name = 'Sundew and Rainbow river crossings'
  root.add(spans)
  const signs = new District()
  for (const [s, id] of [
    [419, 4],
    [792, 6],
    [1460, 7],
    [2952, 5],
    [3155, 8],
  ]) {
    const p = track.at(s),
      y = p.pos.y
    signs.at(p.pos.x, p.pos.z, -roadYaw(p))
    for (const side of sides) {
      signs.post(side * 9.54, y + 4.3, 0, 0.31, 13.1, plum, -2)
      signs.post(side * 9.54, y + 7.4, 0, 0.36, 2.94, mango, 1.21)
      signs.ball(side * 9.54, y + 10.88, 0, 0.602, 0.677, 0.602, cream, -2)
    }
    signs.rod([-9.58, y + 9.87, 0], [9.58, y + 9.87, 0], 0.29, plum, -2)
    signs.slab(0, y + 9.23, 0, 14.3, 4.03, 0.83, 0.41, 0.34, iris, -2)
    signs.slab(0, y + 7.31, 0, 13.86, 0.216, 0.72, 0.349, 0.093, mango, 1.84)
    signs.panel(0, y + 9.26, 0.441, 13.57, 3.395, tiles.travel[id], 0, 1.46)
  }
  const arches = new T.Mesh(signs.geometry(), city)
  arches.name = 'Bridge signs'
  root.add(arches)
  // Keep repeating rails in short blocks so both the mirror and main
  // camera can reject entire runs that are behind the car.
  const start = track.entry + 6,
    end = track.exit - 5
  const count = Math.ceil((end - start) / 6.95),
    step = (end - start) / count
  for (let k = 0; k < count; k += 26) {
    const d = new District()
    for (let i = k; i < Math.min(count, k + 26); i++) {
      const s = start + i * step
      const p = track.at(s),
        q = track.at(s + step)
      const bridge = p.pos.z > -644
      for (const side of sides) {
        const x = side * 8.93
        const a = onTrack(p, x, 1.15),
          b = onTrack(q, x, 1.15)
        d.at(0, 0)
        d.rod(xyz(a), xyz(b), bridge ? 0.156 : 0.11, bridge ? iris : 0xc08059, -2)
        if (bridge)
          d.rod(
            xyz(onTrack(p, x, 0.715)),
            xyz(onTrack(q, x, 0.715)),
            0.068,
            bridge ? mint : cream,
            bridge ? 0.98 : 0,
          )
        d.post(a.x, a.y - 0.547, a.z, 0.138, 1.77, bridge ? iris : plum, -2)
        d.post(a.x, a.y + 0.292, a.z, 0.167, 0.195, bridge ? cream : mango, 1.83)
        if (i % 7 === 0 && (bridge || s > 2550 || s < 1175)) {
          d.post(a.x, a.y + 1.38, a.z, 0.064, 3.11, plum)
          d.ball(a.x, a.y + 3.08, a.z, 0.319, 0.57, 0.319, cream, 2.54)
          d.post(a.x, a.y + 3.61, a.z, 0.27, 0.13, berry, -2)
        }
        if (p.section.turn === -side && i % 3 === 0 && p.section.end - s > 7) {
          const c = onTrack(p, side * 9.17, 2.73)
          d.at(c.x, c.z, -roadYaw(p) - side * 0.355)
          d.post(0, c.y - 1.08, 0, 0.083, 2.26, iris)
          d.box(0, c.y, 0, 1.72, 1.83, 0.198, iris, -2)
          for (const h of sides) {
            d.rod([side * 0.415, c.y + h * 0.604, 0.146], [-side * 0.31, c.y, 0.146], 0.161, 0xffc528, 1.76)
          }
        }
      }
    }
    const rail = new T.Mesh(d.geometry(), city)
    rail.name = 'Fences and bend markers'
    root.add(rail)
  }
}
