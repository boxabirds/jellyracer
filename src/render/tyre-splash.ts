import * as T from 'three/webgpu'
import { attribute, cameraPosition, cubeTexture, positionWorld, sampler, texture } from 'three/tsl'
import { clamp, random, smooth } from '../game/math.ts'
import type { Car } from '../game/physics.ts'
import type { Stage } from './stage.ts'
import { FX, material, shader } from './gpu.ts'

const water = `fn sheet(p:vec3f,eye:vec3f,st:vec4f,noise:texture_2d<f32>,ns:sampler,sky:texture_cube<f32>,ss:sampler,night:f32)->vec4f{
  let uv=vec2f(st.x*.86,st.y*7.19);
  let rough=textureSample(noise,ns,uv);
  let foam=textureSample(noise,ns,uv*vec2f(1.61,2.754)+vec2f(.23,.51));
  let slope=normalize(cross(dpdx(p),dpdy(p)));
  let ray=normalize(p-eye);
  let n=normalize(slope+vec3f(rough.rg-.5,foam.g-.5)*.63);
  let r=reflect(ray,n);
  let env=textureSampleLevel(sky,ss,vec3f(-r.x,r.yz),0.).rgb;
  let froth=clamp(.43+1.76*(rough.b-.46)+2.14*(foam.b-.46)+.2*st.x,0.,1.);
  let ragged=st.x+.53*(rough.b-.41)+.214*(rough.a-.5)+.21*st.z;
  let edge=(1.-smoothstep(.58,1.01,ragged))*(1.-smoothstep(.876,1.,st.x));
  let coverage=smoothstep(.04,.38,st.x+.371*(foam.b-.46))*edge*smoothstep(.066,.53,froth-.37*st.z);
  let glint=pow(max(0.,1.-abs(dot(ray,n))),3.);
  let color=mix(min(env,vec3f(2.4))+.103,vec3f(.68,.93,1.26),froth*.81)+(.34+glint)*smoothstep(.65,.94,ragged);
  return vec4f(color*(1.-.35*night),st.w*coverage*(.17+.32*froth+.16*glint));
}`

// Each row contains the launch state at one point on a tread. Advect the
// rows independently so steering away leaves the sheet behind in space.
type Row = {
  t: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  sideX: number
  sideZ: number
  height: number
  spread: number
  amount: number
  next: boolean
}
const width = 9,
  samples = 56,
  lifetime = 0.342,
  count = 16 * width * samples
export class TyreSplash {
  private trails = Array.from({ length: 16 }, () => [] as Row[])
  private rng = random(71453)
  private mesh: T.Mesh
  private positions = new T.BufferAttribute(new Float32Array(count * 3), 3)
  private data = new T.BufferAttribute(new Float32Array(count * 4), 4)
  private index = new T.BufferAttribute(new Uint16Array(count * 6), 1)
  constructor(stage: Stage) {
    const shape = new T.BufferGeometry()
    for (const a of [this.positions, this.data, this.index]) a.setUsage(T.DynamicDrawUsage)
    shape.setAttribute('position', this.positions)
    shape.setAttribute('launch', this.data)
    shape.setIndex(this.index)
    shape.setDrawRange(0, 0)
    const grain = texture(stage.grain)
    const sky = cubeTexture(stage.probe.texture)
    const mat = material(
      'Tyre splash',
      shader(
        water,
        positionWorld,
        cameraPosition,
        attribute('launch', 'vec4'),
        grain,
        sampler(grain),
        sky,
        sampler(sky),
        stage.light.night,
      ),
    )
    mat.transparent = true
    mat.side = T.DoubleSide
    mat.forceSinglePass = true
    mat.depthWrite = false
    this.mesh = new T.Mesh(shape, mat)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
    this.mesh.layers.set(FX)
    stage.scene.add(this.mesh)
  }
  clear() {
    for (const rows of this.trails) rows.length = 0
  }
  emit(
    id: number,
    car: Car,
    t: number,
    dt: number,
    x: number,
    y: number,
    z: number,
    sx: number,
    sz: number,
    strength: number,
  ) {
    if (strength < 0.046) return
    const rows = this.trails[id]
    // Keep the ridges small even on a slow device. Cut the strip between
    // pools and across a recovery or change of level.
    const slices = Math.ceil(Math.min(4, dt * Math.max(70, car.groundSpeed * 3)))
    const vy = car.ride?.vy ?? 0
    for (let k = 0; k < slices; k++) {
      const ago = (dt * (slices - 1 - k)) / slices
      const prev = rows.at(-1)
      const time = t - ago
      const px = x - car.vx * ago,
        pz = z - car.vz * ago
      rows.push({
        t: time,
        x: px,
        y: y - vy * ago,
        z: pz,
        vx: car.vx,
        vy,
        vz: car.vz,
        sideX: sx,
        sideZ: sz,
        height: (1.2 + 5.84 * strength) * (0.85 + 0.27 * this.rng()),
        spread: (2.05 + 7.24 * strength) * (0.92 + 0.14 * this.rng()),
        amount: Math.sqrt(strength),
        next: !!prev && time - prev.t <= dt + 0.001 && (prev.x - px) ** 2 + (prev.z - pz) ** 2 < 5,
      })
    }
    if (rows.length > samples) rows.splice(0, rows.length - samples)
  }
  draw(time: number) {
    let base = 0,
      n = 0
    for (const rows of this.trails) {
      while (rows.length && time - rows[0].t > lifetime) rows.shift()
      if (rows.length < 2) continue
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]
        const age = clamp(time - row.t, 0, lifetime)
        const f = age / lifetime
        const amount =
          row.amount *
          (1 - smooth((f - 0.13) / 0.83)) *
          (i === 0 || !row.next || (i < rows.length - 1 && !rows[i + 1].next) ? 0 : 1)
        const flight = (1 - Math.exp(-2.1 * age)) / 2.1
        for (let j = 0; j < width; j++) {
          const u = j / (width - 1)
          const fan = 0.065 + u * 0.101 + row.spread * flight * (0.22 + 0.78 * u)
          const carry = flight * (0.47 - 0.185 * u)
          const px = row.x + row.sideX * fan + row.vx * carry
          const pz = row.z + row.sideZ * fan + row.vz * carry
          const rise = flight * row.height * (0.12 + 0.88 * u ** 1.64) - 4.905 * age * age
          this.positions.setXYZ(base, px, row.y + Math.max(-0.045, rise) + row.vy * carry, pz)
          this.data.setXYZW(base, u, row.t, f, amount)
          if (i && j && row.next) {
            const indices = this.index.array
            indices[n++] = base - width - 1
            indices[n++] = base - width
            indices[n++] = base
            indices[n++] = base - width - 1
            indices[n++] = base
            indices[n++] = base - 1
          }
          base++
        }
      }
    }
    this.mesh.visible = !!n
    this.mesh.geometry.setDrawRange(0, n)
    if (!n) return
    for (const a of [this.positions, this.data, this.index]) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, a === this.index ? n : base * a.itemSize)
      a.needsUpdate = true
    }
  }
}
