import { floorHeight } from '../game/works.ts'
import * as T from 'three/webgpu'
import { railroadTrack } from '../game/skyway.ts'
import { align } from './aerial.ts'
import { attribute, positionGeometry, uniform } from 'three/tsl'
import { FX, ACTORS, material, shader, artTexture, canvas2d } from './gpu.ts'
import type { Game } from '../game/game.ts'
import { braking, type Circuit } from '../game/circuit.ts'
import { District } from './district.ts'
import { DynamicMesh } from './mesh.ts'
import { surface } from '../game/map.ts'
import type { Stage } from './stage.ts'
import { distance } from '../game/math.ts'

const pathCode = `fn raceLine(loc:vec3f,dye:vec4f,state:vec4f)->vec4f{
  let delta=dye.a-state.x;
  let far=state.y-dye.a;
  let turn=step(.1,abs(dye.r));
  let pulse=.67+.33*sin(delta*.282-state.z*3.);
  let k=smoothstep(2.,7.,delta)*(1.-smoothstep(47.,94.,delta))*step(-7.,far);
  let slow=(1.-smoothstep(-1.,8.,state.w-delta))*(1.-step(.5,turn));
  let alpha=(mix(.854,.628,turn)+slow*.12)*k*pulse;
  let hue=mix(vec3f(.165,2.43,2.23),vec3f(2.93,2.,.14),turn);
  return vec4f(mix(hue,vec3f(3.56,.111,.22),slow),alpha);
}`
const flagCode = `fn flag(p:vec3f,color:vec4f)->vec4f{
  let stripe=1.-smoothstep(1.,5.6,p.y);
  let edge=select(1.,.57+.29*stripe,color.w>.91);
  let fade=smoothstep(.1,4.,length(p.xz)*.53+p.y);
  return vec4f(color.rgb*edge,fade);
}`
const strip = `fn stripe(p:vec3f,uv:vec2f)->vec4f{
  let block=floor((p.x+10.5)*2.)+floor((p.z+1.5)*2.);
  let dark=(i32(abs(block))%2)==0;
  return vec4f(select(vec3f(1.62),vec3f(.019,.012,.036),dark),.74);
}`

function ribbon(course: Circuit) {
  const d = new District()
  for (let s = 1; s < course.length; s += 5.36) {
    if (course.track && s >= course.track.entry && s <= course.track.exit) continue
    const p = course.sample(s)
    d.at(p.x, p.z, -p.heading)
    const begin = d.pos.length / 3
    const w = p.bend ? 1.488 : 0.978
    for (const [x, z] of [
      [-1, 0.51],
      [0, -0.39],
      [1, 0.51],
      [1, 0.06],
      [0, -0.94],
      [-1, 0.06],
    ]) {
      d.pos.push(d.worldX(x * w, z * 1.35), 0.033, d.worldZ(x * w, z * 1.35))
      d.rgba.push(p.bend ? 1 : 0, 0, 0, s)
    }
    for (const i of [0, 1, 4, 0, 4, 5, 1, 2, 3, 1, 3, 4]) d.indices.push(begin + i)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(d.pos, 3))
  g.setAttribute('pigment', new T.Float32BufferAttribute(d.rgba, 4))
  g.setIndex(d.indices)
  return g
}

function gateGeometry(finish = false) {
  const d = new District()
  const hot = new T.Color().setRGB(2.69, 0.167, 0.576)
  const core = finish ? hot : new T.Color().setRGB(0.076, 2.8, 2.264)
  const white = new T.Color().setRGB(2.4, 2.2, 1.64)
  for (const s of [-1, 1]) {
    d.slab(s * 10.14, 2.781, 0, 0.411, 5.56, 0.472, 0.198, 0.18, core, 1)
    d.slab(s * 10.14, 2.404, 0, 0.185, 4.81, 0.486, 0.089, 0.06, white)
    d.ball(s * 10.14, 5.444, 0, 0.462, 0.512, 0.483, core)
    d.rod([s * 10.14, 5.44, 0], [s * 8.786, 6.58, 0], 0.178, core)
    d.ball(s * 8.786, 6.58, 0, 0.218, 0.217, 0.218, core)
  }
  d.box(0, 6.58, 0, 17.64, 0.188, 0.23, core)
  d.box(0, 0.04, 0, 20.2, 0.044, 0.267, core)
  return d.geometry()
}

