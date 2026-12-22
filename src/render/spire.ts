import * as T from 'three/webgpu'
import { onTrack, spire, targetZ, quay, exitGateZ, type Axis, type Skyway } from '../game/skyway.ts'
import { arcade } from '../game/mall.ts'
import { islands } from '../game/harbour.ts'
import { mix, smooth, TAU } from '../game/math.ts'
import { ACTORS } from './gpu.ts'
import { District } from './district.ts'
import { Batch } from './mesh.ts'
import type { Tile } from './signs.ts'

const ink = 0x26154a,
  ice = 0x51ffed,
  pearl = 0xffe7fb,
  grape = 0x7e40fc,
  berry = 0xff2273,
  gold = 0xffcc4c
const ring = new T.TorusGeometry(1, 0.01, 7, 76).rotateX(Math.PI / 2)
function halo(d: District, x: number, y: number, z: number, r: number, h: number, c: number, k: number) {
  d.part(ring, c, k, d.place(x, y, z, r, h * 50, r))
}

// The raised streets meet the pier at the back of Mochi Mall. Author the
// outline in (world X, -world Z) so the notch follows its southern edge.
export function spirePaving() {
  const { west, east, north, south } = islands.spire
  const ground = new T.Shape()
  ground.moveTo(west, -south)
  ground.lineTo(west, -north)
  ground.lineTo(east, -north)
  ground.lineTo(east, -south)
  ground.lineTo(arcade.right, -south)
  ground.lineTo(arcade.right, -arcade.back)
  ground.lineTo(arcade.left, -arcade.back)
  ground.lineTo(arcade.left, -south)
  ground.closePath()
  const pit = new T.Path()
  pit.absellipse(0, -targetZ, spire.width, spire.reach, 0, Math.PI * 2, false, 0)
  ground.holes.push(pit)
  return new T.ShapeGeometry(ground, 52).rotateX(-Math.PI / 2)
}

