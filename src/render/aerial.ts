import * as T from 'three/webgpu'
import { angle, clamp, mix, smooth } from '../game/math.ts'
import { factory, inFactory, offshore } from '../game/candy.ts'
import { openWater } from '../game/harbour.ts'
import type { Car } from '../game/physics.ts'
import { yard } from '../game/railroad.ts'
import { dot3, quay, type Axis } from '../game/skyway.ts'
const right = new T.Vector3(),
  horizon = new T.Vector3(0, 1, 0),
  up = new T.Vector3(),
  back = new T.Vector3(),
  rotation = new T.Matrix4()
const at = new T.Vector3(),
  sight = new T.Vector3(),
  direction = new T.Vector3()
export function align(target: T.Object3D, frame: { right: Axis; up: Axis; forward: Axis }) {
  const r = right.copy(frame.right),
    u = up.copy(frame.up),
    b = back.copy(frame.forward).negate()
  target.quaternion.setFromRotationMatrix(rotation.makeBasis(r, u, b))
}
export function followSky(
  camera: T.PerspectiveCamera,
  car: Car,
  wide: boolean,
  inside: boolean,
  orbit: number,
  shock: number,
  extraFov = 0,
  chase?: { heading: number; roll: number; motion: number },
) {
  const r = car.ride!
  const p = at.copy(r.pos)
  const normal = up.copy(r.up)
  const side = right.copy(r.right)
  const f = direction.copy(r.forward)
  // At the level crossing the road and railway use perpendicular
  // axes. Follow the chassis in world space through the whole turn.
  const crossing = r.track.railroad ? smooth((30 - Math.hypot(p.x - yard.east, p.z - yard.z)) / 15) : 0
  const speed = r.track.railroad && chase ? chase.motion : clamp(Math.abs(r.v) / 60)
  if (r.crest && r.track.railroad) {
    // As the tyres approach the road, ease the lens onto its slope.
    // Close the gap over roughly a third of a second even after a long jump.
    const road = r.point
    const closing = -dot3(road.up, r.crest)
    const land = 1 - smooth(r.lift / Math.max(1, closing / 3))
    f.lerp(road.forward, land).normalize()
    normal.lerp(road.up, land)
    side.crossVectors(f, normal).normalize()
    normal.crossVectors(side, f)
  }
  const portrait = Math.max(0, 1.12 - camera.aspect)
  const aiming =
    r.track.dive && !r.air && Math.abs(orbit) < 0.04 && r.s < r.track.gap!.end
      ? smooth((r.s - r.track.gap!.start + 46) / 60) * smooth(r.pos.y / 118)
      : 0
  camera.up.copy(normal)
  if (inside && !r.air) {
    align(camera, { right: side, up: normal, forward: f })
    camera.rotateY(-r.yaw)
    camera.position.copy(p).addScaledVector(normal, 1.146 + car.height + shock * 0.052)
    camera.translateZ(-0.24).translateX(-0.323)
    camera.rotateX(
      -0.032 + car.pitch * 0.62 + clamp(r.point.normalBend * 3.31, -0.04, 0.116) - aiming * 0.091,
    )
    camera.rotateZ(car.roll * 0.71 + r.roll * 0.66)
    camera.fov = 70 + portrait * 34 + speed * 8
  } else {
    const spiral = !r.air && r.point.section.kind === 'spiral' ? smooth((1 - r.up.y) * 4) : 0
    let lookThrough = 0
    let panorama = 0
    if (r.track.candy) {
      const before = r.track.at(r.s - 14, r.outside).forward,
        after = r.track.at(r.s + 26, r.outside).forward
      const bank = smooth((1 - normal.y) / 0.15)
      // Aim into the bend while keeping some horizon in sight. Cockpit
      // mounting above follows the road's full 43° or 49° banking.
      lookThrough = clamp((before.x * after.z - before.z * after.x) * 0.37, -0.18, 0.18)
      camera.up.lerp(horizon, 0.46 * bank).normalize()
    }
    if (r.track.alpine) {
      const before = r.track.at(r.s - 9, r.outside).forward,
        after = r.track.at(r.s + 13, r.outside).forward
      lookThrough = (before.x * after.z - before.z * after.x) * 0.25
      const a = r.point.section
      if (a.name === 'Skyline Vista') panorama = smooth((r.s - a.start) / 128) * smooth((a.end - r.s) / 128)
      lookThrough += 0.137 * panorama
    }
    const yaw = r.yaw * (r.track.alpine ? 0.33 : 0.49)
    const spin =
      orbit +
      mix(yaw, r.yaw + angle((chase?.heading ?? car.heading) - car.heading), crossing) +
      spiral * 0.132 +
      lookThrough
    if (spiral) camera.up.lerp(horizon, 0.39 * spiral).normalize()
    const heading = back.copy(f).multiplyScalar(Math.cos(spin)).addScaledVector(side, Math.sin(spin))
    const arm = (wide ? 10.75 : 7.56) + speed * 0.63 + portrait * 2.23 + (r.air ? 2.1 : 0) + 1.54 * panorama
    const lift =
      (r.track.candy ? 0.72 : 0) +
      (wide ? 5.21 : 3.45) +
      0.33 * speed +
      0.52 * portrait +
      shock * 0.085 +
      spiral * 0.81 +
      (r.track.alpine ? 0.88 + panorama * 1.53 : 0)
    camera.position
      .copy(p)
      .addScaledVector(heading, -arm)
      .addScaledVector(normal, lift + aiming * 3.66)
    if (r.track.dive && r.s > r.track.exit - 165) {
      // Leave headroom under the waterfront crossing, including the far
      // chase camera on a portrait phone. Ease out once the lens is clear.
      const under = smooth((quay.portalZ + 20 - camera.position.z) / 20)
      camera.position.y -= under * Math.max(0, camera.position.y + 2.21)
      const limit = quay.half - 0.81
      camera.position.x = clamp(camera.position.x, quay.x - limit, quay.x + limit)
    }
    const focus = sight
      .copy(p)
      .addScaledVector(heading, wide ? 8.28 : 6.98)
      .addScaledVector(normal, 1.34 + (r.air ? -0.15 : clamp(r.point.normalBend * 31, -0.49, 1.25)))
    focus.addScaledVector(normal, -aiming * 1.57)
    focus.addScaledVector(normal, -panorama * 0.67)
    if (r.track.candy && r.air) {
      // The high side of the bank and the deck underside can obscure a
      // falling car. Swing out with it and keep the lens inside the hall.
      const swing = smooth(r.air.age / 0.48)
      camera.position.addScaledVector(side, Math.sign(r.u) * swing * 7.1)
      if (inFactory(p) || r.air.floor === factory.floor) {
        camera.position.x = clamp(camera.position.x, factory.west + 4, factory.east - 4)
        camera.position.z = clamp(camera.position.z, factory.north + 4, factory.south - 4)
        camera.position.y = Math.min(camera.position.y, factory.roof - 1.5)
      }
      focus.lerp(p, swing * 0.85)
    }
    // Back off just before sea level so the crown clears the lens.
    const entry =
      r.air && r.air.floor < 0 && r.point.pos.y > 0 && (r.air.water || openWater(p.x, p.z))
        ? smooth(1 - Math.max(0, p.y) / Math.max(7, -r.vy * 0.67)) * smooth(r.air.age / 0.4)
        : 0
    if (entry) {
      camera.position.addScaledVector(heading, -entry * 2.14)
      camera.position.y += entry * (2.14 + Math.max(-p.y, 0))
      focus.lerp(p, entry * 0.88)
      focus.y += entry * (1.37 + Math.max(-p.y, 0))
    }
    if (r.air && r.track.candy) {
      // Keep the lens on the car's side of the stand when falling
      // down its face. Slide along the tangent instead of cutting through.
      for (const base of offshore) {
        const dx = p.x - base.x,
          dz = p.z - base.z
        const d = Math.hypot(dx, dz)
        if (!d || d > base.r + 22 || p.y > base.h + 3) continue
        const nx = dx / d,
          nz = dz / d
        const clearance = (camera.position.x - base.x) * nx + (camera.position.z - base.z) * nz
        const slide = Math.max(0, base.r + 1.86 - clearance) * smooth((base.h + 3 - p.y) / 4)
        camera.position.x += nx * slide
        camera.position.z += nz * slide
      }
    }
    camera.lookAt(focus)
    camera.rotateZ(mix(car.ay * 0.00158, chase?.roll ?? 0, crossing) + shock * 0.009)
    camera.fov = (wide ? 54 : 60) + speed * 10 + portrait * 20 + spiral * 6 + entry * 5
  }
  camera.fov += extraFov
  camera.updateProjectionMatrix()
}