function sign(text: string) {
  const ctx = canvas2d(1024, 180)
  ctx.fillStyle = '#22143e'
  ctx.strokeStyle = '#fafffb'
  ctx.lineWidth = 8
  ctx.beginPath()
  ctx.roundRect(5, 6, 1014, 168, 64)
  ctx.fill()
  ctx.stroke()
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  ctx.font = 'italic 1000 96px Arial Black, sans-serif'
  ctx.fillText(text, 512, 100, 903)
  return artTexture(ctx)
}
function chevrons() {
  const ctx = canvas2d(1024, 256)
  ctx.fillStyle = '#261536df'
  ctx.beginPath()
  ctx.roundRect(5, 5, 1014, 246, 49)
  ctx.fill()
  ctx.fillStyle = '#ffff38'
  for (let i = 0; i < 5; i++) {
    const x = 36 + i * 194
    ctx.beginPath()
    ctx.moveTo(x, 31)
    ctx.lineTo(x + 83, 31)
    ctx.lineTo(x + 161, 128)
    ctx.lineTo(x + 83, 225)
    ctx.lineTo(x, 225)
    ctx.lineTo(x + 78, 128)
    ctx.fill()
  }
  return artTexture(ctx)
}

const returnCode = `fn returnArrow(p:vec3f,step:f32,state:vec4f)->vec4f {
  let q=vec2f(abs(p.x),p.z);
  let edge=max(q.x-1.36,abs(q.y-.75*q.x+.53)-.376);
  let pulse=.5+.5*sin(step*.47-state.z*6.);
  let highlight=mix(vec3f(.029,1.17,1.55),vec3f(.38,3.27,3.04),pulse);
  let color=mix(highlight,vec3f(.016,.019,.05),smoothstep(-.024,.015,edge));
  let fade=smoothstep(1.2,4.4,step)*(1.-smoothstep(67.,108.,step));
  return vec4f(color,(1.-smoothstep(.11,.17,edge))*fade);
}`

