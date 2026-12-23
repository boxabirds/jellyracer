import { advance, onTrack, stationEntry, stationExit, type Axis, type TrackPoint } from './skyway.ts'
import type { Car } from './physics.ts'

// Dimensions of the four Sculta sails in models/valley.mjs. The furthest
// cloth corner sweeps a bigger circle than the tip of the red spar.
const radius = 11.5
function crossing(frame: TrackPoint, scale: number, phase: number) {
  const side = -Math.sign(frame.right.y)
  const hub = onTrack(frame, side * 5.1, radius * scale + 0.67)
  const tower = advance(hub, frame.forward, 5.48 * scale)
  const rate = -side * 0.61
  return { frame, scale, hub, tower, rate, phase }
}
export const crossingMills = [
  crossing(stationEntry.at(556), 1.92, 0.6),
  crossing(stationExit.at(700), 1.87, 1.3),
]
type Mill = (typeof crossingMills)[number]

// Rotation in the plane of the bank, shared by the model and contact test.
export const sailAngle = (mill: Mill, seconds: number) => mill.phase + mill.rate * seconds

export function bladeContact(car: Car, seconds: number) {
  const r = car.ride
  if (!r || !r.track.railroad || r.air) return
  for (const mill of crossingMills) {
    const { hub, frame, scale } = mill
    const dx = r.pos.x - hub.x,
      dy = r.pos.y - hub.y,
      dz = r.pos.z - hub.z
    if (Math.abs(dx) > 30 || Math.abs(dz) > 30) continue
    const dot = (a: Axis) => dx * a.x + dy * a.y + dz * a.z
    const along = dot(frame.forward)
    const half = car.spec.half
    if (Math.abs(along) > half + scale * 0.215) continue
    const x = dot(frame.right)
    const y = dot(frame.up) + car.height
    const angle = sailAngle(mill, seconds)
    let c = Math.cos(angle),
      s = Math.sin(angle)
    // Test the roof and nose separately. A blade can clear the bonnet
    // before the taller cabin reaches its plane. Project each rectangle
    // onto both pairs of axes so empty space between sails stays open.
    const cabin = Math.abs(along) < half * 0.6 + scale * 0.215
    const h = (cabin ? car.spec.eye + 0.35 : 0.78) * 0.5
    const w = cabin ? 0.85 : 0.99
    const overlaps = (u: number, v: number, a: number, b: number) => {
      const cx = x - (u * c - v * s) * scale
      const cy = y + h - (v * c + u * s) * scale
      const ac = Math.abs(c),
        as = Math.abs(s)
      return (
        Math.abs(cx) <= w + (a * ac + b * as) * scale &&
        Math.abs(cy) <= h + (a * as + b * ac) * scale &&
        Math.abs(cx * c + cy * s) <= a * scale + w * ac + h * as &&
        Math.abs(cy * c - cx * s) <= b * scale + h * ac + w * as
      )
    }
    for (let i = 0; i < 4; i++) {
      if (overlaps(0, 5.48, 0.26, 5.765) || overlaps(1.225, 7.06, 1.1, 4.17))
        return { along, speed: -mill.rate * y }
      const prev = c
      c = s
      s = -prev
    }
  }
}
