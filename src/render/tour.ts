import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  cubeTexture,
  normalWorld,
  normalView,
  positionWorld,
  sampler,
  screenUV,
  vec4,
} from 'three/tsl'
import { stops } from '../game/tour.ts'
import type { Game } from '../game/game.ts'
import type { Stage } from './stage.ts'
import { ACTORS, material, shader } from './gpu.ts'
import { Batch, sculta } from './mesh.ts'
import { makeTrail } from './trail.ts'
import common from './common.wgsl?raw'
import { mallLight } from './mall-light.ts'
import resident from './resident.wgsl?raw'

export function jellyMaterial(stage: Stage) {
  const { probe, light } = stage
  const env = cubeTexture(probe.texture)
  const painted = material(
    'Jelly collectibles',
    shader(
      resident + common + mallLight,
      positionWorld,
      cameraPosition,
      normalWorld,
      normalView,
      attribute('pigment', 'vec4'),
      vec4(1, 1, 1, 1),
      light.sun,
      light.weather,
      light.night,
      screenUV,
      stage.behind,
      sampler(stage.behind),
      env,
      sampler(env),
      light.player,
      light.rival,
    ),
  )
  painted.transparent = true
  return painted
}

export async function makeTour(stage: Stage, painted = jellyMaterial(stage)) {
  const trail = makeTrail(stage)
  const geo = new Batch()
    .model(await sculta('star'), {
      gold: [0xffc921, 4],
      ink: [0x221341, 7],
      coral: [0xff3699, 4],
    })
    .geometry()
  const coin = (r: number, w: number) => new T.RingGeometry(r - w, r, 49).rotateX(-Math.PI / 2)
  const ring = coin(1.97, 0.138),
    inner = coin(1.678, 0.038)
  const halo = new T.MeshBasicMaterial({ color: new T.Color(2.819, 1.713, 0.083), side: T.DoubleSide })
  const stars = stops.map(({ x, z }) => {
    const mesh = new T.Mesh(geo, painted)
    mesh.renderOrder = -11
    mesh.layers.set(ACTORS)
    const floor = new T.Mesh(ring, halo)
    floor.add(new T.Mesh(inner, halo))
    floor.traverse((o) => o.layers.set(ACTORS))
    floor.position.set(x, 0.047, z)
    mesh.position.set(x, 1.436, z)
    mesh.visible = floor.visible = false
    stage.scene.add(mesh, floor)
    return { mesh, floor }
  })
  const eye = stage.camera.position
  return (game: Game, hide = false) => {
    const { tour, time } = game
    trail(game, hide)
    for (let i = 0; i < stars.length; i++) {
      const { mesh, floor } = stars[i]
      mesh.visible = floor.visible =
        !hide && game.mode === 'roam' && !tour.found.has(i) && eye.distanceToSquared(mesh.position) < 174 ** 2
      if (!mesh.visible) continue
      const t = time * 2.33 + i
      mesh.position.y = 2.685 + 0.161 * Math.sin(t)
      mesh.rotation.set(
        0.032,
        Math.atan2(eye.x - mesh.position.x, eye.z - mesh.position.z) + 0.314 * Math.sin(t * 0.667),
        Math.sin(t * 0.72) * 0.174,
      )
      mesh.scale.setScalar((tour.target === i ? 1.32 : 1.12) + 0.059 * Math.cos(t))
      floor.scale.setScalar(0.91 + 0.088 * Math.cos(t))
    }
  }
}
