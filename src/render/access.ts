import * as T from 'three/webgpu'
import { BLOCK, junctions } from '../game/map.ts'
import { mallBarriers, tagBarriers } from '../game/tag.ts'
import { yard } from '../game/railroad.ts'
import { highways, quay, railRace, railroadTrack, rampBase, type Skyway } from '../game/skyway.ts'
import { District } from './district.ts'
import { DETAILS } from './gpu.ts'

const rim = 0x311947,
  red = 0xff153e,
  white = 0xfff9ec
// Local +Z faces the approaching driver. A dark back keeps the reverse
// view distinct from a restriction, even in the mirror and at night.
export function noEntry(d: District, x: number, y: number, z: number, r = 1.15) {
  d.ball(x, y, z, 1.12 * r, 1.12 * r, 0.24 * r, rim, -2)
  d.ball(x, y, z + 0.081 * r, 1.057 * r, 1.057 * r, 0.219 * r, white, 1.52)
  d.ball(x, y, z + 0.131 * r, r, r, 0.236 * r, red, 1.54)
  d.slab(x, y, z + 0.367 * r, 1.44 * r, 0.32 * r, 0.114 * r, 0.052 * r, 0.033 * r, white, 2.7)
}

function mount(d: District, x: number, base: number, size: number, height: number) {
  d.post(x, base + height / 2, 0, 0.139, height + 0.36, rim, -2)
  d.post(x, base + 0.98, 0, 0.15, 0.26, white, 1.48)
  noEntry(d, x, base + height, 0, size)
}

export function streetEnds() {
  const d = new District()
  // Keep intersections, the three mall entrances and every open ramp
  // unmarked. Only cap a straight that ends at the seawall or a shop wall.
  for (const { x, z } of junctions)
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      if (junctions.some((p) => p.x === x + BLOCK * dx && p.z === z + BLOCK * dz)) continue
      if (
        highways.some(
          ({ approach: a }) =>
            a.sin === dx &&
            -a.cos === dz &&
            [a.entry, a.exit].some((p) => Math.abs(p.x - x) + Math.abs(p.z - z) < BLOCK),
        )
      )
        continue
      d.at(x + dx * 12.98, z + dz * 12.98, Math.atan2(-dx, -dz))
      mount(d, 0, 0, 0.97, 2.65)
    }
  // The back of each solid ramp island meets traffic coming from the
  // outer ring road. These faces are hidden on top of the flyover.
  for (const t of highways) {
    if (t.candy || t.railroad) continue
    const a = t.approach
    for (const u of t.dive ? [0] : [0, a.returnLane]) {
      const p = a.point(u, quay.endZ - rampBase.end)
      d.at(p.x, p.z, Math.PI - a.heading)
      mount(d, 0, 0, 0.92, 2.12)
    }
  }
  return d
}

export function closures(root: T.Scene, city: T.Material) {
  const add = (d: District, name: string) => {
    const m = new T.Mesh(d.geometry(), city)
    m.name = name
    m.layers.set(DETAILS)
    m.matrixAutoUpdate = false
    root.add(m)
    return m
  }
  const ends = add(streetEnds(), 'City street ends')
  const tracks = new District()
  // Only the line between crossings accepts cars. Place every post
  // outside the swept train body and outside both road shoulders.
  for (const side of [-1, 1]) {
    const x = side > 0 ? yard.east : yard.west
    tracks.at(x + side * 17, yard.z, (-side * Math.PI) / 2)
    for (const edge of [-1, 1]) mount(tracks, 6.58 * edge, yard.y - 4, 1.34, 7.16)
  }
  // A driver leaving the railway at the western crossing must turn
  // right. The waterfront road here only carries oncoming traffic.
  tracks.at(yard.west, yard.z + 22, Math.PI)
  for (const side of [-1, 1]) mount(tracks, 9.47 * side, yard.y - 4, 1.22, 7.08)
  const rail = add(tracks, 'Train only')
  const d = new District()
  // The race continues straight to the city at the north fork. In Free
  // Roam the very same right-hand curve leads back to the station.
  const p = railroadTrack.at(railroadTrack.cityExit + 71)
  d.at(p.pos.x, p.pos.z, Math.atan2(-p.forward.x, -p.forward.z))
  for (const edge of [-1, 1]) mount(d, edge * 4.42, p.pos.y, 1.51, 2.94)
  d.slab(0, p.pos.y + 0.42, 0, 15.6, 0.92, 0.54, 0.22, 0.13, rim, -2)
  for (let i = -5; i <= 5; i++)
    d.box(i * 1.38, p.pos.y + 0.55, 0.28, 1.23, 0.32, 0.1, i % 2 ? red : white, 1.74)
  const loop = add(d, 'Station loop closed for racing')
  function boundary(limits: typeof tagBarriers, title: string) {
    const gates = new District()
    for (const gate of limits) {
      const half = Math.max(gate.hw, gate.hd)
      gates.at(gate.x, gate.z, -gate.heading)
      for (const side of [-1, 1]) mount(gates, side * Math.min(8, half * 0.65), 0, 1.12, 2.74)
      gates.slab(0, 0.58, 0, half * 2, 1.22, 1.26, 0.34, 0.25, rim, -2)
      const bars = Math.floor((half - 0.65) / 1.4)
      for (let i = -bars; i <= bars; i++) {
        gates.slab(i * 1.4, 0.61, 0.61, 1.35, 0.72, 0.17, 0.08, 0.06, i % 2 ? red : white, 1.36)
      }
      gates.slab(0, 1.18, 0, half * 2 - 0.2, 0.1, 1.11, 0.04, 0.04, red, 2)
    }
    return add(gates, title)
  }
  const tag = boundary(tagBarriers, 'Tag · city limits')
  const mall = boundary(mallBarriers, 'Tag · mall doors')
  return (road?: Skyway, tagging = false, mallOnly = false) => {
    tag.visible = tagging && !mallOnly
    mall.visible = tagging && mallOnly
    ends.visible = !road
    rail.visible = !!road?.railroad
    loop.visible = road === railRace
  }
}