function shaft(
  root: T.Group,
  road: T.Material,
  city: T.Material,
  track: Skyway,
  tiles: Record<string, Tile[]>,
) {
  // Loft the horizontal opening into an almost vertical, banked pipe.
  // Ease its rotation over the same distance as the flight correction.
  const d = new District(),
    lining = new Batch()
  const mouth = track.gap!.end
  const sides = 56,
    segments = 48
  const trim = (i: number, j: number) => {
    const t = i / segments
    const angle = (TAU * j) / sides
    const frame = track.at(mouth + t * 141)
    const extent = mix(spire.width, 11.28, t) + 5.7 * Math.sin(t * Math.PI)
    const x = Math.sin(angle) * extent,
      b = Math.cos(angle)
    const pitch = smooth(t) * Math.acos(-frame.up.z)
    const radius = (1 - t) * spire.reach + 10.17 * t
    const y = Math.sin(pitch) * radius * b
    const z = -Math.cos(pitch) * radius * b
    return {
      x,
      y: frame.pos.y + y + (0.13 + 4.5 * smooth(t)) * frame.up.y,
      z: frame.pos.z + z + 4.5 * smooth(t) * frame.up.z,
    }
  }
  const xyz = (p: Axis) => [p.x, p.y, p.z]
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const s = mouth + t * 141
    const frame = track.at(s)
    for (let j = 0; j <= sides; j++) {
      const angle = (TAU * j) / sides
      const a = trim(i, j)
      const n = lining.pos.length / 3
      lining.pos.push(a.x, a.y, a.z)
      lining.norm.push(-Math.sin(angle), -Math.cos(angle) * frame.up.y, -Math.cos(angle) * frame.up.z)
      lining.uv.push((angle > Math.PI ? angle - TAU : angle) * 11.2, s)
      lining.rgba.push(0.196, 0.243, 0.65, 2)
      if (i > 0 && j > 0) lining.indices.push(n - 1, n, n - sides - 2, n - sides - 2, n, n - sides - 1)
      if (!(i % 6) && j < sides) {
        const c = i === 0 ? gold : (i / 6) % 2 ? ice : berry
        d.rod(xyz(a), xyz(trim(i, j + 1)), i === 0 ? 0.74 : 0.163, c, 2.1)
      }
      if (i > 0 && j % 7 === 0 && j < sides) d.rod(xyz(a), xyz(trim(i - 1, j)), 0.16, ice, 1.32)
    }
  }
  const tunnel = new T.Mesh(lining.geometry(), road)
  tunnel.layers.set(ACTORS)
  tunnel.userData.local = true
  root.add(tunnel)
  // Floodlit perimeter, aiming marks and striped landing apron.
  d.at(0, targetZ)
  for (let i = 0; i < 3; i++) {
    const rx = spire.width + 3 + i * 4,
      rz = spire.reach + 3 + i * 4
    d.part(ring, [berry, ice, pearl][i], i === 2 ? 1.14 : 3.6, d.place(0, 0.38, 0, rx, 22, rz))
  }
  for (let i = 0; i < 48; i++) {
    const a = (TAU * i) / 48
    const x = Math.sin(a) * (spire.width + 13),
      z = Math.cos(a) * (spire.reach + 13)
    const color = i % 2 ? ice : gold
    d.box(x, 0.33, z, 1.66, 0.35, i % 3 ? 2.6 : 6.22, color, 1.48, a)
    if (i % 4 === 2) {
      d.post(x, 4.3, z, 0.51, 8.54, ink)
      d.post(x, 6.13, z, 0.58, 4.3, color, 2.15)
      d.ball(x, 8.61, z, 0.86, 0.88, 0.86, pearl, 3.3)
    }
  }
  for (const dir of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const x = (41 + i * 9) * dir
      for (const sign of [-1, 1]) d.rod([x, 0.38, 0], [x + dir * 5, 0.38, sign * 6], 1, ice, 2.6)
    }
  // The aperture occupies a freight terminal. Set the service blocks
  // back from the lane where a missed jump can hit and bounce.
  for (const side of [-1, 1])
    for (let j = -3; j <= 3; j++) {
      const z = targetZ + j * 61
      const x = side * (j % 2 ? 65 : 73)
      const hue = j % 2 === 0 ? ice : berry
      const height = 4.85 + ((j + 4) % 3) * 3.21
      d.at(x, z, side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5)
      d.slab(0, height * 0.5, 0, 44, height, 38, 6.47, 1.37, 0x3b296a, -3, 3)
      d.slab(0, height - 0.66, 0, 44.7, 0.385, 38.7, 6.71, 0.122, hue, 1.84, 3)
      d.panel(0, height * 0.55, 19.02, 23, 3.35, tiles.travel[1], 0, 1.37)
      d.slab(0, height + 0.4, 1, 36, 1.59, 24, 4.33, 0.629, 0x271937, -2)
      for (let k = -1; k <= 1; k++) {
        const dx = k * 11.4
        d.post(dx, height + 2, 3, 4.4, 3.18, ink, -2)
        halo(d, dx, height + 3.2, 3, 4.39, 0.43, hue, 1.92)
        d.ball(dx, height + 3.4, 3, 4.27, 2.91, 4.27, k === 0 ? grape : hue)
        for (const sign of [-1, 1]) d.box(dx, height + 1.23, 1 + sign * 10, 8.91, 0.08, 0.14, pearl, 1.64)
      }
    }
  const shaftWall = new T.Mesh(d.geometry(), city)
  shaftWall.userData.local = true
  root.add(shaftWall)
}

