import { floorHeight } from './works.ts'
import type { Car } from './physics.ts'
import { trackId, trackFor, type Axis } from './skyway.ts'
import type { Pose } from '../net/protocol.ts'
import type { Location } from './pickups.ts'

export const iceRange = 100
export const iceDuration = 2
export const thawProtection = 2.5
export const blastLife = 0.68

// The local simulation, the room and the renderer use the same cone
// measured from the nose, including on steep or inverted track.
export type IcePoint = Location & { y: number; yaw?: number }
export type Cone = Axis & { forward: Axis; right: Axis; up: Axis; road?: number; s?: number }
export function icePose(pose: Pose, course: number): IcePoint {
  return {
    x: pose[0],
    z: pose[1],
    heading: pose[2],
    y: pose[18] ?? floorHeight(pose[0], pose[1]),
    s: pose[14],
    yaw: pose[19],
    outside: pose[23] === 3 || pose[23] === 5,
    road: pose.length > 14 ? (pose[24] ?? course) : undefined,
  }
}

export function icePoint(car: Car): IcePoint {
  const r = car.ride
  return {
    x: car.x,
    z: car.z,
    heading: car.heading,
    y: car.elevation,
    s: r?.s,
    yaw: r?.yaw,
    road: r && trackId(r.track),
    outside: r?.outside,
  }
}

export function cone(origin: IcePoint, nose: number): Cone {
  const { road, s } = origin
  const p = road !== undefined && s !== undefined ? trackFor(road)?.at(s, origin.outside) : undefined
  const yaw = p ? (origin.yaw ?? 0) : origin.heading
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw)
  const f = p?.forward ?? { x: 0, y: 0, z: -1 }
  const r = p?.right ?? { x: 1, y: 0, z: 0 }
  const forward = { x: f.x * cos + r.x * sin, y: f.y * cos + r.y * sin, z: f.z * cos + r.z * sin }
  const right = { x: r.x * cos - f.x * sin, y: r.y * cos - f.y * sin, z: r.z * cos - f.z * sin }
  return {
    x: origin.x + nose * forward.x,
    y: origin.y + nose * forward.y,
    z: origin.z + nose * forward.z,
    forward,
    right,
    up: p?.up ?? { x: 0, y: 1, z: 0 },
    s,
    road,
  }
}

export function inBlast(a: Cone, point: IcePoint) {
  const dx = point.x - a.x,
    dy = point.y - a.y,
    dz = point.z - a.z
  if (dx * dx + dy * dy + dz * dz > iceRange ** 2) return false
  // Avoid hitting the return road or another turn of a stacked spiral.
  // Street-to-deck shots still work at a ramp mouth.
  if (a.road !== undefined && point.road !== undefined) {
    if (a.road !== point.road || Math.abs(a.s! - point.s!) > 119) return false
  } else if (Math.abs(dy) > 4.5) return false
  const dot = (v: Axis) => v.x * dx + v.y * dy + v.z * dz
  const ahead = dot(a.forward)
  return ahead > 0 && Math.abs(dot(a.right)) <= 2 + ahead && Math.abs(dot(a.up)) <= 5 + ahead * 0.37
}
