// Miniature transport for the elevated Mint line and Jelly Bay. The rail car
// centre is the centre of the wheelbase. X is along the viaduct.
import { drawing, both, curve, mirror } from './kit.mjs'

function railcar() {
  const m = drawing()
  m.block('pearl', [0, 1.605, 0], [11.53, 2.864, 2.77], 0.81, undefined, 5)
  m.block('berry', [0, 0.514, 0], [11.33, 0.782, 2.751], 0.355)
  m.block('grape', [0, 1.827, 0], [11.689, 1.282, 2.84], 0.56, undefined, 5)
  m.block('grape', [0, 0.21, 0], [9.2, 0.41, 1.437], 0.183)
  m.block('vent', [0, 3.113, 0], [4.45, 0.295, 1.503], 0.139)
  for (const s of both) {
    m.block('grape', [s * 5.86, 0.528, 0], [0.86, 0.416, 0.864], 0.188)
    m.block('light', [s * 5.716, 0.984, 0], [0.167, 0.187, 1.675], 0.072)
    m.block('neon', [0, 0.724, 1.415 * s], [10.529, 0.109, 0.102], 0.048)
    for (const end of both) {
      m.block('grape', [s * 3.749, 0.142, end * 0.426], [1.93, 0.658, 0.413], 0.184)
      m.egg('light', [s * 5.653, 0.876, 0.816 * end], [0.108, 0.143, 0.173], undefined, 10, 7)
    }
    for (let k = -4; k < 5; k++) {
      const x = k * 1.137
      if (Math.abs(k) === 3) {
        m.block('grape', [x, 1.564, 1.411 * s], [1.088, 2.382, 0.083], 0.039)
        for (const edge of both) {
          m.block('berry', [x + 0.264 * edge, 1.56, 1.452 * s], [0.483, 2.249, 0.091], 0.041)
          m.block('glass', [x + 0.264 * edge, 1.837, 1.487 * s], [0.37, 1.034, 0.122], 0.058)
        }
      } else {
        m.block((k + 4) % 3 ? 'glass' : 'warm', [x, 1.826, 1.408 * s], [0.975, 0.917, 0.192], 0.092)
        m.block('light', [x, 2.224, 1.509 * s], [0.786, 0.032, 0.022], 0.01)
        m.block('vent', [x, 1.423, 1.508 * s], [0.894, 0.057, 0.034], 0.016)
        if (k % 2 === 0) {
          m.egg('grape', [x - 0.124, 1.549, s * 1.509], [0.212, 0.236, 0.044], undefined, 9, 6)
          for (const ear of both)
            m.egg('grape', [x - 0.124 + ear * 0.129, 1.742, s * 1.51], [0.065, 0.109, 0.031], undefined, 8, 6)
        }
      }
    }
  }
  return m.code()
}
function ferry() {
  const m = drawing()
  const sections = curve(
    [
      [-8.4, 0.084, 1.83],
      [-7.9, 0.982, 1.57],
      [-6.03, 2.114, 1.48],
      [-2.4, 2.57, 1.345],
      [4.72, 2.52, 1.37],
      [7, 2.25, 1.374],
      [7.3, 1.923, 1.42],
    ],
    2,
  )
  m.loft(
    'berry',
    sections.map(([z, w, h]) => [
      z,
      mirror([
        [0, -0.7],
        [w * 0.57, -0.57],
        [w * 0.95, 0.196],
        [w, h * 0.86],
        [w * 0.965, h],
        [0, h],
      ]),
    ]),
  )
  for (const s of both) {
    m.line(
      'light',
      sections.map(([z, w, h]) => [s * w, 0.81 * h, z]),
      0.071,
    )
    m.line(
      'pearl',
      sections.map(([z, w, h]) => [s * w, h, z]),
      0.106,
    )
    for (let k = -2; k <= 2; k++) {
      m.block('glass', [s * 2.064, 2.598, k * 1.754], [0.172, 1.007, 1.551], 0.08)
      m.ring('grape', [s * 2.592, 0.677, k * 1.713], 0.348, 0.117, [0, 90, 0], 12, 5)
    }
    m.block('warm', [s * 0.881, 2.579, -5.019], [1.456, 1.005, 0.182], 0.087)
    m.roll('yellow', [s * 1.35, 4.418, 3.11], 0.483, 1.943, 'z', 10)
    m.roll('grape', [s * 1.35, 5.364, 3.11], 0.51, 0.299, 'z', 10)
  }
  m.block('pearl', [0, 2.385, 0], [4.137, 2.143, 10.061], 0.488)
  m.block('neon', [0, 3.373, 0], [4.841, 0.337, 10.359], 0.161)
  m.block('pearl', [0, 4.124, -2.266], [3.715, 1.344, 3.011], 0.312)
  m.block('grape', [0, 4.371, -2.266], [3.786, 0.686, 3.102], 0.301)
  m.roll('vent', [0, 5.873, -1.681], 0.086, 3.32, 'z', 8)
  m.egg('light', [0, 7.586, -1.681], [0.207, 0.244, 0.207], undefined, 8, 6)
  return m.code()
}
function cabin() {
  const m = drawing()
  m.egg('berry', [0, -2.774, 0], [1.887, 1.107, 1.608])
  m.egg('grape', [0, -1.979, 0], [1.867, 1.54, 1.595])
  m.egg('berry', [0, -1.041, 0], [1.779, 0.732, 1.491])
  m.ring('light', [0, -1.328, 0], 1.679, 0.076, [0, 0, 0], 20, 6)
  for (const s of both) {
    m.roll('vent', [0, -0.393, s * 1.113], 0.117, 1.028, 'z', 8)
    for (let k = -1; k < 2; k++)
      m.egg(
        'warm',
        [k * 0.904, -1.919, s * (1.57 - Math.abs(k) * 0.194)],
        [0.446, 0.563, 0.14],
        undefined,
        9,
        6,
      )
  }
  return m.code()
}
// A small two-door lemon cab seen from the elevated streets and roofs.
// Its nose is +X and the bottoms of the tyres sit on the road plane.
function citrus() {
  const m = drawing()
  m.block('body', [0, 0.77, 0], [4.42, 1.04, 2.09], 0.47, undefined, 2)
  m.block('glass', [-0.19, 1.29, 0], [2.89, 1.17, 1.94], 0.57, undefined, 2)
  m.block('body', [-0.21, 1.805, 0], [2.03, 0.24, 1.45], 0.114, undefined, 2)
  m.block('sign', [-0.05, 2.06, 0], [0.39, 0.32, 0.83], 0.135, undefined, 2)
  for (const side of both) {
    m.block('head', [2.126, 0.886, side * 0.59], [0.236, 0.23, 0.54], 0.094, undefined, 1)
    m.block('brake', [-2.136, 0.89, side * 0.62], [0.207, 0.24, 0.48], 0.09, undefined, 1)
    m.block('trim', [0, 0.78, 1.045 * side], [2.02, 0.193, 0.049])
    m.block('trim', [-0.26, 1.45, 0.963 * side], [0.119, 0.63, 0.056])
    for (const end of both) m.roll('tyre', [end * 1.36, 0.381, side * 0.938], 0.38, 0.261, 'y', 10)
  }
  return m.code()
}
export const transit = { railcar, ferry, cabin, citrus }
