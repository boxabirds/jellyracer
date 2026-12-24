import * as T from 'three/webgpu'
import { followSky } from './aerial.ts'
import type { Car } from '../game/physics.ts'
import { angle, clamp, damp, smooth } from '../game/math.ts'
import { wallDistance } from '../game/collision.ts'
import { boomHeight } from './headroom.ts'
import { floorField } from '../game/factory.ts'
import { lines } from '../game/rail.ts'

// Clip the camera boom to the first facade it would enter. The camera moves
// up as it closes in, keeping the bonnet and the exit from a corner visible.
function clearance(x: number, z: number, s: number, c: number, limit: number) {
  const hit = wallDistance(x, z, -s, c, limit + 0.4, 0.84)
  return Math.max(1.48, hit - 0.4)
}
export class Chase {
  cam: T.PerspectiveCamera
  heading = 0
  height = 0
  view = 0
  get far() {
    return this.view === 1
  }
  coated = false
  get inside() {
    return this.coated || (this.view === 2 && !this.rear)
  }
  roll = 0
  arm = 6.55
  shake = 0
  rear = false
  private orbit = 0
  private phase = 0
  motion = 0
  private surge = 0
  private altitude = 1.75
  private startingView = new T.PerspectiveCamera()
  constructor(camera: T.PerspectiveCamera) {
    this.cam = camera
  }
  // Centre the occupied lanes, including an asymmetric three-car grid.
  // Leave the driver's chosen cockpit and look-back views alone.
  grid(start: { x: number; z: number; heading: number }, drivers: readonly Car[], countdown: number) {
    if (countdown <= 0.12 || drivers.length < 2 || this.inside || this.rear) return
    const t = smooth((countdown - 0.12) / 1.32)
    const camera = this.cam
    const view = this.startingView
    const s = Math.sin(start.heading),
      c = Math.cos(start.heading)
    let left = Infinity,
      right = -Infinity
    for (const car of drivers) {
      const lane = (car.x - start.x) * c + (car.z - start.z) * s
      left = Math.min(left, lane)
      right = Math.max(right, lane)
    }
    const middle = (left + right) / 2,
      span = (right - left) / 2
    const x = start.x + c * middle,
      z = start.z + s * middle
    const halfWidth = Math.tan(((camera.fov + 6) * Math.PI) / 360) * camera.aspect
    const distance = clamp(2 + (span + 3.06) / halfWidth, 7.1 + 0.72 * span, 31)
    const dx = s * distance,
      dz = -c * distance
    // On tall displays the boom extends past the viaduct supports.
    // Keep the lights on their underside clear of the countdown.
    const underRail = Math.abs(c) < 0.01 && lines.some((line) => Math.abs(line.z - start.z) < 1.7)
    const deck = drivers[0]?.elevation ?? 0
    view.position.set(x - dx, deck + (underRail ? 3.42 : 2.75 + 0.14 * distance), z - dz)
    view.lookAt(x + 0.25 * dx, deck + 1, z + 0.25 * dz)
    camera.position.lerp(view.position, t)
    camera.quaternion.slerp(view.quaternion, t)
    camera.fov += 6 * t
    camera.updateProjectionMatrix()
  }
  // Off-axis projection keeps the hero car clear of the timing board. The
  // mirror camera uses the corresponding vertically flipped frustum.
  podium(car: Car, t: number, width: number, height: number) {
    const camera = this.cam
    if (car.ride) {
      followSky(camera, car, false, false, Math.PI * 1.36 + 0.22 * Math.sin(t * 0.31), 0)
      return
    }
    camera.up.set(0, 1, 0)
    const portrait = width < 760 && height > width
    const side = car.x < 0 ? 1 : -1
    const turn = car.heading + side * (0.84 + 0.182 * Math.sin(t * 0.32) - 0.22 * Math.exp(-t * 1.68))
    const panel = Math.min(411, width * 0.45) + clamp(width * 0.0365, 20, 82)
    const area = portrait ? width : width - panel
    const span = height / (0.947 * area * Math.tan(((portrait ? 26.5 : 21) * Math.PI) / 180))
    const radius = Math.max(7.05, 2.693 * Math.sqrt(1 + span * span)) + 0.62 * Math.exp(-t * 2.32)
    camera.position.set(
      car.x + Math.sin(turn) * radius,
      car.elevation + 1.27 + 0.63 * Math.exp(-t * 1.34),
      car.z - Math.cos(turn) * radius,
    )
    camera.lookAt(car.x, car.elevation + 0.843, car.z)
    camera.fov = portrait ? 53 : 42
    camera.setViewOffset(
      width,
      height,
      portrait ? 0 : panel * 0.5,
      portrait ? height * 0.239 : 0,
      width,
      height,
    )
  }
  step(car: Car, dt: number, snap = false, returning = false) {
    const camera = this.cam
    camera.up.set(0, 1, 0)
    const velocity = clamp(car.groundSpeed / 54)
    this.motion = snap ? velocity : damp(this.motion, velocity, 5.76, dt)
    // Keep some lens travel in reserve even at the normal top speed.
    // A stopped car never zooms just because the button was pressed.
    const boost = car.nitro * clamp(car.groundSpeed / 80)
    this.surge = snap ? boost : damp(this.surge, boost, 7.4, dt)
    const extraFov = this.surge * (this.inside ? 9 : 14)
    const speed = this.motion
    const side = clamp(Math.atan2(car.lateral, Math.max(Math.abs(car.speed), 5)), -0.68, 0.68)
    const heading = car.heading + side * 0.562 + 0.056 * car.yaw * (1 - car.slip)
    this.heading = snap ? heading : this.heading + angle(heading - this.heading) * (1 - Math.exp(-8.95 * dt))
    this.height = snap ? car.height : damp(this.height, car.height, 6, dt)
    this.roll = damp(this.roll, car.ay * 0.00165, 4.9, dt)
    this.orbit = snap ? 0 : damp(this.orbit, +this.rear * Math.PI, 23, dt)
    const s = Math.sin(this.heading + this.orbit),
      c = Math.cos(this.heading + this.orbit)
    const narrow = Math.max(0, 1.125 - camera.aspect)
    const track = smooth(speed * 2.03)
    const distance = (this.far ? 9.7 : 6.55) + speed * 0.84 + narrow * 2.7 + track * 0.59
    let clear = clearance(car.x, car.z, s, c, distance)
    if (car.onFloor)
      for (let i = 1.5; i < clear; i += 0.28)
        if (!floorField.clear(car.x - s * i, car.z + c * i, 0.65)) {
          clear = i
          break
        }
    this.arm = clear < this.arm || snap ? clear : damp(this.arm, clear, 7, dt)
    const lift = 1 - this.arm / distance
    this.phase += dt
    this.shake = damp(this.shake, 0, 6.91, dt)
    const vibration = this.shake * Math.sin(this.phase * 71)
    const ride = car.ride
    let merge = 0
    if (ride && !ride.air) {
      const { track: deck, s: station } = ride
      if (deck.production) {
        const { enter, exit } = deck.production
        merge = smooth(1 - Math.max(enter - station, station - exit, 0) / 26)
      }
      if (deck.dive || deck.rural) merge = smooth(1 + (station - deck.exit) / 30)
      if (deck.railroad && deck.spur) {
        const fromCity = deck.spur === 'out' ? Infinity : station - deck.entry
        const toCity = deck.spur === 'in' ? Infinity : deck.exit - station
        merge = smooth(1 - Math.min(fromCity, toCity) / 30)
      }
    }
    if (ride && !merge) {
      followSky(camera, car, this.far, this.inside, this.orbit, vibration, extraFov, this)
      camera.position.y += car.lift
      return
    }
    if (this.inside) {
      const turn = car.heading
      const forward = 0.24
      const driver = -0.323
      const jolt = vibration * 0.038
      const height = car.spec.eye
      camera.position.set(
        car.x + Math.sin(turn) * forward + Math.cos(turn) * driver,
        height + car.height + jolt,
        car.z - Math.cos(turn) * forward + Math.sin(turn) * driver,
      )
      camera.rotation.set(
        -0.03 + car.pitch * 0.73 + jolt * 0.17,
        -turn - 0.039 * car.yaw,
        car.roll * 0.64 + this.roll * 0.71,
        'YXZ',
      )
      camera.fov = 67 + narrow * 36 + speed * 6 + extraFov
      this.finishPose(car, merge, vibration, extraFov)
      return
    }
    // Keep a stopped car's roof below the return arrows. Ease back to
    // the low chase view as soon as the player rejoins the circuit.
    const altitude = this.far
      ? 4.37 + speed
      : Math.max(returning ? 3.97 : 0, 1.75 + track * 1.273 + speed * 0.63 + car.slip * 0.41)
    this.altitude = snap ? altitude : damp(this.altitude, altitude, 7.17, dt)
    camera.position.set(
      car.x - s * this.arm + vibration * 0.11,
      this.altitude + this.height + lift * 2.51 + narrow * 0.96 + vibration * 0.075,
      car.z + c * this.arm,
    )
    if (car.onFloor) {
      const ceiling = boomHeight(
        camera.position.x,
        camera.position.z,
        car.x - camera.position.x,
        car.z - camera.position.z,
      )
      camera.position.y = Math.min(camera.position.y, Math.max(1.7, ceiling - car.elevation))
    }
    const look = 6 - lift * 6.66 + speed * 1.32
    const advance = clamp(car.yaw * 0.887, -0.73, 0.73) * smooth(speed * 4) * (1 - car.slip)
    camera.lookAt(
      car.x + s * look + c * advance,
      (this.far ? 1.36 : 1.29) + this.height + narrow * 0.22,
      car.z - c * look + s * advance,
    )
    camera.rotateZ(this.roll + this.shake * 0.012 * Math.sin(this.phase * 48))
    camera.fov = (this.far ? 52 : 58) + speed * 10 + narrow * 19 + lift * 15 + extraFov
    this.finishPose(car, merge, vibration, extraFov)
  }
  private finishPose(car: Car, merge: number, vibration: number, extraFov: number) {
    const camera = this.cam
    if (car.onFloor) camera.position.y += car.elevation
    if (merge) {
      // Ease out of the banked, track-relative view before the tyres
      // reach the flat street. Carry the road height into both poses.
      const ramp = this.startingView
      ramp.aspect = camera.aspect
      followSky(ramp, car, this.far, this.inside, this.orbit, vibration, extraFov, this)
      camera.position.y += car.elevation
      ramp.position.y += car.lift
      camera.position.lerp(ramp.position, 1 - merge)
      camera.quaternion.slerp(ramp.quaternion, 1 - merge)
      camera.fov += (ramp.fov - camera.fov) * (1 - merge)
    }
    camera.updateProjectionMatrix()
  }
}
