import * as T from 'three/webgpu'
import { blastLife, iceRange } from '../game/ice.ts'
import type { Game } from '../game/game.ts'
import { random, smooth, TAU } from '../game/math.ts'
import type { Stage } from './stage.ts'
import { POWERS } from './gpu.ts'

// Shared, bounded particle pool. The shock front stays in the launch
// frame. Crystals breaking off the car follow the moving chassis.
export function makeIce(stage: Stage) {
  const rng = random(904)
  const seed = Array.from({ length: 116 }, (_, i) => {
    const angle = (rng() - 0.5) * 1.57
    return {
      sin: Math.sin(angle),
      cos: Math.cos(angle),
      speed: i < 40 ? 1 : 0.25 + rng() * 0.75,
      tilt: rng() * 2.5,
      delay: rng() * 0.14,
      size: rng() * 0.13 + 0.085,
    }
  })
  const material = new T.MeshBasicMaterial({
    color: 0xaffbff,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  material.color.multiplyScalar(1.75)
  const shards = new T.InstancedMesh(new T.OctahedronGeometry(1), material, 4 * (seed.length + 30))
  shards.name = 'Ice Blast · crystals'
  shards.frustumCulled = false
  shards.layers.set(POWERS)
  shards.instanceMatrix.setUsage(T.DynamicDrawUsage)
  stage.scene.add(shards)
  const dummy = new T.Object3D()
  const rotation = new T.Matrix4(),
    basis = new T.Quaternion()
  const x = new T.Vector3(),
    y = new T.Vector3(),
    z = new T.Vector3()
  const write = (r: number, h: number, d: number, ax: number, ay: number) => {
    dummy.scale.set(r, h, d)
    dummy.rotation.set(ax, ay, ax * 0.45)
    dummy.quaternion.premultiply(basis)
    dummy.updateMatrix()
    shards.setMatrixAt(shards.count++, dummy.matrix)
  }
  return (game: Game, racing: boolean) => {
    shards.count = 0
    if (racing) {
      for (const { cone: c, age } of game.powers.blasts) {
        basis.setFromRotationMatrix(
          rotation.makeBasis(x.copy(c.right), y.copy(c.up), z.copy(c.forward).negate()),
        )
        for (const b of seed) {
          const t = (age - b.delay) / (blastLife - b.delay)
          if (t <= 0) continue
          const d = iceRange * b.speed * (1 - (1 - t) ** 2.7)
          const r = b.size * (1 - smooth(t)) * (1 + d * 0.012)
          dummy.position
            .copy(c)
            .addScaledVector(z, -b.cos * d)
            .addScaledVector(x, b.sin * d)
            .addScaledVector(y, 0.55 + b.tilt * Math.sin(Math.PI * t))
          write(r, r * 0.8, r * (4 + 8 * b.speed), 0.03 * b.tilt, -Math.asin(b.sin))
        }
      }
      for (const car of game.drivers) {
        if (!car.frozen) continue
        const ride = car.ride
        if (ride) {
          x.copy(ride.right)
          y.copy(ride.up)
          z.copy(ride.forward).negate()
        } else {
          x.set(Math.cos(car.heading), 0, Math.sin(car.heading))
          y.set(0, 1, 0)
          z.crossVectors(x, y)
        }
        basis.setFromRotationMatrix(rotation.makeBasis(x, y, z))
        for (let i = 0; i < 30; i++) {
          const b = seed[i]
          const t = (game.time * 1.8 + i * 0.618) % 1
          const radius = b.size * 0.55 * smooth(car.frozen / 0.26) * Math.sin(Math.PI * t)
          const spread = 1.15 + t * b.tilt * 0.51
          dummy.position
            .set(car.x, car.elevation, car.z)
            .addScaledVector(x, (i % 2 ? -1 : 1) * spread)
            .addScaledVector(z, (i / 30 - 0.5) * 3.6 + car.speed * 0.08 * t * t)
            .addScaledVector(y, 0.11 + Math.sin(t * Math.PI) * b.tilt * 0.71)
          write(radius, radius * 1.79, radius * 0.67, t * TAU, b.tilt)
        }
      }
    }
    shards.visible = shards.count > 0
    if (shards.visible) shards.instanceMatrix.needsUpdate = true
  }
}
