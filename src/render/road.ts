import * as T from 'three/webgpu'
import { cameraPosition, positionWorld, sampler, screenUV, texture, uniform } from 'three/tsl'
import type { Stage } from './stage.ts'
import { GROUND, material, shader } from './gpu.ts'
import { plazas } from '../game/places.ts'
import { spireBoulevard } from './underpass.ts'
import common from './common.wgsl?raw'
import roadCode from './road.wgsl?raw'
import surfaceWater from './surface-water.wgsl?raw'

export function ground(stage: Stage) {
  const { light } = stage
  const mall = uniform(0)
  const grain = texture(stage.grain),
    reflection = texture(stage.reflection.texture)
  const pads = plazas
    .map(
      ({ x, z, radius }, index) => `
    if(all(abs(q-vec2f(${x}.,${z}.))<vec2f(50.))) {
      return vec4f(q-vec2f(${x}.,${z}.),${radius},${index + 1}.);
    }`,
    )
    .join('\n')
  const location = `fn pad(q:vec2f)->vec4f { ${pads} return vec4f(0.); }`
  const mat = material(
    'Rain on bitumen',
    shader(
      roadCode + common + location + '\n' + surfaceWater,
      positionWorld,
      cameraPosition,
      screenUV,
      light.weather,
      light.sun,
      light.night,
      light.player,
      light.rival,
      light.playerPaint,
      light.rivalPaint,
      light.extra[0].pose,
      light.extra[0].paint,
      light.extra[1].pose,
      light.extra[1].paint,
      reflection,
      sampler(reflection),
      grain,
      sampler(grain),
      ...stage.sunlight.nodes,
      texture(stage.puddles),
      mall,
    ),
  )
  const street = new T.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2)
  const ramp = spireBoulevard()
  const mesh = new T.Mesh<T.BufferGeometry>(street, mat)
  const setSpire = (open: boolean) => {
    mesh.geometry = open ? ramp : street
  }
  mesh.layers.set(GROUND)
  stage.scene.add(mesh)
  return { mesh, mall, setSpire }
}
