import * as T from 'three/webgpu'
import { cameraPosition, positionGeometry, positionWorld } from 'three/tsl'
import { distance } from '../game/math.ts'
import type { Game } from '../game/game.ts'
import { FX, material, shader } from './gpu.ts'
import type { Stage } from './stage.ts'
import { DynamicMesh } from './mesh.ts'

// Gold chevrons are reserved for destination guidance in free roam.
// The fainter tips and travelling highlight leave the road readable.
const glow = `fn trailMark(p:vec3f,local:vec3f,eye:vec3f,wx:vec4f)->vec4f {
  let d=length(p-eye);
  let fade=smoothstep(6.,13.,d)*(1.-smoothstep(56.,98.,d));
  let pulse=.5+.5*cos(.32*d-3.1*wx.x);
  let centre=smoothstep(.58,.095,abs(local.x));
  let amber=mix(vec3f(1.812,.847,.051),vec3f(2.382,2.212,.192),centre);
  return vec4f(amber,fade*(.374+.32*pulse));
}`

export function makeTrail(stage: Stage) {
  const mat = material(
    'Directions to star',
    shader(glow, positionWorld, positionGeometry, cameraPosition, stage.light.weather),
  )
  mat.transparent = true
  mat.depthWrite = false
  mat.side = T.DoubleSide
  mat.forceSinglePass = true
  const geometry = new T.BufferGeometry()
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [-0.74, 0, 0.39, 0, 0, -0.28, 0.74, 0, 0.39, 0.74, 0, -0.007, 0, 0, -0.677, -0.74, 0, -0.007],
      3,
    ),
  )
  geometry.setIndex([0, 1, 4, 0, 4, 5, 1, 2, 3, 1, 3, 4])
  const limit = 23
  const marks = new DynamicMesh(geometry, mat, limit)
  marks.layers.set(FX)
  marks.renderOrder = -15
  stage.scene.add(marks)
  const transform = new T.Matrix4()
  return (game: Game, hide: boolean) => {
    const { tour, player } = game
    const line = tour.path
    marks.visible = !hide && game.mode === 'roam' && tour.target >= 0 && line.length > 1
    marks.active = 0
    if (!marks.visible) return
    // Lay each segment backwards from its next junction. The marks stay
    // fixed in the street, even when the first segment changes length.
    let travelled = 0
    for (let i = 1; i < line.length && travelled < 91; i++) {
      const a = i === 1 ? player : line[i - 1],
        b = line[i]
      const length = distance(a, b)
      if (length < 0.01) continue
      const x = (b.x - a.x) / length,
        z = (b.z - a.z) / length
      transform.makeRotationY(-Math.atan2(x, -z))
      for (let s = 3.82; s < length && marks.active < limit; s += 5.86) {
        const ahead = travelled + length - s
        if (ahead < 3.98 || ahead > 91) continue
        transform.setPosition(b.x - x * s, 0.049, b.z - z * s)
        marks.setMatrixAt(marks.active++, transform)
      }
      travelled += length
    }
    marks.instanceMatrix.needsUpdate = true
  }
}
