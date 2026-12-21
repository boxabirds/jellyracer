import * as T from 'three/webgpu'
import { attribute, positionGeometry, uniform } from 'three/tsl'
import { random } from '../game/math.ts'
import type { Game } from '../game/game.ts'
import { FX, material, shader } from './gpu.ts'
import type { Stage } from './stage.ts'

const flight = `fn falling(base:vec3f,seed:vec4f,event:vec3f)->vec3f{
  let t=event.z-1.62*seed.x;
  let side=sign(seed.z-.5);
  let a=t*(7.+4.*seed.w)+seed.w*24.;
  let decay=1.-exp(-t*.531);
  let y=.51+(18.+seed.w*8.)*decay-4.93*t*t/(1.+t*1.36);
  let wind=sin(t*2.56+seed.x*38.)*t*.36;
  let x=event.x+side*(6.65-(5.+seed.y*12.)*decay)+wind;
  let z=event.y+18.*(fract(seed.y*5.17)-.5)+t*.96;
  let curl=vec3f(base.x*cos(a)-base.y*sin(a),base.x*sin(a)+base.y*cos(a),base.x*sin(a*1.67));
  return vec3f(x,y,z)+curl*step(0.,t)*smoothstep(.08,.83,y);
}`
const tint = `fn sprinkles(id:vec4f)->vec4f{
  let colors=array<vec3f,5>(vec3f(3.,.084,.79),vec3f(.062,2.,1.82),vec3f(2.51,2.12,.12),vec3f(.67,.22,2.6),vec3f(2.76,1.98,2.94));
  return vec4f(colors[i32(id.z*4.9999)],1.);
}`
export function celebration(stage: Stage) {
  const rnd = random(1877)
  const count = 862
  const quad = new T.PlaneGeometry(0.158, 0.071)
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', quad.attributes.position)
  g.setAttribute('paper', new T.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, rnd), 4))
  g.setIndex(quad.index)
  g.instanceCount = count
  const timer = uniform(new T.Vector3())
  const paper = attribute('paper', 'vec4')
  const m = material('Finish confetti', shader(tint, paper))
  m.positionNode = shader(flight, positionGeometry, paper, timer)
  m.side = T.DoubleSide
  const shower = new T.Mesh(g, m)
  shower.layers.set(FX)
  shower.frustumCulled = false
  stage.scene.add(shower)
  return (game: Game) => {
    shower.visible = game.mode === 'results' && game.wonGame && game.celebration < 9.4
    if (shower.visible) timer.value.set(game.player.x, game.player.z, game.celebration)
  }
}
