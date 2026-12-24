import type { Car, Controls } from '../game/physics.ts'
import type { Progress } from '../game/circuit.ts'
import type { Action } from '../game/pickups.ts'
import { angle, clamp } from '../game/math.ts'
import { turnLength } from '../game/railroad.ts'
import { Ride, chamfer, flightGravity, pitchRate, rollRate } from '../game/ride.ts'
import { advanceStation, onFork } from '../game/candy.ts'
import { trackFor, trackId } from '../game/skyway.ts'
import {
  MAX_DRIVERS,
  type FactoryPose,
  type Pose,
  type SkyPose,
  type Recovery,
  type Room,
} from './protocol.ts'
import { brakeToStop, neutral } from '../game/physics.ts'

type Sender = (pose: Pose, immediate: boolean, nitro?: number, action?: Action) => void

// Drive locally at 120 Hz. Sample controls and chassis state at 20 Hz,
// with a separate immediate packet on every gate. Keep a predictor for
// each seat so the arrival order of two drivers' packets never matters.
export class Duel {
  readonly slot: number
  readonly room: Room
  readonly recovery?: Recovery
  private transmit: Sender
  readonly offTrack: () => void
  private clock: () => number
  private peers = Array.from({ length: MAX_DRIVERS }, () => ({
    pose: undefined as Pose | undefined,
    plant: undefined as FactoryPose | undefined,
    nitro: 0,
    stamp: 0,
    input: neutral(),
  }))
  private sent = -Infinity
  private remainingMs = 0
  constructor(
    slot: number,
    room: Room,
    clock: () => number,
    send: Sender,
    offTrack: () => void,
    recovery?: Recovery,
  ) {
    this.recovery = recovery
    this.slot = slot
    this.room = room
    this.clock = clock
    this.transmit = send
    this.offTrack = offTrack
  }
  get self() {
    return this.room.players[this.slot]!
  }
  get elapsed() {
    return (this.clock() - this.remainingMs - this.room.start) / 1000
  }
  // Substeps in a long frame belong at different instants on the shared
  // race clock. The last tick of every frame always sets this to zero.
  setStepLag(seconds: number) {
    this.remainingMs = seconds * 1000
  }
  forget(slot: number) {
    this.peers[slot] = { pose: undefined, plant: undefined, nitro: 0, stamp: 0, input: neutral() }
  }
  receive(pose: Pose, stamp: number, nitro = 0, slot = 1 - this.slot, plant?: FactoryPose) {
    const peer = this.peers[slot]
    if (!peer || slot === this.slot || stamp < peer.stamp) return
    peer.pose = pose
    peer.plant = plant
    peer.nitro = nitro
    peer.stamp = stamp
  }
  publish(car: Car, lap: Progress, control: Controls, immediate = false, action?: Action) {
    // Report the most recent pose of the frame. Gate crossings are sent
    // at their exact substep even if another crossing occurs this frame.
    if (this.remainingMs && !immediate) return
    const now = performance.now()
    if (!immediate && now - this.sent < 48) return
    if (!action) this.sent = now
    const compact = (v: number) => Math.round(v * 1000) / 1000
    const pose: Pose = [
      compact(car.x),
      compact(car.z),
      compact(car.heading),
      compact(car.vx),
      compact(car.vz),
      compact(car.yaw),
      Math.round(car.rpm),
      car.gear,
      compact(control.gas),
      compact(control.brake),
      compact(control.turn),
      +control.drift,
      this.room.roam || this.room.tag ? 0 : lap.passed,
      this.room.roam || this.room.tag ? 0 : compact(lap.s),
    ]
    const r = car.ride
    const nitro = compact(car.nitro) || undefined
    if (!r) return this.transmit(pose, immediate, nitro, action)
    const outer = r.outside && onFork(r.track.fork, compact(r.s))
    const fall = r.track.railroad && r.air?.cause === 'edge' ? 6 + Number(outer) : 2
    const deck: SkyPose = [
      ...pose,
      compact(r.s),
      compact(r.u),
      compact(r.v),
      compact(r.du),
      compact(r.height),
      compact(r.yaw),
      compact(r.roll),
      compact(r.pitch),
      compact(r.air?.velocity.y ?? r.vertical),
      r.air ? fall : r.crest ? 4 + Number(outer) : outer ? 3 : +r.jump,
    ]
    this.transmit(
      !this.room.roam && !this.room.tag && r.track === lap.circuit.track ? deck : [...deck, trackId(r.track)],
      immediate,
      nitro,
      action,
    )
  }
  // Only a page reload needs a new chassis. An ordinary reconnect keeps
  // the car already being simulated, including its suspension and momentum.
  restore(car: Car, lap: Progress) {
    if (!this.recovery) return
    const { pose: p, splits } = this.recovery
    lap.splits = splits.slice()
    lap.follow(this.room.gates[this.slot], p?.[13] ?? 0)
    if (!p) return
    car.place(p[0], p[1], p[2])
    if (p.length !== 14) this.sky(car, p, 0, 0, 0, neutral())
    car.engine.gear = p[7]
    car.engine.rpm = p[6]
  }
  // Follow distance along the ribbon, not a straight chord through a loop.
  // Airborne departures instead move in world space until the recovery.
  private sky(car: Car, p: SkyPose, wet: number, dt: number, lag: number, input: Controls) {
    const railDrop = p[23] === 6 || p[23] === 7
    const air = p[23] === 2 || railDrop
    const crest = p[23] === 4 || p[23] === 5
    const jump = p[23] === 1 || crest
    const u = p[15] + (air ? 0 : p[17] * lag)
    const track = trackFor(p[24] ?? this.room.course)
    if (!track) return
    // An approach packet can project across the crossing between
    // updates. Follow the straight road until the driver actually
    // reports a position on the tracks, even if right is held down.
    const fork = track.fork
    const road =
      p[23] === 3 ||
      p[23] === 5 ||
      p[23] === 7 ||
      (fork?.rail && (p[14] <= fork.start || (p[14] >= fork.end && p[16] < 0)))
    const s = advanceStation(fork, p[14], air ? 0 : p[16] * lag, !!road)
    let r = car.ride?.track === track ? car.ride : undefined
    if (r) r.drive(car, input, wet, this.room.pace, dt)
    // The east crossing is continuous in world space, but the road and
    // railway report perpendicular coordinates. Blend in the same frame
    // even if prediction crossed the joint a few packets early or late.
    if (
      r &&
      fork?.rail &&
      !air &&
      !r.air &&
      r.outside !== !!road &&
      s >= fork.start &&
      r.s >= fork.start &&
      Math.max(s, r.s) < fork.start + turnLength + 12
    ) {
      r.switchRailFrame()
    }
    const snap = !r || Math.abs(r.s - s) > 6 || !!r.air !== air || r.jump !== jump || !!r.crest !== crest
    // The last airborne packets can arrive after the predicted entry.
    // Applying their ballistic velocity again drives the car underwater.
    // Buoyancy runs locally until the owner sends the recovery pose.
    if (!snap && r?.air?.water) return
    if (!r || snap) r = car.ride = new Ride(s, u, p[16], track)
    const t = snap ? 1 : 1 - Math.exp(-24 * dt)
    r.s += (s - r.s) * t
    r.u += (u - r.u) * t
    r.v += (p[16] - r.v) * t
    r.du += (p[17] - r.du) * t
    r.yaw += (p[19] - r.yaw) * t
    r.roll += angle(p[20] - r.roll) * t
    r.pitch += angle(p[21] - r.pitch) * t
    r.outside = !!road && onFork(fork, r.s)
    r.point = r.track.at(r.s, r.outside)
    r.jump = jump
    if (
      r.track.dive &&
      !air &&
      !crest &&
      (jump || (r.s >= r.track.gap!.end && r.s < r.track.gap!.end + 110))
    ) {
      const expected = p[1] + p[4] * lag
      r.shiftZ += (expected - r.point.pos.z - r.shiftZ) * t
    } else r.shiftZ = 0
    if (crest) {
      const a = flightGravity(p[3], p[4], car.spec.mass)
      r.vertical = p[22] - a * lag
      r.crest = { x: p[3], y: r.vertical, z: p[4] }
      r.pos.x += (p[0] + p[3] * lag - r.pos.x) * t
      r.pos.z += (p[1] + p[4] * lag - r.pos.z) * t
      r.pos.y += (p[18] + (p[22] - (a * lag) / 2) * lag - r.pos.y) * t
      r.lift = r.pos.y - r.point.pos.y - r.point.right.y * r.u
      r.normal = 0
    } else if (air) {
      if (!r.air) r.leave(car, track.railroad && !railDrop ? 'train' : 'edge')
      // The area presented to the water depends on orientation. Match
      // the free rotation to the same instant as the projected position.
      if (!r.air!.bounces && r.air!.floor < 0 && p[18] > 0) {
        r.pitch = angle(p[21] + pitchRate * lag)
        r.roll = angle(p[20] + rollRate(u) * lag)
      }
      const v = r.air!.velocity
      v.x = p[3]
      v.y = p[22] - 9.81 * lag
      v.z = p[4]
      r.pos.x += (p[0] + v.x * lag - r.pos.x) * t
      r.pos.y += (p[18] + (p[22] - 4.905 * lag) * lag - r.pos.y) * t
      r.pos.z += (p[1] + v.z * lag - r.pos.z) * t
    } else if (jump) {
      r.vertical = p[22] - 9.81 * lag
      r.lift = p[18] + (p[22] - 4.905 * lag) * lag - r.point.pos.y - (r.track.dive ? 0 : chamfer(r.u))
    }
    r.pose(car)
  }
  // Continue the peer's last input between packets, then blend position and
  // velocity towards the packet projected forward by the measured delay.
  predict(car: Car, lap: Progress, wet: number, dt: number, grid: boolean, slot = 1 - this.slot) {
    const { pose: p, stamp, input, nitro, plant } = this.peers[slot]
    const age = Math.max(0, (this.clock() - this.remainingMs - stamp) / 1000)
    car.lift = plant ? plant[0] * (1 - clamp((age - 0.15) / 0.28)) : 0
    car.syrup = plant ? Math.max(0, plant[1] - age) : 0
    if (plant) car.dye = plant[2]
    car.nitro = !grid && age < 0.4 ? nitro : 0
    // Once a tab is suspended, nudging the car back towards an old packet
    // every tick pins it to the road. Let it brake and react to impacts
    // until a fresh pose arrives. Only the room credits gate crossings.
    if (!grid && p && age >= 0.4) {
      brakeToStop(car, input)
      if (car.ride) car.ride.drive(car, input, wet, this.room.pace, dt)
      else car.step(input, wet * (1 - car.shelter), dt)
      return
    }
    input.gas = p && age < 0.4 ? p[8] : 0
    input.brake = p && age < 0.4 ? p[9] : 0
    input.turn = p && age < 0.4 ? p[10] : 0
    input.drift = !!p && age < 0.4 && !!p[11]
    if (grid) car.engine.step(car.spec, 0, input.gas, false, 0, dt, true)
    else if (p && p.length !== 14) this.sky(car, p, wet, dt, Math.min(age, 0.15), input)
    else {
      car.ride = undefined
      car.step(input, wet * (1 - car.shelter), dt)
    }
    if (!p) return
    car.engine.rpm += (p[6] - car.engine.rpm) * (1 - Math.exp(-17 * dt))
    car.engine.gear = p[7]
    if (grid) return
    lap.follow(p[12], p[13])
    if (p.length !== 14) return
    const lag = Math.min(age, 0.15)
    const x = p[0] + p[3] * lag,
      z = p[1] + p[4] * lag
    const blend = Math.hypot(x - car.x, z - car.z) > 6 ? 1 : 1 - Math.exp(-24 * dt)
    car.x += (x - car.x) * blend
    car.z += (z - car.z) * blend
    car.vx += (p[3] - car.vx) * blend
    car.vz += (p[4] - car.vz) * blend
    car.heading += angle(p[2] + p[5] * lag - car.heading) * blend
    car.yaw += (p[5] - car.yaw) * blend
  }
}
