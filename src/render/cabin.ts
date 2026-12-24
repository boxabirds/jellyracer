import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  cubeTexture,
  normalWorld,
  positionGeometry,
  positionWorld,
  sampler,
  texture,
  uv,
} from 'three/tsl'
import {
  ACTORS,
  CABIN,
  GROUND,
  DETAILS,
  POWERS,
  PROBE,
  artTexture,
  canvas2d,
  material,
  shader,
} from './gpu.ts'
import type { Stage } from './stage.ts'
import { Batch, sculta, type Palette } from './mesh.ts'
import type { Game } from '../game/game.ts'
import { syrupColours } from './car.ts'
import { coatTime } from '../game/works.ts'
import { clamp } from '../game/math.ts'
import finish from './cabin.wgsl?raw'

const paint: Palette = {
  rubber: ['#181620', 0],
  obsidian: ['#0b0914', 0],
  lacquer: ['#1f1a35', 2],
  edge: ['#686777', 3],
  graphite: ['#322641', 2],
  paint: ['#ffaac4', 1],
  lamp: ['#81ffea', 4],
  stripe: ['#f8fb61', 4],
  thread: ['#ffd0e7', 1],
}
const face = (w: number, h: number) => {
  const pen = canvas2d(w, h)
  const map = artTexture(pen)
  map.generateMipmaps = false
  map.minFilter = T.LinearFilter
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map }))
  return { pen, map, mesh }
}
function drawRadio(pen: CanvasRenderingContext2D, station: string, track: string, color: string) {
  pen.fillStyle = '#100c29'
  pen.fillRect(0, 0, 512, 160)
  pen.fillStyle = color
  for (let i = 0; i < 6; i++) {
    const height = [34, 64, 99, 62, 82, 40][i]
    pen.fillRect(20 + i * 13, 80 - height / 2, 7, height)
  }
  pen.fillStyle = '#a1fff9'
  pen.font = "900 italic 46px 'Avenir Next',system-ui"
  pen.fillText(station, 114, 69, 372)
  pen.fillStyle = '#fff'
  pen.font = "700 35px 'Avenir Next',system-ui"
  pen.fillText(track, 114, 124, 370)
}
function gauges(pen: CanvasRenderingContext2D, game: Game) {
  const c = game.viewCar
  const ratio = clamp(c.rpm / c.spec.redline)
  pen.fillStyle = '#0c0c1e'
  pen.fillRect(0, 0, 768, 256)
  for (let i = 0; i < 38; i++) {
    const v = i / 38
    pen.fillStyle = v > ratio ? '#2e2543' : v > 0.837 ? '#ff1548' : v > 0.66 ? '#fff347' : '#26ffd3'
    const h = 13 + v * 20
    pen.fillRect(24 + i * 19, 60 - h, 14, h)
  }
  pen.textAlign = 'center'
  pen.fillStyle = '#f6fcff'
  pen.font = "900 italic 124px 'Avenir Next',system-ui"
  pen.fillText(String(Math.round(c.groundSpeed * 3.6)), 388, 182)
  pen.font = "700 30px 'Avenir Next', system-ui"
  pen.fillStyle = '#92edff'
  pen.fillText('KM/H', 388, 223)
  pen.fillStyle = ratio > 0.92 ? '#ff1952' : '#8affff'
  pen.font = "900 italic 105px 'Avenir Next',system-ui"
  pen.fillText(c.gear === -1 ? 'R' : String(c.gear), 144, 181)
  pen.font = "800 28px 'Avenir Next', system-ui"
  pen.fillText('GEAR', 144, 222)
  pen.fillStyle = '#f7ff63'
  pen.font = "900 54px 'Avenir Next', system-ui"
  pen.fillText(String(Math.round(c.rpm / 50) * 50), 616, 148)
  pen.fillStyle = '#fff'
  pen.font = "800 28px 'Avenir Next', system-ui"
  pen.fillText('RPM', 616, 194)
}
function windowRim() {
  const batch = new Batch()
  const line = (points: number[][], r: number, id: string) => {
    const path = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z)))
    batch.part(new T.TubeGeometry(path, 26, r, 10, false), ...paint[id])
  }
  for (const side of [-1, 1]) {
    const rail = (dx: number, z: number) => [
      [side * (0.557 + dx), -0.362, z],
      [side * (0.493 + dx), 0.114, z],
      [side * (0.418 + dx), 0.437, z],
      [side * (0.322 + dx), 0.482, z],
    ]
    line(rail(0, -0.002), 0.061, 'rubber')
    line(rail(-0.022, 0.009), 0.033, 'paint')
    line(rail(-0.034, 0.019), 0.023, 'lacquer')
  }
  line(
    [
      [-0.52, 0.504, 0],
      [-0.28, 0.502, 0],
      [0, 0.51, 0],
      [0.28, 0.502, 0],
      [0.52, 0.504, 0],
    ],
    0.05,
    'rubber',
  )
  return batch.geometry()
}
function makeLucky() {
  const b = new Batch()
  const oval = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    col: string,
    mode: number,
  ) => {
    b.part(new T.SphereGeometry(1, 20, 12).scale(w, h, d).translate(x, y, z), col, mode)
  }
  oval(0, 0, 0, 0.049, 0.008, 0.041, '#120e27', 2)
  oval(0, 0.037, 0, 0.039, 0.038, 0.034, '#ff69aa', 5)
  for (const s of [-1, 1]) {
    oval(s * 0.022, 0.069, 0, 0.012, 0.016, 0.009, '#ff77b6', 5)
    oval(s * 0.012, 0.039, 0.032, 0.004, 0.007, 0.003, '#251136', 0)
    oval(s * 0.012 - 0.001, 0.042, 0.035, 0.0015, 0.0016, 0.001, '#ffffff', 4)
    oval(s * 0.021, 0.032, 0.028, 0.006, 0.003, 0.002, '#ff3874', 4)
    oval(s * 0.036, 0.025, 0.011, 0.011, 0.013, 0.011, '#ff8aca', 5)
    oval(s * 0.015, 0.011, 0.017, 0.014, 0.009, 0.016, '#ff8aca', 5)
  }
  oval(0, 0.031, 0.034, 0.0045, 0.0035, 0.002, '#7b1547', 0)
  return b.geometry()
}

