import { arcade } from '../game/mall.ts'
import { BLOCK } from '../game/map.ts'

// Each gallery starts 16 m from the centre of its atrium. The entrance
// galleries run to the doors instead of the next cross-aisle.
const setback = 16
export const galleryLength = BLOCK - 2 * setback
export const frontLength = arcade.front - arcade.cross - setback
export const bayCount = (length: number) => Math.round(length / 12.5)
const pitch = (length: number) => length / bayCount(length)
const { left, back, right, front, west, cross } = arcade

// World-space light field shared by the architecture, floor and moving gel.
// Use the same geometry in the reflection and probe passes as in the main view.
export const mallLight = `
fn mallMargin(q:vec2f)->f32 {
  let edge=min(q-vec2f(${left},${back}),vec2f(${right},${front})-q);
  return min(edge.x,edge.y);
}
fn mallFill(p:vec3f)->f32 {
  return smoothstep(-3.,4.,mallMargin(p.xz))*(1.-smoothstep(12.,17.,p.y));
}
fn mallLamps(q:vec2f)->vec3f {
  let rel=q-vec2f(${west},${cross});
  let cell=rel-${BLOCK}.*round(rel/${BLOCK}.);
  let vertical=abs(cell.x)<abs(cell.y);
  let aisle=select(cell.yx,cell,vertical);
  let entrance=vertical && rel.y>${setback}.;
  let along=select(abs(aisle.y),rel.y,entrance);
  let pitch=select(${pitch(galleryLength)},${pitch(frontLength)},entrance);
  let bay=(along-${setback}.)/pitch;
  // Alternating pendants down the spine, recessed lights over the
  // shop windows, and one large chandelier at each turn.
  // Sum both rows so a car passing between consecutive bulbs never
  // switches instantaneously from one side's illumination to the other.
  let dx=aisle.xx-vec2f(3.4,-3.4);
  let dz=(fract(.5*bay+vec2f(.25,-.25))-.5)*(2.*pitch);
  let pair=exp(-.043*(dx*dx+dz*dz));
  let pendant=(pair.x+pair.y)*smoothstep(14.,19.,along);
  let side=abs(aisle.x)-11.4;
  let shops=exp(-.126*side*side)*smoothstep(10.,18.,along);
  let atrium=exp(-.0085*dot(cell,cell));
  return vec3f(.52,.423,.699) + vec3f(.745,.464,.283)*pendant
        +vec3f(.22,.426,.61)*shops + vec3f(.786,.495,.286)*atrium;
}
`
