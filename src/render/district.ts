import * as T from 'three/webgpu'
import { Batch, type RGB } from './mesh.ts'
import type { Tile } from './signs.ts'

const full: Tile = [0, 0, 1, 1]
const box = new T.BoxGeometry()
const sphere = new T.SphereGeometry(1, 12, 8)
const cylinder = new T.CylinderGeometry(1, 1, 1, 10)
const tau = 2 * Math.PI
const vec = new T.Vector3(),
  up = new T.Vector3(0, 1, 0),
  quat = new T.Quaternion()
const matrix = new T.Matrix4(),
  scale = new T.Vector3(),
  color = new T.Color()

/** Geometry in facade coordinates. +Z is out towards the street. All
 * geometry in an entire block shares one index buffer and one material. */
export class District extends Batch {
  x = 0
  z = 0
  sin = 0
  cos = 1
  rot = 0
  at(x: number, z: number, yaw = 0) {
    this.x = x
    this.z = z
    this.rot = yaw
    this.sin = Math.sin(yaw)
    this.cos = Math.cos(yaw)
    return this
  }
  worldX(x: number, z: number) {
    return this.x + x * this.cos + z * this.sin
  }
  worldZ(x: number, z: number) {
    return this.z - x * this.sin + z * this.cos
  }
  place(x: number, y: number, z: number, w = 1, h = 1, d = 1, angle = 0) {
    vec.set(this.worldX(x, z), y, this.worldZ(x, z))
    quat.setFromAxisAngle(up, this.rot + angle)
    return matrix.compose(vec, quat, scale.set(w, h, d))
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, c: RGB, k = 0, turn = 0) {
    this.part(box, c, k, this.place(x, y, z, w, h, d, turn))
  }
  ball(x: number, y: number, z: number, w: number, h: number, d: number, c: RGB, k = -2) {
    this.part(sphere, c, k, this.place(x, y, z, w, h, d))
  }
  post(x: number, y: number, z: number, r: number, h: number, c: RGB, k = 0) {
    this.part(cylinder, c, k, this.place(x, y, z, r, h, r))
  }
  rod(a: number[], b: number[], radius: number, c: RGB, k = 0) {
    const start = new T.Vector3(this.worldX(a[0], a[2]), a[1], this.worldZ(a[0], a[2]))
    const end = new T.Vector3(this.worldX(b[0], b[2]), b[1], this.worldZ(b[0], b[2]))
    const len = start.distanceTo(end)
    vec.copy(end).sub(start).normalize()
    quat.setFromUnitVectors(up, vec)
    this.part(cylinder, c, k, matrix.compose(start.lerp(end, 0.5), quat, scale.set(radius, len, radius)))
  }
  panel(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    tile: Tile = full,
    turn = 0,
    brightness = 1.7,
    window = false,
    tilt = 0,
  ) {
    const sin = Math.sin(this.rot + turn),
      cos = Math.cos(this.rot + turn)
    const ox = this.worldX(x, z),
      oz = this.worldZ(x, z)
    const lift = Math.sin(tilt),
      face = Math.cos(tilt)
    const start = this.pos.length / 3
    for (let i = 0; i < 4; i++) {
      const right = i === 1 || i === 2,
        top = i >= 2
      const offset = w * (right ? 0.5 : -0.5)
      const up = h * (top ? 0.5 : -0.5)
      this.pos.push(ox + cos * offset - sin * lift * up, y + face * up, oz - sin * offset - cos * lift * up)
      this.norm.push(sin * face, lift, cos * face)
      this.uv.push(tile[right ? 2 : 0], tile[top ? 1 : 3])
      this.rgba.push(brightness, brightness, brightness, window ? -9 : -8)
    }
    this.indices.push(start, start + 1, start + 2, start, start + 2, start + 3)
  }
  // Moulded slab with independent corner radius and top/bottom roll.
  // UV distances are measured around the contour, down to curved corners.
  slab(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r: number,
    bevel: number,
    c: RGB,
    k = 0,
    segments = 3,
  ) {
    const begin = this.pos.length / 3
    const b = Math.min(r * 0.989, h * 0.495, bevel)
    const rings = b > 0 ? [-1.571, -0.81, 0, 0, 0.81, 1.571] : [0, 0]
    const count = 4 * (segments + 1) + 1
    const pigment = color.set(c)
    const emit = (dx: number, dy: number, dz: number, nx: number, ny: number, nz: number, u: number) => {
      this.pos.push(this.worldX(x + dx, z + dz), y + dy, this.worldZ(x + dx, z + dz))
      this.norm.push(this.cos * nx + this.sin * nz, ny, this.cos * nz - this.sin * nx)
      this.uv.push(u, dy + h * 0.5)
      this.rgba.push(pigment.r, pigment.g, pigment.b, k)
    }
    for (let j = 0; j < rings.length; j++) {
      const ring = rings[j],
        cos = Math.cos(ring),
        sin = Math.sin(ring)
      const dy = (j >= rings.length / 2 ? 1 : -1) * (h * 0.5 - b) + b * sin,
        rad = r - b * (1 - cos)
      let dist = 0,
        lx = 0,
        lz = 0
      for (let f = 0; f < count; f++) {
        const i = f % (count - 1)
        const corner = Math.floor(i / (segments + 1))
        const t = (corner + (i % (segments + 1)) / segments) * tau * 0.25
        const nx = Math.sin(t),
          nz = Math.cos(t)
        const dx = (corner < 2 ? 1 : -1) * (w / 2 - r) + nx * rad
        const dz = (corner === 0 || corner === 3 ? 1 : -1) * (d / 2 - r) + nz * rad
        if (f > 0) dist += Math.hypot(dx - lx, dz - lz)
        emit(dx, dy, dz, nx * cos, sin, nz * cos, dist)
        lx = dx
        lz = dz
        if (j && f > 0) {
          const a = begin + (j - 1) * count + f - 1
          this.indices.push(a, a + 1, a + count, a + count, a + 1, a + count + 1)
        }
      }
    }
    const cap = this.pos.length / 3
    emit(0, h * 0.5, 0, 0, 1, 0, 0)
    emit(0, -h * 0.5, 0, 0, -1, 0, 0)
    const last = begin + (rings.length - 1) * count
    for (let i = 0; i < count - 1; i++) {
      this.indices.push(cap, last + i, last + i + 1, cap + 1, begin + i + 1, begin + i)
    }
  }
}