function waterfront(root: T.Group, city: T.Material, track: Skyway, tiles: Record<string, Tile[]>) {
  const { x, archZ, portalZ, endZ, half, jointZ } = quay
  const d = new District().at(x, 0)
  const road = (z: number) => track.at(track.returnStation(z)).pos.y
  const roofStart = archZ - 8
  const roofMid = (roofStart + portalZ) / 2
  // A flat portal below the cross street overlaps the last tunnel hoop.
  // Use closed solids so the walls meet the deck from either direction.
  d.box(0, -0.35, roofMid, 26, 0.68, portalZ - roofStart, ink)
  for (let z = archZ; z < portalZ - 1; z += 4.1) {
    d.slab(0, -0.728, z, 19.04, 0.24, 0.66, 0.318, 0.099, 0x534477, -2)
    for (const side of [-1, 1]) {
      d.box(side * 5.64, -0.862, z, 4.34, 0.112, 0.323, pearl, 2.36)
      d.rod([side * 7.85, -0.68, z], [side * half, -2.51, z], 0.236, grape, -2)
    }
  }
  d.slab(0, -0.44, portalZ - 0.31, 22, 0.84, 1.12, 0.5, 0.22, grape, -2)
  d.box(0, -0.887, portalZ - 0.146, 18.96, 0.096, 0.24, ice, 1.87)
  d.at(x, portalZ, Math.PI)
  d.slab(0, 1.294, 0, 20.93, 2.58, 1.11, 0.48, 0.31, ink, -2)
  d.panel(0, 1.284, 0.574, 9.17, 2.164, tiles.travel[3], 0, 1.69)
  d.panel(0, 1.284, -0.574, 9.17, 2.164, tiles.travel[3], Math.PI, 1.69)
  for (const side of [-1, 1]) {
    d.box(side * 7.04, 1.19, 0.61, 4.25, 0.152, 0.121, side < 0 ? ice : berry, 2.09)
  }
  d.at(x, 0)
  for (const side of [-1, 1]) {
    const tint = side < 0 ? berry : ice
    const start = archZ - 12
    const span = endZ - start
    // The top edge is flush with the sidewalks. A recessed light run and
    // a continuous raised kerb follow the vertical curve of the road.
    d.box(side * (half + 1.17), -10.06, endZ - span / 2, 2.47, 20.08, span, 0x44336c, -2)
    d.slab(side * (half + 0.48), 0.24, (portalZ + endZ) / 2, 1.27, 0.669, endZ - portalZ, 0.3, 0.16, ink, -2)
    d.slab(
      side * (half + 0.42),
      0.604,
      (portalZ + endZ) / 2,
      1.08,
      0.136,
      endZ - portalZ,
      0.29,
      0.053,
      tint,
      1.77,
    )
    for (let i = 0; i < 27; i++) {
      const za = start + (i * span) / 27,
        zb = start + ((i + 1) * span) / 27
      const ya = road(za),
        yb = road(zb)
      const xx = side * (half - 0.22)
      d.rod([xx, ya + 0.25, za], [xx, yb + 0.25, zb], 0.458, ink, -2)
      d.rod([xx - side * 0.3, ya + 0.452, za], [xx - side * 0.3, yb + 0.452, zb], 0.098, tint, 2.23)
      if (ya < -1.26) {
        d.box(xx, ya * 0.5, za, 0.243, -ya, 0.29, 0x514c8b, -2)
        d.box(xx - side * 0.138, ya * 0.5, za, 0.079, -ya * 0.57, 0.141, pearl, 1.41)
        d.rod([xx, ya * 0.38, za], [xx, yb * 0.38, zb], 0.072, tint, 1.7)
      }
    }
  }
  // Expansion joint where the illuminated deck hands off to asphalt.
  const joint = track.at(track.returnStation(jointZ))
  const crossing = new District()
  crossing.box(0, 0.024, 0, 17.75, 0.089, 0.62, ink)
  for (const sign of [-1, 1]) crossing.box(0, 0.075, sign * 0.223, 17.77, 0.022, 0.085, pearl, 1.72)
  const strip = new T.Mesh(crossing.geometry(), city)
  strip.position.copy(joint.pos)
  strip.rotation.x = -Math.asin(joint.forward.y)
  root.add(strip)
  const shell = new T.Mesh(d.geometry(), city)
  shell.name = 'Peach Heights underpass'
  root.add(shell)

  // Retractable jelly bollards face incoming city traffic. They are
  // lowered for cars climbing out of the tunnel on its own roadbed.
  const stop = new District().at(x, exitGateZ - 0.36)
  for (let i = -4; i <= 4; i++) {
    const xx = i * 2.07
    stop.slab(xx, 0.37, 0, 2.045, 0.87, 0.728, 0.31, 0.26, ink, -2)
    stop.slab(xx, 0.51, 0, 2.03, 0.142, 0.776, 0.248, 0.05, berry, 2.08)
    if (i % 3) {
      for (const h of [-1, 1])
        stop.rod(
          [xx - 0.225, 0.47 + 0.21 * h, 0.405],
          [xx + 0.225, 0.47 - 0.21 * h, 0.405],
          0.074,
          pearl,
          1.2,
        )
    } else {
      stop.post(xx, 0.98, 0, 0.144, 1.044, grape, -2)
      stop.ball(xx, 1.52, 0, 0.84, 0.84, 0.23, pearl, 1.2)
      stop.ball(xx, 1.52, 0.074, 0.754, 0.754, 0.239, 0xf21349, 1.41)
      stop.slab(xx, 1.52, 0.326, 1.068, 0.225, 0.076, 0.035, 0.032, pearl, 2.5)
    }
  }
  const bollards = new T.Mesh(stop.geometry(), city)
  bollards.name = 'Peach Heights exit only'
  bollards.layers.set(ACTORS)
  root.add(bollards)
  return bollards
}

