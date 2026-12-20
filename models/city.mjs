// The residents are poured into a common bell mould. Their ears, headgear,
// hairstyles, collars and faces are separate cast pieces. +L faces the viewer.
import { drawing, both, arc } from './kit.mjs'

function resident(look) {
  const m = drawing()
  const dot = (id, x, y, z, w, h, d, roll = 0, seg = 12) =>
    m.egg(id, [x, y, z], [w, h, d], [0, roll, 0], seg, 8)
  // Lower lip and domed cap
  m.revolve(
    'belly',
    [
      [0.035, 0.172],
      [0.353, 0.153],
      [0.544, 0.171],
      [0.611, 0.224],
      [0.651, 0.302],
      [0.662, 0.41],
      [0.643, 0.568],
      [0.62, 0.845],
      [0.571, 1.021],
      [0.475, 1.157],
      [0.354, 1.243],
      [0.21, 1.296],
      [0.045, 1.316],
    ],
    [0, 0, 0],
    24,
  )
  for (const side of both) {
    const x = side * 0.222
    dot('foot', side * 0.274, 0.15, 0.052, 0.206, 0.162, 0.252, 0, 14)
    dot('paw', side * 0.639, 0.414, 0.101, 0.151, 0.202, 0.166, side * -27)
    dot('eye', x, 0.751, 0.59, 0.106, 0.155, 0.044, side * 5)
    dot('iris', x, 0.702, 0.611, 0.072, 0.086, 0.03, 0, 10)
    dot('ink', x, 0.757, 0.634, 0.059, 0.091, 0.019, 0, 10)
    dot('white', x - 0.031, 0.829, 0.651, 0.038, 0.048, 0.012, 0, 10)
    dot('white', x + 0.026, 0.704, 0.657, 0.016, 0.019, 0.01, 0, 8)
    dot('blush', side * 0.401, 0.574, 0.514, 0.094, 0.047, 0.038, 0, 12)
    dot('ink', side * 0.302, 0.848, 0.568, 0.017, 0.059, 0.018, side * 42, 8)
  }
  if (look === 1 || look === 3) {
    dot('ink', 0, 0.601, 0.653, 0.076, 0.073, 0.019)
    dot('tongue', 0, 0.57, 0.671, 0.051, 0.031, 0.012)
  } else {
    m.line(
      'ink',
      [
        [-0.081, 0.647, 0.65],
        [-0.06, 0.611, 0.653],
        [-0.027, 0.603, 0.657],
        [0, 0.634, 0.659],
        [0.032, 0.602, 0.658],
        [0.066, 0.612, 0.653],
        [0.089, 0.642, 0.65],
      ],
      0.012,
    )
  }
  dot('shine', -0.313, 1.075, 0.443, 0.062, 0.122, 0.031, 39)
  dot('shine', -0.425, 0.982, 0.385, 0.043, 0.041, 0.034)
  if (look === 0) {
    // Nori, cat ears and a bell
    for (const s of both) {
      dot('belly', s * 0.406, 1.245, 0, 0.184, 0.316, 0.163, s * 24, 16)
      dot('blush', s * 0.437, 1.297, 0.127, 0.098, 0.183, 0.058, s * 24)
      dot('hair', s * 0.249, 1.208, 0.345, 0.09, 0.18, 0.104, -s * 51)
    }
    m.ring('band', [0, 0.349, 0], 0.654, 0.048, [0, 0, 0], 24, 6)
    dot('gold', 0, 0.333, 0.704, 0.086, 0.086, 0.077)
    dot('ink', 0, 0.304, 0.778, 0.022, 0.028, 0.01)
  } else if (look === 1) {
    // Ume, rabbit ears and a bow
    for (const s of both) {
      dot('belly', s * 0.232, 1.487, -0.046, 0.153, 0.457, 0.152, s * 12, 16)
      dot('blush', s * 0.253, 1.542, 0.075, 0.079, 0.316, 0.042, s * 12)
      dot('band', 0.352 + s * 0.129, 1.174, 0.349, 0.158, 0.121, 0.078, -s * 21)
    }
    dot('gold', 0.352, 1.177, 0.42, 0.086, 0.082, 0.062)
  } else if (look === 2) {
    // Soda, vinyl headphones and a quiff
    for (const s of both) {
      dot('ink', s * 0.595, 0.84, 0, 0.136, 0.239, 0.234)
      dot('band', s * 0.682, 0.835, 0, 0.099, 0.188, 0.187)
      dot('gold', s * 0.765, 0.828, 0, 0.031, 0.091, 0.096)
    }
    m.line(
      'ink',
      arc(12, (t) => [0.603 * Math.cos(t * Math.PI), 0.756 + 0.595 * Math.sin(t * Math.PI), -0.04]),
      0.059,
    )
    for (let j = 0; j < 3; j++) dot('hair', 0.148 * j - 0.09, 1.257, 0.245, 0.128, 0.215, 0.16, 38 + j * 7)
    m.ring('gold', [0, 0.278, 0], 0.625, 0.047, [0, 0, 0], 20, 6)
  } else if (look === 3) {
    // Mizu, twin bunches and a sailor scarf
    for (const s of both) {
      dot('hair', s * 0.558, 1.104, -0.171, 0.314, 0.339, 0.313, 0, 16)
      dot('band', s * 0.481, 1.123, 0.083, 0.126, 0.139, 0.105)
      dot('hair', s * 0.631, 0.795, -0.23, 0.154, 0.412, 0.139, s * -24)
      dot('hair', s * 0.368, 1.093, 0.369, 0.171, 0.278, 0.158, s * -41)
      dot('band', s * 0.215, 0.297, 0.597, 0.322, 0.07, 0.083, s * -16)
    }
    dot('gold', 0, 0.241, 0.701, 0.091, 0.081, 0.079)
    dot('hair', 0.025, 1.188, 0.333, 0.169, 0.248, 0.156, 51)
  } else if (look === 4) {
    // Yoru, a festival fox with painted whiskers, swept ears and twin tails.
    for (const s of both) {
      dot('gold', s * 0.419, 1.281, -0.036, 0.201, 0.368, 0.159, 32 * s)
      dot('cream', s * 0.458, 1.317, 0.087, 0.133, 0.262, 0.076, 32 * s)
      dot('band', s * 0.489, 1.363, 0.144, 0.057, 0.168, 0.046, 32 * s)
      dot('cream', s * 0.409, 0.597, 0.49, 0.147, 0.099, 0.067)
      for (let i = 0; i < 2; i++)
        dot('band', s * 0.419, 0.572 + i * 0.076, 0.549, 0.085, 0.014, 0.013, (i * 18 - 11) * s, 9)
      dot('gold', s * 0.456, 0.506, -0.544, 0.303, 0.519, 0.216, 47 * s)
      dot('cream', s * 0.774, 0.79, -0.535, 0.155, 0.244, 0.144, 39 * s)
      dot('band', s * 0.169, 1.013, 0.558, 0.072, 0.028, 0.022, 28 * s)
    }
    m.ring('band', [0, 0.317, 0], 0.657, 0.051, [0, 0, 0], 24, 6)
    dot('gold', 0, 0.273, 0.704, 0.115, 0.113, 0.08)
    dot('band', 0, 1.102, 0.513, 0.062, 0.083, 0.036)
  } else {
    // Momo, cherry twins and a scalloped apron.
    for (const s of both) {
      m.line(
        'leaf',
        [
          [s * 0.181, 1.399, 0.04],
          [s * 0.111, 1.566, 0.043],
          [0, 1.697, 0.046],
        ],
        0.022,
      )
      dot('band', s * 0.189, 1.397, 0.04, 0.195, 0.187, 0.188)
      dot('shine', s * 0.18 - 0.06, 1.489, 0.181, 0.036, 0.029, 0.022)
      dot('leaf', s * 0.29, 1.631, 0.013, 0.099, 0.226, 0.073, s * 67)
      dot('leaf', s * 0.474, 1.114, -0.035, 0.16, 0.35, 0.259, s * 44)
      dot('cream', s * 0.215, 0.459, 0.615, 0.247, 0.109, 0.086, s * -18)
    }
    dot('hair', 0, 0.349, 0.653, 0.121, 0.112, 0.07)
    dot('gold', 0, 0.349, 0.712, 0.058, 0.05, 0.031)
  }
  return m.code()
}
function candyTree(pear = false) {
  const m = drawing()
  m.add('trunk', 'cone(.212,.115,3.73,segs=12) | move(0,0,1.865)')
  for (const s of both)
    m.line(
      'trunk',
      [
        [0, 1.46, 0],
        [s * 0.315, 2.171, 0.07],
        [s * 0.942, 2.734, -s * 0.323],
      ],
      0.09,
    )
  m.ring('peach', [0, 0.917, 0], 0.196, 0.036, [0, 0, 0], 12, 5)
  const pieces = pear
    ? [
        [0, 3.48, 0, 1.39],
        [-0.85, 2.948, -0.23, 0.789],
        [0.791, 2.943, 0.135, 0.879],
        [-0.241, 4.58, 0.046, 1.172],
        [0.204, 5.0, 0.161, 0.907],
      ]
    : [
        [0, 3.728, 0, 1.382],
        [-0.981, 3.194, -0.157, 1.112],
        [1.016, 3.08, 0.125, 1.109],
        [-0.516, 3.104, 0.849, 0.996],
        [0.483, 3.394, -0.879, 1.105],
        [0.617, 4.43, 0.353, 0.913],
        [-0.847, 4.074, -0.462, 0.917],
      ]
  for (let i = 0; i < pieces.length; i++) {
    const [x, y, z, r] = pieces[i]
    m.egg(i % 3 === 1 ? 'pale' : 'candy', [x, y, z], [r, r * (pear ? 1.014 : 0.948), r], undefined, 16, 10)
  }
  // Pendants at the tips of the clusters catch the shop lights.
  for (const s of both) {
    m.egg('peach', [s * 0.937, 2.16, s * 0.53], [0.172, 0.231, 0.186], undefined, 10, 6)
    m.egg('peach', [s * 1.205, 2.339, s * 0.594], [0.126, 0.168, 0.126], undefined, 10, 6)
    m.egg('pearl', [s * 1.452, 2.721, s * 0.53], [0.118, 0.134, 0.115], undefined, 8, 5)
  }
  return m.code()
}
function vending() {
  const m = drawing()
  m.block('shell', [0, 1.007, 0], [1.16, 1.993, 0.71], 0.103, undefined, 2)
  m.block('ink', [0, 1.39, 0.33], [1.056, 1.014, 0.131], 0.055, undefined, 2)
  m.block('lamp', [0, 1.41, 0.397], [0.98, 0.909, 0.019], 0.008)
  m.block('ink', [0, 0.276, 0.366], [0.813, 0.231, 0.067], 0.033)
  m.block('trim', [0.322, 0.705, 0.369], [0.299, 0.248, 0.065], 0.028)
  m.block('lamp', [0.296, 0.751, 0.403], [0.198, 0.046, 0.026], 0.01)
  for (let i = 0; i < 3; i++) {
    m.block('ink', [0, 0.994 + i * 0.29, 0.409], [0.994, 0.045, 0.045], 0.02)
    for (let j = 0; j < 6; j++) {
      const x = (j - 2.5) * 0.153
      m.roll(
        ['shell', 'trim', 'fruit', 'soda'][(i * 7 + j) % 4],
        [x, 1.124 + i * 0.29, 0.421],
        0.054,
        0.161,
        'z',
        8,
      )
    }
  }
  return m.code()
}
function streetlight() {
  const m = drawing()
  m.roll('ink', [0, 0.324, 0], 0.175, 0.612, 'z', 10)
  m.roll('pole', [0, 3.603, 0], 0.073, 6.851, 'z', 10)
  m.roll('glow', [0, 0.652, 0], 0.078, 0.22, 'z', 10)
  m.line(
    'pole',
    [
      [0, 6.823, 0],
      [0, 7.024, 0.19],
      [0, 7.232, 0.54],
      [0, 7.28, 0.828],
      [0, 7.28, 1.934],
    ],
    0.073,
  )
  m.block('ink', [0, 7.31, 1.904], [0.48, 0.203, 1.75], 0.088, undefined, 2)
  m.block('lamp', [0, 7.201, 1.934], [0.371, 0.12, 1.59], 0.054, undefined, 2)
  m.egg('glow', [0, 7.296, 2.636], [0.211, 0.147, 0.245], undefined, 10, 6)
  return m.code()
}
export const cityModels = {
  nori: () => resident(0),
  ume: () => resident(1),
  soda: () => resident(2),
  mizu: () => resident(3),
  yoru: () => resident(4),
  momo: () => resident(5),
  candyTree,
  pearTree: () => candyTree(true),
  vending,
  streetlight,
}
