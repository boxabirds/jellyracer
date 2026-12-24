import { arc, both, drawing } from './kit.mjs'

// Each sealed end of the wrapper is a pleated foil loft. Twist the
// profile as it narrows, then open the pleats into a star at the crimp.
function bonbon() {
  const m = drawing()
  m.egg('candy', [0, 0, 0], [1.23, 0.974, 0.974], undefined, 32, 20)
  for (const sign of both) {
    const foil = (x, r, twist) => [
      x * sign,
      Array.from({ length: 20 }, (_, i) => {
        const a = (i * Math.PI) / 10 + twist * sign,
          rad = r * (i % 2 ? 0.73 : 1)
        return [rad * Math.cos(a), rad * Math.sin(a)]
      }),
    ]
    const stations = [
      foil(0.87, 0.78, 0),
      foil(1.13, 0.42, 0.32),
      foil(1.28, 0.27, 0.59),
      foil(1.47, 0.34, 0.96),
      foil(1.94, 0.95, 1.26),
      foil(2.03, 0.99, 1.28),
    ]
    m.loft('foil', sign < 0 ? stations.reverse() : stations, ' | rot(0,0,90)')
    m.ring('tie', [1.31 * sign, 0, 0], 0.271, 0.094, [0, 90, 0], 20, 6)
  }
  for (let k = -2; k <= 2; k++) {
    // Candy stripes follow tilted sections through the ellipsoid.
    const x = k * 0.342
    const t = Math.sqrt(1 - (x / 1.23) ** 2)
    const a = 0.38
    m.line(
      'cream',
      arc(28, (u) => {
        const y = 0.974 * t * Math.sin(2 * Math.PI * u),
          z = 0.974 * t * Math.cos(2 * Math.PI * u)
        return [x * Math.cos(a) - y * 1.263 * Math.sin(a), (x / 1.263) * Math.sin(a) + y * Math.cos(a), z]
      }),
      0.081,
    )
  }
  return m.code()
}

// The confectioner on the factory sign. The face and toque sit on a
// single wobbling gel body, feet tangent to the roof at height zero.
function confectioner() {
  const m = drawing()
  m.egg('jelly', [0, 1, 0], [1.38, 1.09, 1.02], undefined, 36, 24)
  m.egg('icing', [0, 1.994, -0.104], [0.826, 0.257, 0.782])
  m.ring('band', [0, 2.093, -0.104], 0.732, 0.084, [0, 0, 0])
  for (let i = 0; i < 7; i++) {
    const a = (i * 2 * Math.PI) / 7
    m.egg(
      'icing',
      [0.603 * Math.cos(a), 2.39, 0.571 * Math.sin(a) - 0.104],
      [0.478, 0.472, 0.463],
      undefined,
      14,
      10,
    )
  }
  m.egg('icing', [0, 2.657, -0.104], [0.752, 0.541, 0.681])
  for (const s of both) {
    const eye = 0.494 * s
    m.egg('ink', [eye, 1.148, 0.949], [0.149, 0.216, 0.081], [0, 0, s * 22])
    m.egg('icing', [eye - 0.034, 1.234, 1.017], [0.051, 0.062, 0.032], undefined, 12, 8)
    m.egg('glint', [eye + 0.036, 1.043, 1.012], [0.031, 0.024, 0.027], undefined, 10, 7)
    m.egg('blush', [0.783 * s, 0.87, 0.827], [0.196, 0.089, 0.043], [0, 0, s * 27])
    m.egg('jelly', [s * 0.654, 0.233, 0.45], [0.389, 0.25, 0.463])
    m.egg('jelly', [s * 1.273, 0.708, 0.384], [0.291, 0.337, 0.32])
    m.egg('band', [s * 0.181, 0.49, 0.886], [0.21, 0.126, 0.084], [0, s * 23, 0])
    m.line(
      'ink',
      arc(8, (t) => [s * 0.218 * t, 0.945 - 0.091 * Math.sin(t * Math.PI), 1.022 - 0.012 * t]),
      0.028,
    )
  }
  m.egg('gold', [0, 0.496, 0.987], [0.108, 0.108, 0.068])
  m.egg('glint', [-0.826, 1.584, 0.574], [0.218, 0.083, 0.065], [0, -31, -15])
  m.egg('glint', [-1.034, 1.381, 0.516], [0.076, 0.077, 0.064])
  return m.code()
}