// At a 41° bank, "down" in road coordinates points well away from the
// tower. Lay out the foundations in world space, then use the banked
// frame only at the bearing that meets the underside of the road.
export function buildSpirePiers(d: District, track: Skyway) {
  const spiral = track.points.filter((p) => p.section.kind === 'spiral')
  const start = spiral[0].section.start
  const end = spiral.at(-1)!.s
  const bays = 12
  const column = (x: number, z: number, top: number, r: number) => {
    // The pile goes through the flared base and below the quay or water.
    d.post(x, (top - 1) / 2, z, r, top + 3, 0x352663, -2)
    d.slab(x, 0.64, z, 4.6 * r, 3.1, 4.6 * r, 2.25 * r, 0.92, ink, -2, 4)
    d.post(x, 2.16, z, r * 1.85, 0.37, ice, 1.75)
    d.post(x, 2.71, z, r * 1.52, 0.87, grape, -2)
  }
  const brace = (foot: Axis, s: number, colour: number) => {
    const p = track.at(s)
    const xyz = (v: Axis) => [v.x, v.y, v.z]
    const a = xyz(onTrack(p, -6.64, -1.65))
    const b = xyz(onTrack(p, 6.64, -1.65))
    d.rod(a, b, 0.87, ink, -2)
    d.rod(xyz(foot), a, 1.07, 0x46338a, -2)
    d.rod(xyz(foot), b, 0.6, colour, 1.44)
  }
  const collar = (p: Axis, r: number, colour: number) => {
    d.post(p.x, p.y, p.z, r + 0.47, 3.35, ink, -2)
    d.post(p.x, p.y - 1.32, p.z, r + 0.55, 0.44, colour, 1.9)
    d.post(p.x, p.y + 1.4, p.z, r + 0.5, 0.22, pearl, 1.6)
  }
  // Each column supports two turns. Pair the brackets by polar angle
  // because the change in grade makes equal road distances misalign.
  const count = bays * 2
  for (let i = 0; i < bays; i++) {
    const a = (TAU * i) / bays
    const radius = spiral[0].section.radius - 18
    const x = spire.x - radius * Math.cos(a)
    const z = spire.z - radius * Math.sin(a)
    let top = 0
    for (let k = i; k <= count; k += bays) {
      const seats = [k - 0.25, k + 0.25]
        .filter((j) => j > 0 && j < count)
        .map((j) => spiral[Math.round((spiral.length * j) / count) - 1])
      top = Math.min(...seats.map((p) => p.pos.y - 14 - 16 * Math.abs(p.right.y)))
      const hub = { x, y: top, z }
      const colour = k < bays ? berry : ice
      collar(hub, 1.68, colour)
      for (const p of seats) brace(hub, p.s, colour)
    }
    column(x, z, top, 1.68)
  }
  // The high straight starts above two lower roads. Place the launch
  // columns in the open strip west of both turns and the terminal.
  const span = track.gap!.start - end
  for (let i = 1; i <= 4; i++) {
    const s = end + (span * i) / 4 - 9
    const { x, y, z } = track.at(s).pos
    const hub = { x: x - 12.5, y: y - 19, z }
    column(hub.x, z, hub.y, 2.04)
    collar(hub, 2.04, gold)
    for (const sign of [-1, 1]) brace(hub, s + sign * 8, ice)
  }
  // Carry Pearl Bridge from the end of the ramp foundation to the helix.
  for (let s = start - 48; s > track.entry + 72; s -= 46) {
    const { x, y, z } = track.at(s).pos
    const hub = { x, y: Math.max(1, y - 11), z }
    column(x, z, hub.y, 1.56)
    if (hub.y > 5) collar(hub, 1.56, berry)
    brace(hub, s, ice)
  }
}

