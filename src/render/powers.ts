import { floorHeight } from '../game/works.ts'
import * as T from 'three/webgpu'
import { cameraPosition, cubeTexture, normalWorld, positionWorld, sampler, uniform, uv } from 'three/tsl'
import type { Game } from '../game/game.ts'
import { maxCharges, slickLength, slickWidth } from '../game/pickups.ts'
import type { Slick } from '../game/powers.ts'
import { surface } from '../game/map.ts'
import { advanceStation } from '../game/candy.ts'
import { chamfer } from '../game/ride.ts'
import { onTrack, trackFor, type TrackPoint } from '../game/skyway.ts'
import { powerArt } from '../ui/power-art.ts'
import { ACTORS, POWERS, artTexture, canvas2d, material, shader } from './gpu.ts'
import { Batch, sculta } from './mesh.ts'
import type { Stage } from './stage.ts'
import { makeIce } from './ice.ts'
import { makeExhaust } from './exhaust.ts'
import slickSource from './slick.wgsl?raw'

const padSource = `fn pad(tex:vec2f, tint:vec3f, w:vec4f, intensity:f32)->vec4f {
  let q=(tex-.5)*2.;
  let r=length(q);
  let ring=1.-smoothstep(.023,.052,abs(r-.723));
  let inner=1.-smoothstep(.006,.031,abs(r-.591-.034*sin(w.x*3.)));
  let wave=.5+.5*cos(39.*r-w.x*6.);
  let pulse=1.-smoothstep(.31,1.,r);
  let color=tint*(1.05+1.83*ring+.66*inner)+.058;
  return vec4f(color, (pulse*(.26+.08*wave)+ring*.84+inner*.48)*intensity);
}`

function pad(stage: Stage, color: string, boost: number) {
  const tint = uniform(new T.Color(color))
  const m = material('Power glow', shader(padSource, uv(), tint, stage.light.weather, uniform(boost)))
  m.depthWrite = false
  m.transparent = true
  m.blending = T.AdditiveBlending
  const floor = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m)
  floor.renderOrder = -12
  floor.layers.set(POWERS)
  return floor
}

function sticker(path: string) {
  const ctx = canvas2d(256, 256)
  ctx.scale(256 / 24, 256 / 24)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 2.6
  ctx.strokeStyle = '#ffffff'
  ctx.stroke(new Path2D(path))
  const m = new T.MeshBasicMaterial({
    map: artTexture(ctx),
    transparent: true,
    color: new T.Color(2.3, 2.3, 2.3),
    depthWrite: false,
  })
  const mark = new T.Mesh(new T.PlaneGeometry(1.057, 1.057), m)
  mark.layers.set(ACTORS)
  mark.renderOrder = -9
  mark.position.z = 0.64
  return mark
}

const x = new T.Vector3(),
  y = new T.Vector3(),
  z = new T.Vector3(),
  basis = new T.Matrix4()
function orient(mesh: T.Object3D, p: TrackPoint | undefined, heading: number) {
  if (!p) mesh.rotation.set(0, -heading, 0)
  else
    mesh.quaternion.setFromRotationMatrix(
      basis.makeBasis(x.copy(p.right), y.copy(p.up), z.copy(p.forward).negate()),
    )
}