export async function makeCabin(stage: Stage) {
  const [consoleParts, wheelParts, bladeParts] = await Promise.all(['dash', 'steering', 'blade'].map(sculta))
  const { camera, light, renderer, scene } = stage
  const env = cubeTexture(stage.probe.texture)
  const trim = material(
    'Jelly cockpit',
    shader(
      finish,
      positionWorld,
      positionGeometry,
      normalWorld,
      cameraPosition,
      attribute('pigment', 'vec4'),
      light.playerPaint,
      light.sun,
      light.night,
      light.weather,
      env,
      sampler(env),
    ),
  )
  const root = new T.Group()
  scene.add(root)
  camera.layers.enable(CABIN)
  const dash = new T.Mesh(new Batch().model(consoleParts, paint).geometry(), trim)
  const ring = new T.Mesh(new Batch().model(wheelParts, paint).geometry(), trim)
  const blade = new Batch().model(bladeParts, paint).geometry()
  const left = new T.Mesh(blade, trim)
  const right = new T.Mesh(blade, trim)
  const frame = new T.Mesh(windowRim(), trim)
  const lucky = new T.Mesh(makeLucky(), trim)
  lucky.position.set(0.34, 0.044, -0.013)
  dash.add(lucky)
  const led = face(768, 256),
    radio = face(512, 160)
  led.mesh.position.set(0, -0.012, 0.087)
  led.mesh.scale.set(0.335, 0.12, 1)
  radio.mesh.position.set(0.462, -0.049, 0.099)
  radio.mesh.scale.set(0.202, 0.064, 1)
  dash.add(led.mesh, radio.mesh)
  root.add(dash, ring, left, right, frame)
  // A small rear-facing camera gives the driving mirror an independent
  // perspective. No cockpit surfaces are present in its layer mask.
  const rear = stage.rear
  rear.layers.enable(ACTORS)
  rear.layers.enable(GROUND)
  rear.layers.enable(DETAILS)
  rear.layers.enable(POWERS)
  rear.layers.enable(PROBE)
  const mirror = new T.RenderTarget(384, 108, { type: T.HalfFloatType })
  const mirrorTex = texture(mirror.texture)
  const backing = new Batch()
  backing.part(new T.BoxGeometry(0.015, 0.096, 0.012).translate(0, 0.08, -0.005), ...paint.rubber)
  backing.part(new T.BoxGeometry(0.341, 0.104, 0.019), ...paint.lacquer)
  const glass = new T.Mesh(
    new T.PlaneGeometry(0.322, 0.089),
    material(
      'Rear view',
      shader(
        'fn rearview(image:texture_2d<f32>,s:sampler,u:vec2f)->vec4f{return vec4f(textureSampleLevel(image,s,vec2f(1.-u.x,1.-u.y),0.).rgb*vec3f(.63,.763,.807)+vec3f(.017,.023,.042),1.);}',
        mirrorTex,
        sampler(mirrorTex),
        uv(),
      ),
    ),
  )
  glass.position.z = 0.01
  const housing = new T.Mesh(backing.geometry(), trim)
  housing.add(glass)
  root.add(housing)
  root.traverse((child) => {
    child.layers.set(CABIN)
    child.frustumCulled = false
  })
  let last = -1,
    mirrorTime = -1,
    lastTuned = ''
  const anchor = (obj: T.Object3D, x: number, y: number, depth: number, k: number) => {
    obj.position.set(x * k * depth, y * k * depth, -depth)
    obj.scale.setScalar(k * depth)
  }
  return function drive(
    game: Game,
    visible: boolean,
    song: string,
    displayPowers: (game: Game, camera: T.PerspectiveCamera) => void,
    mount?: DOMRect,
  ) {
    root.visible = visible
    light.wipe.value.set(-1, 0, 0, 0)
    light.syrup.value.w = 0
    if (!visible) return
    const { viewCar: car, time, wipers } = game
    if (car.syrup > 0) {
      const c = syrupColours[car.dye]
      light.syrup.value.set(c.r, c.g, c.b, car.syrup / coatTime)
      const seed = Number.isFinite(car.syrupAt) ? Math.round(car.syrupAt * 12) % 97 : car.dye
      if (game.watching) light.spill.value.set(coatTime - car.syrup, 0, seed)
      else light.spill.value.set(wipers.syrupAge, wipers.syrupTurns, seed)
    }
    root.quaternion.copy(camera.quaternion)
    root.position.copy(camera.position)
    const aspect = camera.aspect
    const k = 2 * Math.tan((camera.fov * Math.PI) / 360)
    const narrow = clamp((1 - aspect) * 1.7)
    const drift = clamp(car.ay * 0.00062, -0.016, 0.016)
    const lift = clamp(car.ax * 0.00043, -0.012, 0.012)
    anchor(dash, drift, -0.356 + lift, 0.437, k)
    anchor(ring, drift * 1.4, -0.548 + lift * 1.3, 0.279, k)
    dash.scale.z *= 1 - 0.51 * narrow
    ring.scale.multiplyScalar(1 - 0.174 * narrow)
    ring.position.y += narrow * 0.021 * k * 0.279
    ring.rotation.set(-0.048, 0, -car.wheelAngle * 3.52)
    anchor(frame, 0, 0, 0.456, k)
    frame.scale.x *= aspect
    frame.scale.x *= 1 + 0.137 * narrow
    frame.visible = true
    lucky.rotation.z = -0.021 * car.ay + 0.04 * Math.cos(time * 5.3) + car.gel.at(0.19, -0.6, 0) * 0.75
    lucky.rotation.x = -0.012 * car.ax
    lucky.scale.y = 1 - 0.036 * Math.cos(time * 5.3) + clamp(car.bounce, -0.19, 0.19)
    if (time - last > 0.041 || time < last) {
      last = time
      gauges(led.pen, game)
      led.map.needsUpdate = true
    }
    if (lastTuned !== song + car.spec.id) {
      lastTuned = song + car.spec.id
      drawRadio(radio.pen, 'JELLY FM', song || 'STANDBY', car.spec.paint)
      radio.map.needsUpdate = true
    }
    housing.visible = !!mount || aspect > 1.25
    if (housing.visible) {
      if (mount) {
        const x = (mount.left + mount.width / 2 - innerWidth / 2) / innerHeight
        const y = 0.5 - (mount.top + mount.height / 2) / innerHeight
        anchor(housing, x, y, 0.421, k)
        housing.scale.multiplyScalar(mount.width / (0.341 * innerHeight))
      } else anchor(housing, aspect * 0.218, 0.326, 0.421, k)
      if (time - mirrorTime > 0.049 || mirrorTime > time) {
        // Face the bottle labels towards this lens and build the smoke
        // from behind. The main pass prepares its own view afterwards.
        displayPowers(game, rear)
        const target = renderer.getRenderTarget()
        renderer.setRenderTarget(mirror)
        renderer.render(scene, rear)
        renderer.setRenderTarget(target)
        mirrorTime = time
      }
    }
    // Normalised coordinates keep the wipers and the clearing arcs aligned
    // while the camera zooms, including portrait and ultra-wide views.
    const a = -Math.min(0.48, 0.29 * aspect + narrow * 0.08)
    const b = Math.min(0.187, 0.086 * aspect + narrow * 0.04)
    anchor(left, a, -0.291, 0.645, k)
    anchor(right, b, -0.318, 0.673, k)
    left.rotation.z = right.rotation.z = wipers.angle
    right.scale.x *= 0.91
    light.wipe.value.set(wipers.film, wipers.travel, wipers.stopped, wipers.speed)
    light.blades.value.set(a, b, aspect, car.speed)
  }
}