export function buildSpire(
  group: T.Group,
  city: T.Material,
  mat: T.Material,
  tiles: Record<string, Tile[]>,
  track: Skyway,
) {
  shaft(group, mat, city, track, tiles)
  const bollards = waterfront(group, city, track, tiles)
  const d = new District().at(spire.x, spire.z)
  // Stacked rings of hotel rooms around a glowing core with a revolving
  // observation deck and a pearl suspended on the roof.
  const radius = 56
  d.slab(0, 88, 0, 108, 182, 108, 51, 4.73, 0x51419c, -4, 16)
  for (let floor = 0; floor < 9; floor++) {
    const y = 6 + 19.72 * floor
    const r = radius + Math.sin(floor * 1.7) * 4
    d.slab(0, y, 0, 2 * r, 7.35, 2 * r, r - 0.01, 2.87, floor % 2 ? 0x6846bb : 0x4143b1, -2, 18)
    halo(d, 0, y - 0.54, 0, r + 0.05, 1.57, floor % 2 ? ice : berry, 2.06)
    halo(d, 0, y - 1.7, 0, r, 0.54, pearl, 1.55)
    for (let j = 0; j < 20; j++) {
      const a = (TAU * (j + 0.38)) / 20
      const x = Math.sin(a) * (r - 1.12),
        z = Math.cos(a) * (r - 1.12)
      d.post(x, y + 6.2, z, 0.787, 15, grape, -2)
      if (j % 4 === 0) d.panel(x, y + 9.41, z, 12.17, 10.74, tiles.poster[(j / 4 + floor) % 8], a, 1.76)
    }
  }
  d.post(0, 179.1, 0, 60, 5.78, ink)
  halo(d, 0, 181.31, 0, 60, 1.33, gold, 1.57)
  d.ball(0, 185.1, 0, 41, 10, 41, grape)
  d.ball(0, 205.1, 0, 18.4, 18.4, 18.4, 0xff97f3)
  d.ball(-5.23, 211, 16.56, 3.24, 4.48, 2.75, pearl, 1.7)
  for (let j = 0; j < 6; j++) halo(d, 0, 191 + 0.9 * j, 0, 29 + j * 1.74, 0.41, j % 2 ? ice : berry, 1.77)
  group.add(new T.Mesh(d.geometry(), city))
  const rotating = new District()
  for (let j = 0; j < 16; j++) {
    const a = (j * TAU) / 16
    const x = Math.sin(a) * 61,
      z = Math.cos(a) * 61
    rotating.box(x, 178.65, z, 23.93, 4.73, 1.29, ink, 0.51, a)
    rotating.panel(Math.sin(a) * 61.7, 178.65, Math.cos(a) * 61.7, 22, 3.87, tiles.travel[0], a, 1.59)
  }
  const belt = new T.Mesh(rotating.geometry(), city)
  belt.position.set(spire.x, 0, spire.z)
  group.add(belt)

  const rails = new District()
  buildSpirePiers(rails, track)
  const bar = (a: Axis, b: Axis, r: number, c: number, k: number) =>
    rails.rod([a.x, a.y, a.z], [b.x, b.y, b.z], r, c, k)
  for (let s = track.entry; s < track.gap!.start; s += 21.4) {
    const frame = track.at(s)
    if (frame.section.kind === 'spiral') {
      bar(onTrack(frame, -8.36, 0.59), onTrack(frame, -8.36, 2.8), 0.185, ice, 2.74)
      bar(onTrack(frame, -8.36, 2.8), onTrack(frame, -8.36, 4.13), 0.252, pearl, 2.13)
    } else if (s > track.gap!.start - 167) {
      for (const side of [-1, 1]) {
        bar(onTrack(frame, side * 8.8, -0.36), onTrack(frame, side * 8.8, 4.31), 0.42, grape, -2)
        bar(
          onTrack(frame, side * 8.52, 1.51),
          onTrack(frame, side * 8.52, 4.34),
          0.13,
          side < 0 ? ice : berry,
          3,
        )
      }
    }
  }
  rails.at(0, 0)
  for (const [s, label, turn] of [
    [track.entry + 64, 0, 0],
    [track.gap!.start - 93, 1, 0],
    [track.gap!.start - 38, 2, 0],
  ]) {
    const frame = track.at(s)
    rails.at(frame.pos.x, frame.pos.z, turn)
    const h = frame.pos.y
    for (const side of [-1, 1]) {
      rails.post(side * 9.32, h + 3.91, 0, 0.468, 8.78, ink, -2)
      rails.post(side * 8.96, h + 4.11, 0.39, 0.154, 7.954, ice, 2.47)
    }
    rails.slab(0, h + 8.73, 0, 21.2, 3.67, 1.49, 0.694, 0.477, berry, -2)
    rails.panel(0, h + 8.73, 0.76, 14.1, 3.19, tiles.travel[label], 0, 1.75)
  }
  const structure = new T.Mesh(rails.geometry(), city)
  structure.name = 'Pearl Spire piers and lighting'
  group.add(structure)
  return (time: number, street: boolean) => {
    belt.rotation.y = time * 0.092
    bollards.visible = street
  }
}