export class RaceLine {
  private state = uniform(new T.Vector4())
  private path: T.Mesh
  private detour: DynamicMesh
  private meters = new T.InstancedBufferAttribute(new Float32Array(32), 1)
  private pose = new T.Object3D()
  private gate: T.Mesh
  private finish: T.Mesh
  private sign: T.Mesh
  private end: T.Mesh
  private nextLap: T.Mesh
  private cityExit: T.Mesh
  private turn: T.Mesh
  private stripe: T.Mesh
  private group = new T.Group()
  private route?: Circuit
  constructor(stage: Stage) {
    const marker = material(
      'Back to track',
      shader(returnCode, positionGeometry, attribute('guideStep', 'float'), this.state),
    )
    marker.transparent = true
    marker.depthWrite = false
    const arrow = new T.PlaneGeometry(3.38, 3.14).rotateX(-Math.PI / 2)
    arrow.setAttribute('guideStep', this.meters)
    this.detour = new DynamicMesh(arrow, marker, 32)
    this.detour.name = 'Back to track'
    this.detour.layers.set(FX)
    this.detour.renderOrder = -11
    this.group.add(this.detour)
    const pigment = attribute('pigment', 'vec4')
    const route = material('Racing arrows', shader(pathCode, positionGeometry, pigment, this.state))
    route.transparent = true
    route.side = T.DoubleSide
    route.forceSinglePass = true
    route.depthWrite = false
    this.path = new T.Mesh(new T.BufferGeometry(), route)
    this.path.layers.set(FX)
    this.path.renderOrder = -15
    const structure = material('Gummy checkpoint', shader(flagCode, positionGeometry, pigment))
    this.gate = new T.Mesh(gateGeometry(), structure)
    this.finish = new T.Mesh(gateGeometry(true), structure)
    const flag = (w: number, h: number, map: T.Texture) => {
      const m = new T.MeshBasicMaterial({
        map,
        transparent: true,
        depthWrite: false,
        color: new T.Color(1.843, 1.762, 1.385),
        side: T.DoubleSide,
      })
      const mesh = new T.Mesh(new T.PlaneGeometry(w, h), m)
      mesh.layers.set(ACTORS)
      mesh.renderOrder = -13
      return mesh
    }
    this.sign = flag(6.03, 1.071, sign('CHECKPOINT'))
    this.end = flag(6.512, 1.153, sign('FINISH'))
    this.nextLap = flag(6.512, 1.153, sign('NEXT LAP'))
    this.turn = flag(11.2, 2.84, chevrons())
    this.cityExit = flag(14.5, 2.56, sign('↑  SAKURA QUAY'))
    const junction = railroadTrack.at(railroadTrack.cityExit)
    this.cityExit.position.set(junction.pos.x, junction.pos.y + 6.8, junction.pos.z + 38)
    this.group.add(this.cityExit)
    const check = material('Start line', shader(strip, positionGeometry, attribute('uv', 'vec2')))
    check.depthWrite = false
    check.transparent = true
    this.stripe = new T.Mesh(new T.PlaneGeometry(20.5, 1.5).rotateX(-Math.PI / 2), check)
    this.stripe.layers.set(FX)
    this.stripe.position.set(0, 0.038, 8.5)
    this.stripe.renderOrder = -13
    this.gate.layers.set(ACTORS)
    this.finish.layers.set(ACTORS)
    this.gate.add(this.sign, this.nextLap)
    this.finish.add(this.end)
    this.end.position.y = this.nextLap.position.y = this.sign.position.y = 6.583
    this.group.add(this.path, this.gate, this.finish, this.turn, this.stripe)
    stage.scene.add(this.group)
  }
  private drawReturn(game: Game) {
    const { path } = game.rejoin,
      mesh = this.detour
    mesh.visible = path.length > 1
    this.path.visible = !mesh.visible
    if (!mesh.visible) return
    const pose = this.pose
    let total = 0,
      previous = 0
    mesh.active = 0
    for (let i = 1; i < path.length && total < 108; i++) {
      const from = i === 1 ? game.player : path[i - 1],
        to = path[i]
      const length = distance(from, to)
      if (length < 0.15) continue
      const h = Math.atan2(to.x - from.x, from.z - to.z)
      if (i > 1 && Math.cos(h - previous) < -0.68) break
      pose.rotation.y = -h
      previous = h
      // Anchor the arrows to each junction, so they stay put as the
      // starting point changes under a moving car.
      for (
        let d = length - Math.floor((length - 1.7) / 5.15) * 5.15;
        d < length && total + d < 108 && mesh.active < 32;
        d += 5.15
      ) {
        const x = from.x + (to.x - from.x) * (d / length),
          z = from.z + (to.z - from.z) * (d / length)
        pose.position.set(x, Math.max(0.063, surface(x, z) + floorHeight(x, z) + 0.12), z)
        pose.updateMatrix()
        this.meters.setX(mesh.active, total + d)
        mesh.setMatrixAt(mesh.active++, pose.matrix)
      }
      total += length
    }
    this.meters.needsUpdate = mesh.instanceMatrix.needsUpdate = true
  }
  draw(game: Game, hide = false) {
    this.group.visible = game.racing && !hide
    if (!this.group.visible) return
    if (game.circuit !== this.route) {
      this.route = game.circuit
      this.path.geometry.dispose()
      this.path.geometry = ribbon(this.route)
    }
    const { viewLap: lap, circuit } = game,
      goal = lap.goal
    this.cityExit.visible = !!circuit.track?.railroad
    this.drawReturn(game)
    const plan = braking(lap, game.viewCar, game.weather.water)
    this.state.value.set(
      lap.s,
      goal.s,
      game.time,
      plan.brake ? -1 : plan.margin > 0 ? Math.min(182, plan.margin) : 182,
    )
    const start = circuit.sample(0),
      ahead = lap.passed === 0 ? 3.5 : 0
    this.stripe.position.set(
      start.x + Math.sin(start.heading) * ahead,
      0.038,
      start.z - Math.cos(start.heading) * ahead,
    )
    this.stripe.rotation.y = -start.heading
    const atLine = lap.next >= circuit.gates.length - 1
    this.gate.visible = !atLine || !lap.finalLap
    this.sign.visible = !atLine
    this.nextLap.visible = atLine && !lap.finalLap
    this.finish.visible = !this.gate.visible
    const active = this.gate.visible ? this.gate : this.finish
    if (circuit.track) {
      const p = circuit.track.at(goal.s)
      align(active, p)
      active.position.copy(p.pos)
      active.visible = goal.s - lap.s < 310
    } else {
      active.position.set(goal.x, 0, goal.z)
      active.rotation.set(0, -goal.heading, 0)
    }
    const corner = circuit.corners[lap.next]
    this.turn.visible =
      !game.rejoin.cause && !!corner && lap.s < corner.s + 9 && distance(game.viewCar, corner) < 206
    if (this.turn.visible) {
      const h = corner.heading - (corner.turn * Math.PI) / 4
      this.turn.position.set(corner.x + Math.sin(h) * 9.73, 2.36, corner.z - Math.cos(h) * 9.73)
      this.turn.rotation.y = -h
      this.turn.scale.x = corner.turn
    }
  }
}
