export const TAU = Math.PI * 2
export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const damp = (a: number, b: number, rate: number, dt: number) => mix(a, b, 1 - Math.exp(-rate * dt))
export const angle = (v: number) => Math.atan2(Math.sin(v), Math.cos(v))
export const mod = (x: number, n: number) => x - n * Math.floor(x / n)
export const smooth = (v: number) => {
  const a = clamp(v)
  return a * a * (3 - 2 * a)
}
export function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
export type XZ = { x: number; z: number }
export const distance = (a: XZ, b: XZ) => Math.hypot(a.x - b.x, a.z - b.z)
