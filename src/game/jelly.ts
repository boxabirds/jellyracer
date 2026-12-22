import { clamp, mix } from './math.ts'

// Displacements of a 3 by 5 spring lattice in the car's local frame.
// The fourth channel holds vertical dilation. This lets the gel escape
// sideways and upwards as the contact side is compressed.
export class Gel {
  points = new Float32Array(3 * 5 * 4)
  velocity = new Float32Array(3 * 5 * 4)
  private frame = 0
  rigid = false
  solidify() {
    this.rigid = true
    this.points.fill(0)
    this.velocity.fill(0)
    this.contacts.clear()
  }
  private contacts = new Map<object, { frame: number; frequency: number }>()
  // Same coordinates and bilinear interpolation as the shell vertex shader.
  // Wheel hubs follow horizontal motion while the tyres stay on the ground.
  at(x: number, z: number, axis: 0 | 1 | 2 | 3) {
    const u = clamp(x + 1, 0, 1.999),
      v = clamp(z * 0.887 + 2, 0, 3.999)
    const i = Math.floor(u),
      j = Math.floor(v)
    const offset = 4 * (i + 3 * j) + axis,
      points = this.points
    const front = mix(points[offset], points[offset + 4], u - i)
    const back = mix(points[offset + 12], points[offset + 16], u - i)
    return mix(front, back, v - j)
  }
  // Unilateral Kelvin–Voigt contact. Only the compressed patch supplies
  // restoring force. The two shells act in series in a car-to-car impact.
  // Impulses are expressed as a change of relative normal speed here, then
  // distributed using the effective mass at the point of contact.
  compress(other: object, depth: number, closing: number, dt: number, pair = false) {
    let contact = this.contacts.get(other)
    const start = !contact || this.frame - contact.frame > 1
    const approach = Math.max(0, closing)
    if (!contact || start) {
      const frequency = Math.min(100, pair ? 30 + 0.41 * approach : 37 + 0.89 * approach)
      contact = { frame: this.frame, frequency }
      this.contacts.set(other, contact)
    }
    contact.frame = this.frame
    // Limit preload after a recovery, or an overlap present at the grid.
    // The inner chassis also limits how far the gelatin can compress.
    const travel = Math.min(pair ? 0.88 : 0.461, start ? approach * dt : Infinity, depth)
    const rate = this.rigid ? 151 : contact.frequency,
      loss = (pair ? 0.176 : 0.223) * rate
    const dv = (dt * (rate * rate * travel + 2 * loss * closing)) / (1 + dt * loss)
    return { speed: Math.max(0, dv), push: depth - travel, impact: start ? approach : 0 }
  }
  press(x: number, z: number) {
    if (this.rigid) return
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 3; i++) {
        const dx = i - 1 - x,
          dz = (j - 2) * 1.1 - z
        const w = Math.exp(-0.452 * (dx * dx + dz * dz))
        const k = 4 * (j * 3 + i)
        this.velocity[k] += dx * w * 4.33
        this.velocity[k + 1] -= w * 0.93
        this.velocity[k + 2] += dz * w * 4.33
        this.velocity[k + 3] -= w * 8.97
      }
  }
  hit(x: number, z: number, nx: number, nz: number, closing: number) {
    if (this.rigid) return
    const energy = clamp(closing * 0.068, 0, 1.2)
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 3; i++) {
        const dx = i - 1 - x,
          dz = (j - 2) * 1.1 - z
        const f = energy * Math.exp(-0.41 * (dx * dx + dz * dz))
        const idx = 4 * (j * 3 + i)
        const spread = dx * nz - dz * nx
        this.velocity[idx] += f * (nx * 7.7 + nz * spread * 2.9)
        this.velocity[idx + 1] += f * 1.57
        this.velocity[idx + 2] += f * (nz * 7.7 - nx * spread * 2.9)
        this.velocity[idx + 3] += f * 5.95
      }
  }
  step(dt: number, ax: number, ay: number, heave: number) {
    if (this.rigid) return
    if (++this.frame % 60 === 0) {
      for (const [object, contact] of this.contacts)
        if (this.frame - contact.frame > 1) this.contacts.delete(object)
    }
    const p = this.points,
      v = this.velocity
    for (let k = 0; k < p.length; k++) {
      const i = (k >> 2) % 3,
        j = Math.floor(k / 12)
      const u = p[k]
      const left = i === 0 ? 0 : p[k - 4] - u,
        right = i === 2 ? 0 : p[k + 4] - u
      const front = j === 0 ? 0 : p[k - 12] - u,
        back = j === 4 ? 0 : p[k + 12] - u
      const feed = k % 4 === 0 ? -ay * 0.41 : k % 4 === 2 ? ax * 0.41 : k % 4 === 3 ? -heave * 3.81 : 0
      const stiffness = 145 + j * 7
      const force = feed - u * stiffness - v[k] * 6.79 + (left + right + front + back) * 72
      v[k] = clamp(v[k] + force * dt, -13, 13)
    }
    for (let k = 0; k < p.length; k++) {
      const bound = k % 4 === 3 ? 0.34 : k % 4 === 1 ? 0.123 : 0.52
      p[k] = clamp(p[k] + dt * v[k], -bound, bound)
    }
  }
}
