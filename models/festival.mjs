import { drawing, both, arc } from './kit.mjs'
const tau = 2 * Math.PI

// Repeated paper lantern with a soft candy membrane, ridges, and tassel.
function lantern() {
  const m = drawing()
  m.egg('coral', [0, 0, 0], [0.381, 0.495, 0.381], undefined, 14, 11)
  for (let i = -2; i <= 2; i++) {
    const y = i * 0.146
    m.ring('gold', [0, y, 0], 0.38 * Math.sqrt(1 - (y * y) / 0.251), 0.012, [0, 0, 0], 12, 4)
  }
  for (const side of both) m.roll('ink', [0, side * 0.447, 0], 0.229, 0.107, 'z', 12)
  m.roll('gold', [0, -0.598, 0], 0.039, 0.205, 'z', 6)
  m.egg('coral', [0, -0.756, 0], [0.068, 0.147, 0.068], undefined, 8, 5)
  return m.code()
}

// A peach-shaped balloon for the stadium and a floating archway.
function peach() {
  const m = drawing()
  for (const side of both) {
    m.egg('fruit', [side * 0.239, 0, 0], [0.786, 0.977, 0.917], [0, side * 14, 0], 32, 22)
    m.egg('leaf', [side * 0.393, 0.998, 0.051], [0.496, 0.152, 0.248], [0, -side * 25, 0], 22, 14)
    m.egg('ink', [side * 0.387, 0, 0.914], [0.094, 0.154, 0.052], undefined, 16, 10)
    m.egg('sugar', [side * 0.387 - 0.024, 0.057, 0.963], [0.034, 0.047, 0.009], undefined, 12, 8)
    m.egg('coral', [side * 0.574, -0.159, 0.842], [0.115, 0.051, 0.037], undefined, 14, 10)
    m.egg('sugar', [side * 0.426, 0.569, 0.69], [0.051, 0.143, 0.042], [0, side * 34, 0])
  }
  m.line(
    'ink',
    arc(10, (t) => [0.136 * (2 * t - 1), -0.101 - 0.104 * Math.sin(Math.PI * t), 0.9]),
    0.026,
  )
  m.egg('ink', [0, 0.914, 0], [0.051, 0.226, 0.054], [0, 17, 0])
  return m.code()
}

function sundae() {
  const m = drawing()
  // Fluted cone with diagonal waffle lattice and a spiral of syrup.
  m.add('wafer', 'cone(.181,1.484,3.83,segs=30) | move(0,0,1.915)')
  for (const sign of both)
    for (let i = 0; i < 13; i++) {
      m.line(
        'gold',
        arc(18, (t) => {
          const a = t * 2.94 * sign + (tau * i) / 13,
            r = 0.18 + t * 1.303
          return [Math.sin(a) * r, t * 3.83, Math.cos(a) * r]
        }),
        0.027,
      )
    }
  m.ring('gold', [0, 3.71, 0], 1.454, 0.136, [0, 0, 0])
  m.egg('milk', [0, 4.111, 0], [1.683, 0.849, 1.683], undefined, 32, 16)
  for (let i = 0; i < 4; i++) {
    const r = 1.266 - i * 0.196
    m.line(
      i % 2 ? 'milk' : 'coral',
      arc(23, (t) => {
        const a = t * tau
        return [Math.cos(a) * (r - 0.196 * t), 4.383 + (i + t) * 0.728, Math.sin(a) * (r - 0.196 * t)]
      }),
      0.363,
    )
  }
  m.egg('milk', [0, 6.786, 0], [0.87, 0.847, 0.876])
  m.egg('fruit', [0, 7.75, 0], [0.634, 0.612, 0.634], undefined, 24, 16)
  m.line(
    'leaf',
    [
      [0, 8.119, 0],
      [0.091, 8.63, 0],
      [0.267, 8.884, 0],
    ],
    0.052,
  )
  m.egg('leaf', [0.51, 8.69, 0], [0.445, 0.139, 0.256], [0, -18, 0])
  return m.code()
}

function star() {
  const m = drawing()
  // Five droplets touching at a central pool produce a rounded star silhouette.
  m.egg('gold', [0, 0, 0], [0.614, 0.614, 0.284])
  for (let i = 0; i < 5; i++) {
    const a = (i * tau) / 5
    m.egg(
      'gold',
      [0.456 * Math.sin(a), 0.456 * Math.cos(a), 0],
      [0.285, 0.542, 0.218],
      [0, 72 * i, 0],
      18,
      12,
    )
  }
  for (const s of both) {
    m.egg('ink', [s * 0.201, 0.023, 0.271], [0.046, 0.096, 0.037], undefined, 12, 8)
    m.egg('coral', [s * 0.306, -0.092, 0.243], [0.081, 0.039, 0.035], undefined, 10, 6)
  }
  m.line(
    'ink',
    arc(10, (t) => [(2 * t - 1) * 0.071, -0.053 - 0.05 * Math.sin(Math.PI * t), 0.29]),
    0.014,
  )
  return m.code()
}

export const festival = { peach, lantern, sundae, star }