// A single mould for the two production lines. Keep the soles on the
// tray at height zero while the warm candy wobbles out of the press.
function gummy() {
  const m = drawing()
  const drop = (id, p, size, n = 10, rot) => m.egg(id, p, size, rot, n, Math.ceil(n * 0.68))
  drop('gel', [0, 0.917, 0], [0.834, 0.898, 0.653], 16)
  drop('gel', [0, 1.944, 0], [1.078, 0.976, 0.825], 20)
  drop('fruit', [0, 1.653, 0.705], [0.506, 0.342, 0.162], 14)
  drop('nose', [0, 1.751, 0.876], [0.154, 0.102, 0.057])
  for (const s of both) {
    drop('gel', [0.756 * s, 2.659, -0.077], [0.429, 0.409, 0.358], 14)
    drop('fruit', [0.756 * s, 2.679, 0.173], [0.269, 0.25, 0.131])
    drop('gel', [0.813 * s, 1.001, 0.291], [0.314, 0.496, 0.37], 12, [0, 29 * s, 0])
    drop('gel', [0.478 * s, 0.358, 0.288], [0.475, 0.359, 0.565], 14)
    drop('nose', [s * 0.438, 2.074, 0.742], [0.105, 0.157, 0.081])
    drop('shine', [s * 0.438 - 0.019, 2.122, 0.814], [0.042, 0.053, 0.032], 7)
    drop('blush', [s * 0.671, 1.868, 0.647], [0.167, 0.076, 0.034], 10, [0, 0, s * 26])
    m.line(
      'nose',
      arc(4, (t) => [s * 0.217 * t, 1.666 - 0.082 * Math.sin(t * Math.PI), 0.87 - t * t * 0.024]),
      0.022,
    )
  }
  drop('shine', [-0.409, 2.547, 0.58], [0.19, 0.065, 0.035], 9, [-18, -18, -15])
  return m.code()
}

// Compact gumdrop counterbalance truck. Drive faces +Z. The forks and
// carriage are a separate assembly, raised by the dock cycle at runtime.
function forklift() {
  const m = drawing()
  m.block('bumper', [0, 0.5, 0], [2.23, 0.68, 3.26], 0.21)
  m.block('lemon', [0, 0.95, -0.36], [2.17, 0.88, 2.73], 0.26)
  m.block('bumper', [0, 1.4, -0.28], [2.2, 0.18, 2.63], 0.06)
  m.block('lemon', [0, 1.53, -1.19], [2.1, 0.72, 0.87], 0.21)
  m.block('plum', [0, 1.48, -0.24], [1.3, 0.16, 1.07], 0.07)
  m.block('plum', [0, 1.83, -0.86], [1.54, 0.98, 0.19], 0.09)
  m.block('lemon', [0, 3.57, -0.11], [2.34, 0.22, 2.5], 0.1)
  m.block('dark', [0, 3.7, -0.11], [1.77, 0.06, 1.91], 0.025)
  m.roll('dark', [0, 3.79, -0.83], 0.19, 0.13, 'z', 14)
  m.egg('amber', [0, 3.94, -0.83], [0.164, 0.219, 0.164], undefined, 10, 8)
  m.ring('dark', [0, 2, 0.84], 0.36, 0.05, [33, 0, 0], 16, 6)
  m.line(
    'dark',
    [
      [0, 1.34, 0.98],
      [0, 2, 0.84],
    ],
    0.056,
  )
  for (const s of both) {
    for (const t of both) {
      m.roll('tire', [s * 1.01, 0.49, t * 1.1], 0.495, 0.4, 'x', 20)
      m.roll('rim', [s * 1.223, 0.49, t * 1.1], 0.309, 0.047, 'x', 16)
      m.roll('plum', [s * 1.255, 0.49, t * 1.1], 0.168, 0.046, 'x', 12)
      m.line(
        'dark',
        [
          [s * 0.99, 1.31, t * 1.02 - 0.1],
          [s * 0.98, 3.56, t * 0.99 - 0.1],
        ],
        0.077,
      )
      m.block(t > 0 ? 'white' : 'tail', [s * 0.83, 1.19, t * 1.61], [0.29, 0.16, 0.2], 0.06)
    }
    m.block('tail', [s * 0.78, 1.44, -1.643], [0.29, 0.16, 0.12], 0.05)
    m.block('dark', [s * 0.81, 1.91, 1.53], [0.21, 3.6, 0.29], 0.05)
    m.block('rim', [s * 0.64, 1.89, 1.62], [0.093, 3.49, 0.123], 0.04)
    m.block('white', [s * 0.73, 3.4, 1.115], [0.34, 0.16, 0.21], 0.05)
    for (let j = -2; j <= 2; j++)
      m.block('cream', [s * 1.089, 0.975, j * 0.21], [0.018, 0.27, 0.094], 0, [24, 0, 0])
  }
  m.block('dark', [0, 3.54, 1.55], [1.81, 0.24, 0.28], 0.05)
  m.block('dark', [0, 1.41, -1.66], [1, 0.36, 0.066], 0.03)
  for (let i = -3; i <= 3; i++) m.block('rim', [i * 0.12, 1.41, -1.699], [0.041, 0.276, 0.021])
  return m.code()
}

export const candyworks = { bonbon, confectioner, gummy, forklift }
