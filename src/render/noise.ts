import * as T from 'three/webgpu'
import { lattice, bitumen, grainSize } from '../game/pavement.ts'

export function cloudNoise() {
  const size = 64,
    values = new Uint8Array(size ** 3)
  const noise = lattice(32, 949, true)
  for (let z = 0, i = 0; z < size; z++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++, i++)
        values[i] = Math.floor(255 * (0.65 * noise(x * 0.5, y * 0.5, z * 0.5) + 0.35 * noise(x, y, z)))
  const vol = new T.Data3DTexture(values, size, size, size)
  vol.format = T.RedFormat
  vol.wrapS = vol.wrapT = vol.wrapR = T.RepeatWrapping
  vol.magFilter = vol.minFilter = T.LinearFilter
  vol.needsUpdate = true
  return vol
}
export function pavement() {
  const t = new T.DataTexture(bitumen, grainSize, grainSize)
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.needsUpdate = true
  return t
}