// Slicks take the exact camber of the road. A flat decal here can stick
// out in mid-air or disappear into the deck as the track curls upwards.
function film(stage: Stage) {
  const env = cubeTexture(stage.probe.texture)
  const life = uniform(0)
  const frozen = uniform(0)
  const m = material(
    'Oil film',
    shader(
      slickSource,
      uv(),
      positionWorld,
      cameraPosition,
      normalWorld,
      env,
      sampler(env),
      stage.light.weather,
      life,
      frozen,
    ),
  )
  m.transparent = true
  m.depthWrite = false
  const geo = new T.PlaneGeometry(1, 1, 12, 16)
  const mesh = new T.Mesh(geo, m)
  mesh.layers.set(POWERS)
  mesh.renderOrder = -16
  mesh.name = 'Oil slick'
  stage.scene.add(mesh)
  const pos = geo.getAttribute('position'),
    tex = geo.getAttribute('uv')
  let lastStation: number | undefined
  let last: Slick | undefined
  function update(s: Slick) {
    life.value = s.left
    frozen.value = Number(!!s.frozen)
    if (s === last && s.s === lastStation) return
    lastStation = s.s
    last = s
    const sin = Math.sin(s.heading),
      cos = Math.cos(s.heading)
    for (let i = 0; i < pos.count; i++) {
      const u = (tex.getX(i) - 0.5) * 2.34 * slickWidth
      const v = (tex.getY(i) - 0.5) * 2.34 * slickLength
      if (s.s !== undefined) {
        const road = trackFor(s.road!)!
        const p = road.at(advanceStation(road.fork, s.s, v, !!s.outside), s.outside)
        const a = Math.max(-8.6, Math.min(8.6, s.u! + u))
        const point = onTrack(p, a, 0.093 + chamfer(a))
        pos.setXYZ(i, point.x, point.y, point.z)
      } else {
        const x = s.x + u * cos + v * sin,
          z = s.z + u * sin - v * cos
        pos.setXYZ(i, x, floorHeight(x, z) + surface(x, z) + 0.072, z)
      }
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
  }
  return { mesh, update }
}

export async function makePowers(stage: Stage, painted: T.Material) {
  const parts = await sculta('refill')
  const exhaust = makeExhaust(stage)
  const ice = makeIce(stage)
  const bottles = powerArt.map(({ color, path }, i) => {
    const geo = new Batch()
      .model(parts, {
        gel: [[0x1df38c, 0xff8f0a, 0xaf5aff, 0x0bbdff][i], 4],
        neck: [color, 4],
        cap: [0x453770, 4],
        ridge: [color, 6],
        lip: [color, 6],
        seal: [0x171033, 7],
        glint: [0xffffff, 6],
      })
      .geometry()
    const body = new T.Mesh(geo, painted)
    body.layers.set(ACTORS)
    body.renderOrder = -10
    body.add(sticker(path))
    const floor = pad(stage, color, 1)
    return { body, floor, used: 0, pool: [] as { body: T.Mesh; floor: T.Mesh }[] }
  })
  const slicks: ReturnType<typeof film>[] = []
  const glue = Array.from({ length: 4 }, () => {
    const g = pad(stage, powerArt[0].color, 0.78)
    g.name = 'Glue grip'
    stage.scene.add(g)
    return g
  })
  return (game: Game, camera: T.PerspectiveCamera, hide = false) => {
    const racing = game.racing || game.mode === 'roam'
    for (const entry of bottles) entry.used = 0
    const eye = camera.position
    if (racing && !hide && !game.out)
      for (const item of game.powers.items) {
        if (!game.powers.available(item.id) || game.powers.kit.stock[item.kind] >= maxCharges) continue
        const d2 = (item.x - eye.x) ** 2 + (item.z - eye.z) ** 2 + (item.y - eye.y) ** 2
        if (d2 > 182 ** 2 || d2 < 2.8 ** 2) continue
        const entry = bottles[item.kind]
        if (entry.used === entry.pool.length) {
          const body = entry.body.clone(),
            floor = entry.floor.clone()
          body.name = 'Refill ' + powerArt[item.kind].label
          entry.pool.push({ body, floor })
          stage.scene.add(body, floor)
        }
        const { body, floor } = entry.pool[entry.used++]
        body.visible = floor.visible = true
        const p = item.deck ? trackFor(item.road!)!.at(item.s, item.outside) : undefined
        orient(floor, p, item.heading)
        floor.position.set(item.x, item.y + 0.112, item.z)
        floor.scale.set(5.16, 1, 5.16)
        const t = game.time * 2.94 + item.id
        body.position.copy(floor.position)
        body.position.addScaledVector(
          y.set(0, 1, 0).applyQuaternion(floor.quaternion),
          1.59 + 0.115 * Math.sin(t),
        )
        body.quaternion.copy(camera.quaternion)
        body.rotateY(0.16 * Math.sin(t * 0.62))
        body.rotateZ(0.106 * Math.cos(t * 0.73))
        body.scale.setScalar(0.988 + 0.042 * Math.sin(t * 0.89))
      }
    for (const entry of bottles)
      for (let i = entry.used; i < entry.pool.length; i++)
        entry.pool[i].floor.visible = entry.pool[i].body.visible = false
    let count = 0
    if (racing)
      for (const s of game.powers.slicks) {
        if ((s.x - eye.x) ** 2 + (s.z - eye.z) ** 2 > 145 ** 2) continue
        if (count === slicks.length) slicks.push(film(stage))
        const oil = slicks[count++]
        oil.mesh.visible = true
        oil.update(s)
      }
    for (let i = count; i < slicks.length; i++) slicks[i].mesh.visible = false
    for (const [i, g] of glue.entries()) {
      const c = game.drivers[i]
      g.visible = racing && !!c?.glued && !c.ride?.air && !c.ride?.jump
      if (!g.visible) continue
      const r = c.ride
      orient(g, r?.point, c.heading)
      if (r) g.rotateY(-r.yaw)
      g.position.set(c.x, c.elevation, c.z)
      g.translateY(0.126)
      g.scale.set(3.85, 1, c.spec.half * 2.92)
    }
    ice(game, racing)
    exhaust(game, camera)
  }
}
