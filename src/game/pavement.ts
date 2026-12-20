import { random, mix, smooth } from './math.ts'

// Periodic value noise for both the sky volume and the pavement height field.
export function lattice(width: number, seed: number, depth = false) {
  const rnd = random(seed),
    n = width * width * (depth ? width : 1)
  const data = Float32Array.from({ length: n }, rnd),
    mask = width - 1
  return (x: number, y: number, z = 0) => {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      iz = Math.floor(z)
    const a = smooth(x - ix),
      b = smooth(y - iy),
      c = smooth(z - iz)
    const x0 = ix & mask,
      x1 = (ix + 1) & mask,
      y0 = (iy & mask) * width,
      y1 = ((iy + 1) & mask) * width
    function slice(p: number) {
      const k = (p & mask) * width * width
      return mix(
        mix(data[k + y0 + x0], data[k + y0 + x1], a),
        mix(data[k + y1 + x0], data[k + y1 + x1], a),
        b,
      )
    }
    return depth ? mix(slice(iz), slice(iz + 1), c) : slice(0)
  }
}

export const grainSize = 512
function generate() {
  const size = grainSize,
    data = new Uint8Array(size * size * 4),
    rnd = random(1381)
  const n = lattice(8, 5623),
    height = new Float32Array(size * size)
  for (let y = 0, i = 0; y < size; y++)
    for (let x = 0; x < size; x++, i++) {
      const u = x / 64,
        v = y / 64
      height[i] =
        n(u * 8, v * 8) * 0.4 + n(u * 16, v * 16) * 0.34 + n(u * 32, v * 32) * 0.24 + rnd() ** 2 * 0.45
      data[4 * i + 2] =
        (n(u, v) * 0.45 +
          n(u * 2, v * 2) * 0.27 +
          n(u * 4, v * 4) * 0.14 +
          n(u * 8, v * 8) * 0.08 +
          n(u * 16, v * 16) * 0.06) *
        255
      data[4 * i + 3] = rnd() * 255
    }
  for (let y = 0, i = 0; y < size; y++)
    for (let x = 0; x < size; x++, i++) {
      const nextX = y * size + ((x + 1) % size),
        nextY = ((y + 1) % size) * size + x
      data[4 * i] = 128 + Math.min(126, Math.max(-126, (height[nextX] - height[i]) * 142))
      data[4 * i + 1] = 128 + Math.min(126, Math.max(-126, (height[nextY] - height[i]) * 142))
    }
  return data
}

// The GPU and all four contact patches sample this exact same atlas. RG
// carry the aggregate normal, B the depressions that hold water, A speckle.
export const bitumen = generate()

function sample(x: number, z: number, scale: number) {
  const u = x * scale * grainSize - 0.5,
    v = z * scale * grainSize - 0.5
  const i = Math.floor(u),
    j = Math.floor(v),
    mask = grainSize - 1
  const left = 4 * (i & mask) + 2,
    right = 4 * ((i + 1) & mask) + 2
  const row = 4 * grainSize * (j & mask),
    next = 4 * grainSize * ((j + 1) & mask)
  const a = mix(bitumen[row + left], bitumen[row + right], u - i)
  const b = mix(bitumen[next + left], bitumen[next + right], u - i)
  return mix(a, b, v - j) / 255
}

export function basin(x: number, z: number) {
  return sample(x, z, 0.0395) * 0.74 + sample(x, z, 0.17) * 0.26
}
