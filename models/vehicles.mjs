// Longitudinal drawings for Jelly Motors' chassis. Beltline stations
// describe [length, half beam, bonnet/deck height, shoulder height, sill].
// Greenhouse sections are [length, half beam, base, roof, roof half beam].
import { drawing, both, curve, mirror, arc } from './kit.mjs'
import { cars } from '../src/game/cars.ts'

const sakura = {
  name: 'sakura',
  body: [
    [-2.31, 0.7, 0.49, 0.45, 0.22],
    [-2.275, 0.88, 0.57, 0.51, 0.18],
    [-2.14, 0.996, 0.647, 0.62, 0.165],
    [-1.9, 1.042, 0.71, 0.73, 0.16],
    [-1.55, 1.068, 0.802, 0.868, 0.15],
    [-1.28, 1.066, 0.812, 0.882, 0.15],
    [-0.94, 1.002, 0.82, 0.813, 0.15],
    [-0.6, 0.978, 0.84, 0.814, 0.15],
    [0.2, 0.978, 0.856, 0.835, 0.15],
    [0.68, 1.02, 0.88, 0.88, 0.15],
    [1.1, 1.086, 0.915, 0.958, 0.15],
    [1.43, 1.107, 0.927, 0.981, 0.15],
    [1.85, 1.078, 0.973, 0.967, 0.16],
    [2.14, 1.035, 0.984, 0.943, 0.17],
    [2.275, 0.95, 0.939, 0.902, 0.195],
    [2.31, 0.79, 0.86, 0.826, 0.265],
  ],
  canopy: [
    [-1.02, 0.858, 0.76, 0.824, 0.62],
    [-0.9, 0.865, 0.769, 0.895, 0.65],
    [-0.46, 0.86, 0.78, 1.2, 0.66],
    [-0.23, 0.87, 0.784, 1.326, 0.645],
    [0.08, 0.876, 0.796, 1.382, 0.64],
    [0.56, 0.88, 0.812, 1.374, 0.64],
    [0.79, 0.89, 0.827, 1.322, 0.63],
    [1.19, 0.891, 0.85, 1.144, 0.65],
    [1.64, 0.852, 0.89, 0.984, 0.689],
    [1.78, 0.803, 0.914, 0.962, 0.68],
  ],
  roof: [-0.28, 0.79],
  mirrors: -0.63,
  wing: [2.01, 1.27, 2.23, 0.28],
}
const ramune = {
  name: 'ramune',
  body: [
    [-2.02, 0.697, 0.628, 0.56, 0.208],
    [-1.98, 0.856, 0.7, 0.66, 0.168],
    [-1.87, 0.965, 0.761, 0.749, 0.162],
    [-1.52, 1.015, 0.815, 0.874, 0.155],
    [-1.19, 1.022, 0.86, 0.913, 0.15],
    [-0.82, 0.966, 0.916, 0.893, 0.15],
    [-0.45, 0.946, 0.944, 0.917, 0.15],
    [0.51, 0.975, 0.965, 0.934, 0.15],
    [1.13, 1.048, 0.992, 0.977, 0.15],
    [1.5, 1.041, 1.01, 0.991, 0.15],
    [1.84, 0.988, 1.015, 0.973, 0.172],
    [1.98, 0.875, 0.975, 0.927, 0.21],
    [2.02, 0.71, 0.892, 0.889, 0.29],
  ],
  canopy: [
    [-0.962, 0.87, 0.8, 0.894, 0.7],
    [-0.79, 0.892, 0.825, 1.044, 0.695],
    [-0.3, 0.891, 0.86, 1.484, 0.677],
    [-0.09, 0.893, 0.878, 1.561, 0.67],
    [0.24, 0.903, 0.888, 1.604, 0.694],
    [1.04, 0.914, 0.889, 1.59, 0.683],
    [1.49, 0.906, 0.875, 1.52, 0.67],
    [1.68, 0.9, 0.867, 1.418, 0.65],
    [1.87, 0.84, 0.855, 1.08, 0.681],
    [1.93, 0.795, 0.841, 0.95, 0.63],
  ],
  roof: [-0.3, 1.6],
  mirrors: -0.57,
  wing: [1.769, 1.634, 1.846, 0.44],
}
const yuzu = {
  name: 'yuzu',
  body: [
    [-2.4, 0.48, 0.403, 0.316, 0.15],
    [-2.344, 0.874, 0.446, 0.421, 0.122],
    [-2.13, 1.017, 0.531, 0.559, 0.115],
    [-1.82, 1.04, 0.623, 0.72, 0.118],
    [-1.496, 1.069, 0.787, 0.887, 0.119],
    [-1.21, 1.047, 0.779, 0.878, 0.12],
    [-0.97, 1.01, 0.724, 0.771, 0.12],
    [-0.46, 0.98, 0.744, 0.73, 0.12],
    [0.19, 0.99, 0.77, 0.77, 0.12],
    [0.7, 1.047, 0.84, 0.878, 0.126],
    [1.17, 1.123, 0.877, 0.964, 0.131],
    [1.45, 1.14, 0.903, 0.997, 0.14],
    [1.86, 1.11, 0.902, 1.001, 0.176],
    [2.22, 1.079, 0.911, 0.957, 0.223],
    [2.36, 0.98, 0.921, 0.9, 0.275],
    [2.4, 0.764, 0.826, 0.78, 0.314],
  ],
  canopy: [
    [-1.42, 0.764, 0.57, 0.662, 0.591],
    [-1.27, 0.809, 0.6, 0.726, 0.612],
    [-0.8, 0.838, 0.644, 0.96, 0.604],
    [-0.29, 0.843, 0.664, 1.174, 0.61],
    [0.07, 0.843, 0.68, 1.231, 0.58],
    [0.433, 0.85, 0.69, 1.226, 0.561],
    [0.76, 0.856, 0.705, 1.151, 0.57],
    [1.1, 0.856, 0.736, 1.031, 0.587],
    [1.82, 0.856, 0.764, 0.927, 0.637],
  ],
  roof: [-0.21, 0.646],
  mirrors: -0.692,
  wing: [2.229, 1.04, 2.217, 0.21],
}

// Short wheelbase, tall bubble canopy and broad, rounded rear haunches.
const boba = {
  name: 'boba',
  body: [
    [-1.97, 0.588, 0.605, 0.57, 0.263],
    [-1.932, 0.758, 0.698, 0.661, 0.191],
    [-1.816, 0.929, 0.781, 0.776, 0.158],
    [-1.568, 1.008, 0.851, 0.884, 0.147],
    [-1.241, 1.034, 0.889, 0.942, 0.144],
    [-0.973, 1.006, 0.915, 0.916, 0.142],
    [-0.459, 0.964, 0.923, 0.886, 0.142],
    [0.14, 0.978, 0.926, 0.899, 0.142],
    [0.734, 1.041, 0.965, 0.982, 0.144],
    [1.169, 1.073, 1.025, 1.084, 0.15],
    [1.543, 1.059, 1.079, 1.12, 0.165],
    [1.784, 1.011, 1.094, 1.073, 0.19],
    [1.921, 0.89, 1.036, 0.985, 0.227],
    [1.97, 0.724, 0.922, 0.897, 0.311],
  ],
  canopy: [
    [-1.196, 0.764, 0.765, 0.861, 0.553],
    [-0.993, 0.829, 0.803, 0.992, 0.572],
    [-0.748, 0.864, 0.825, 1.216, 0.61],
    [-0.418, 0.878, 0.835, 1.436, 0.615],
    [-0.112, 0.881, 0.856, 1.527, 0.599],
    [0.243, 0.88, 0.875, 1.568, 0.581],
    [0.587, 0.873, 0.889, 1.547, 0.584],
    [0.897, 0.855, 0.912, 1.471, 0.609],
    [1.266, 0.814, 0.948, 1.304, 0.606],
    [1.526, 0.775, 0.962, 1.12, 0.571],
    [1.659, 0.723, 0.963, 1.03, 0.529],
  ],
  roof: [-0.402, 0.897],
  mirrors: -0.624,
}

function shell(m, spec) {
  const { axle, body, canopy, name, roof } = spec
  const station = ([z, w, t, h, b]) => {
    // A cast sugar shell. Round over the seams, puff out the shoulders,
    // draw in the waist, and leave a shallow meniscus along the deck.
    // Raise the rear valance behind each wheel so the tread and road
    // contact patch stay visible from a low chase camera.
    const rise = Math.max(0, Math.min(1, (z - axle + 0.125) / (spec.half - axle + 0.125)))
    b += rise * rise * (3 - 2 * rise) * (name === 'yuzu' ? 0.307 : 0.397)
    h += 0.068
    t += 0.109
    // Soft crown, a tight crease above the door handle, undercut sills
    const y = (f) => h * f + b * (1 - f)
    return [
      z,
      mirror([
        [0, b - 0.027],
        [0.69 * w, b - 0.02],
        [0.82 * w, b - 0.015],
        [0.9 * w, b - 0.002],
        [0.944 * w, y(0.043)],
        [0.982 * w, y(0.116)],
        [1.001 * w, y(0.21)],
        [1.01 * w, y(0.34)],
        [1.011 * w, y(0.5)],
        [1.022 * w, y(0.607)],
        [1.029 * w, y(0.684)],
        [1.022 * w, y(0.773)],
        [1.001 * w, y(0.857)],
        [0.968 * w, y(0.924)],
        [0.921 * w, y(0.977)],
        [0.869 * w, h],
        [0.815 * w, h + 0.006],
        [0.737 * w, h + (t - h) * 0.29],
        [0.601 * w, t - 0.026],
        [0.4 * w, t - 0.008],
        [0, t],
      ]),
    ]
  }
  // Boolean the arches across the complete shell. Keep the cut interior as
  // the wheel wells, even when the front wheels are at full lock.
  m.loft(
    'paint',
    curve(body, 3).map(station),
    both
      .flatMap((s) =>
        both.map(
          (side) => ` | cut(cyl(.4137,.97,axis=x,segs=48) | move(${side * 1.174},${s * axle},.36591))`,
        ),
      )
      .join(''),
  )
  m.block('rubber', [0, 0.207, 0], [1.55, 0.134, 2 * axle - 0.7], 0.06)
  const glass = curve(canopy, 4).map(([z, w, b, h, a]) => [
    z,
    w * 1.054,
    b + 0.047,
    b + 0.088 + (h - b) * 1.21,
    a * 0.991,
  ])
  m.loft(
    'glass',
    glass.map(([z, w, b, h, a]) => [
      z,
      mirror([
        [0, b - 0.097],
        [0.93 * w, b - 0.06],
        [w, b],
        [0.995 * w, b + (h - b) * 0.167],
        [a + 0.722 * (w - a), b + (h - b) * 0.467],
        [a + 0.404 * (w - a), b + (h - b) * 0.755],
        [a + 0.195 * (w - a), b + (h - b) * 0.872],
        [a, b + (h - b) * 0.936],
        [0.82 * a, b + (h - b) * 0.971],
        [0.52 * a, b + (h - b) * 0.988],
        [0, h],
      ]),
    ]),
  )
  const sheet = glass.filter(([z]) => z >= roof[0] && z <= roof[1])
  m.loft(
    'canopy',
    sheet.map(([z, , b, h, a]) => [
      z,
      mirror([
        [0, h - 0.095],
        [a - 0.025, h - 0.092],
        [a + 0.022, h - (h - b) * 0.064],
        [a, h - (h - b) * 0.045],
        [0.81 * a, h - (h - b) * 0.022 + 0.012],
        [0.49 * a, h + 0.012],
        [0, h + 0.019],
      ]),
    ]),
  )
  for (const side of both) {
    const top = glass.slice(1, -1).map(([z, , b, h, a]) => [side * (a + 0.024), h - (h - b) * 0.059, z])
    m.line('clear', top, 0.053)
    const sill = glass
      .slice(2, -2)
      .map(([z, w, b, h]) => [side * (w - 0.011), b + (h - b) * 0.137 + 0.013, z])
    m.line('gel', sill, 0.037)
    m.line(
      'chrome',
      sill.map(([x, h, z]) => [x, h + 0.022, z]),
      0.007,
    )
    const col = glass.reduce((p, c) => (Math.abs(c[0] - 0.47) < Math.abs(p[0] - 0.47) ? c : p))
    const [l, w, b, h, a] = col
    m.line(
      'clear',
      [
        [side * (a + 0.015), h - 0.022, l],
        [side * (0.57 * a + 0.43 * w), 0.75 * h + 0.25 * b, l + 0.03],
        [side * (w - 0.012), b + 0.053, l + 0.055],
      ],
      0.036,
    )
    const back = glass.findIndex((c) => c[0] >= roof[1])
    m.loft(
      'gel',
      glass.slice(back - 1).map(([l, w, b, h, a]) => [
        l,
        [
          [a - 0.042, h - 0.09],
          [w - 0.16, b - 0.094],
          [w + 0.039, b - 0.013],
          [w + 0.011, b + (h - b) * 0.326],
          [a + 0.068, h - 0.043],
          [a - 0.012, h - 0.005],
        ].map(([x, y]) => [x * side, y]),
      ]),
    )
  }
}
function makeCar(drawingSpec) {
  // Use the running gear and outlet coordinates that will position the
  // suspension, wheels, plate and exhaust plumes in the renderer.
  const { axle, half, tail, track, outlets } = cars.find((car) => car.id === drawingSpec.name)
  const spec = { ...drawingSpec, axle, half, tail, track, outlets }
  const m = drawing()
  shell(m, spec)
  details(m, spec)
  aero(m, spec)
  lamps(m, spec)
  return m.code()
}
export const vehicles = {
  wheel,
  sakura: () => makeCar(sakura),
  ramune: () => makeCar(ramune),
  yuzu: () => makeCar(yuzu),
  boba: () => makeCar(boba),
}

function details(m, spec) {
  const { half, axle, mirrors, name, tail, outlets } = spec
  const hatch = name === 'ramune' || name === 'boba',
    gt = name === 'sakura'
  const radius = 0.366
  const belt = hatch ? 0.899 : gt ? 0.81 : 0.746
  for (const side of both) {
    // Arch extensions and a black inner return. Their outer sections curve
    // back into the narrower nose and rocker where the tyre ends.
    for (const end of both) {
      const track = spec.track[end < 0 ? 0 : 1]
      const arch = (t, r, bias) => {
        const from = end > 0 ? 0.096 : -0.39
        const a = from + (Math.PI + 0.39 - from) * t
        const height = radius + Math.sin(a) * r
        const x = track + 0.145 + bias + Math.sin(a) * 0.008
        return [side * x, height, axle * end + Math.cos(a) * r]
      }
      m.line(
        'jam',
        arc(26, (t) => arch(t, 0.411, -0.004)),
        0.029,
      )
      m.line(
        'gel',
        arc(26, (t) => arch(t, 0.446, 0.013)),
        0.048,
      )
      m.line(
        'paint',
        arc(22, (t) => arch(t, 0.468, -0.035)),
        0.058,
      )
      for (const f of [-1, 1]) {
        if (end === 1 && f === 1) continue
        m.block(
          'paint',
          [side * (track + 0.043), 0.248, end * axle + 0.426 * f],
          [0.198, 0.191, 0.088],
          0.043,
        )
      }
    }
    m.block('paint', [side * 0.959, 0.209, 0.011], [0.152, 0.136, axle * 2 - 0.81], 0.044)
    m.block('gel', [side * 0.983, 0.178, 0], [0.224, 0.159, axle * 2 - 0.803], 0.078)
    m.egg('pearl', [side * 1.08, 0.215, 0], [0.016, 0.013, 0.58], undefined, 20, 8)
    m.block(
      'carbon',
      [side * (gt ? 0.991 : hatch ? 0.978 : 0.999), belt - 0.098, 0.398],
      [0.039, 0.045, 0.212],
      0.017,
    )
    m.block(
      'paint',
      [side * (gt ? 1.004 : hatch ? 0.993 : 1.016), belt - 0.098, 0.403],
      [0.03, 0.024, 0.147],
      0.01,
    )
    const vent = gt ? 0.779 : hatch ? 0.56 : 0.749
    m.egg(
      'black',
      [side * (hatch ? 0.979 : gt ? 1.015 : 1.037), 0.5, vent],
      [0.035, 0.219, 0.109],
      [26, 0, 0],
    )
    for (let i = 0; i < 3; i++)
      m.block(
        'carbon',
        [side * (hatch ? 1 : gt ? 1.044 : 1.062), 0.407 + 0.077 * i, vent + 0.036 - 0.033 * i],
        [0.044, 0.017, 0.19],
        0.008,
        [8, 0, 0],
        1,
      )
    // Wing mirrors, indicator repeaters
    m.line(
      'black',
      [
        [side * 0.84, belt + 0.049, mirrors],
        [side * 1.052, belt + 0.133, mirrors - 0.032],
      ],
      0.033,
    )
    m.egg('gel', [side * 1.093, belt + 0.196, mirrors], [0.17, 0.12, 0.126])
    m.egg('paint', [side * 1.093, belt + 0.219, mirrors - 0.012], [0.173, 0.114, 0.118])
    m.egg('glass', [side * 1.095, belt + 0.192, mirrors + 0.084], [0.12, 0.055, 0.023])
    m.block('white', [side * 1.18, belt + 0.161, mirrors - 0.073], [0.088, 0.011, 0.02], 0.004)
    // Brake vents and amber side markers
    m.block(
      'amber',
      [side * (hatch ? 0.98 : 1.017), belt - 0.303, -axle - 0.584],
      [0.032, 0.038, 0.114],
      0.014,
    )
    m.block('red', [side * (hatch ? 0.976 : 1.02), belt - 0.357, axle + 0.557], [0.032, 0.034, 0.129], 0.012)
    if (gt)
      for (let i = 0; i < 4; i++)
        m.block(
          'carbon',
          [side * 0.482, 0.791 + i * 0.004, -1.524 + i * 0.083],
          [0.273, 0.031, 0.049],
          0.011,
          [-4, 0, side * 9],
        )
    if (!gt && !hatch)
      for (let i = 0; i < 6; i++)
        m.block(
          'carbon',
          [side * 0.277, 1.012 - i * 0.018, 1.172 + i * 0.095],
          [0.53, 0.034, 0.089],
          0.014,
          [-11, 0, 0],
        )
  }
  // The licence plate is lettered by the game.
  m.block('black', [0, tail - 0.198, half + 0.125], [0.628, 0.238, 0.104], 0.051)
  m.block('plate', [0, tail - 0.198, half + 0.178], [0.546, 0.17, 0.025], 0.012)

  m.block('carbon', [0, 0.253, -half + 0.008], [0.91, 0.192, 0.113], 0.046)
  for (let i = 0; i < 4; i++)
    m.block('black', [0, 0.205 + i * 0.035, -half - 0.045], [0.799, 0.015, 0.011], 0.005, undefined, 1)
  m.block('carbon', [0, 0.146, -half + 0.117], [1.902, 0.059, 0.312], 0.026)
  m.block('accent', [0, 0.14, -half - 0.04], [1.727, 0.012, 0.018], 0.005)
  // The bumper draws up over the outer edges of the rear tyres. A
  // liquorice diffuser and bright rolled tips sit inside this jelly lip.
  m.block('gel', [0, 0.608, half - 0.071], [1.864, 0.265, 0.437], 0.13, undefined, 7)
  m.egg('jam', [0, 0.449, half - 0.149], [0.677, 0.121, 0.338], undefined, 34, 12)
  const exhaust = (x, y, r, aspect = 1) => {
    m.egg('jam', [x, y, half + 0.127], [r * 1.544, r * 1.363, 0.146])
    m.ring('gel', [x, y, half + 0.22], r, 0.026, [90, 0, 0], 32, 9)
    m.ring('pearl', [x, y, half + 0.239], r, 0.009)
    m.egg('ember', [x, y, half + 0.245], [r * 0.866 * aspect, r * 0.861, 0.018])
    m.ring('ruby', [x, y, half + 0.261], r * 0.558, 0.007, [90, 0, 0], 24, 6)
  }
  if (gt) {
    for (const x of outlets.x) {
      const side = Math.sign(x)
      exhaust(x, outlets.y, 0.088)
      m.line(
        'clear',
        [
          [side * 0.323, 0.409, half + 0.121],
          [side * 0.646, 0.434, half + 0.11],
          [side * 0.947, 0.584, half + 0.051],
        ],
        0.026,
      )
    }
  } else if (name === 'boba') {
    // Three nozzles nest inside a scalloped lower lip.
    for (const x of outlets.x) exhaust(x, outlets.y, x ? 0.094 : 0.124)
    for (const side of both) {
      m.egg('gel', [side * 0.647, 0.558, half + 0.045], [0.363, 0.148, 0.174], [0, -side * 12, 0])
      m.line(
        'accent',
        [
          [side * 0.457, 0.495, half + 0.199],
          [side * 0.597, 0.508, half + 0.218],
          [side * 0.757, 0.566, half + 0.204],
          [side * 0.897, 0.665, half + 0.15],
        ],
        0.016,
      )
    }
    return
  } else if (hatch) {
    exhaust(outlets.x[0], outlets.y, 0.093)
    m.ring('red', [-0.54, 0.439, half + 0.211], 0.076, 0.02)
    m.block('jam', [-0.54, 0.479, half + 0.14], [0.068, 0.071, 0.159], 0.032)
    m.block('paint', [0, 1.82, 0.288], [0.701, 0.168, 0.513], 0.082, [-8, 0, 0], 6)
    m.egg('jam', [0, 1.809, 0.049], [0.272, 0.064, 0.034])
    for (const side of both)
      m.block('jam', [side * 0.887, 0.377, axle + 0.393], [0.337, 0.281, 0.064], 0.031, [11, 0, 0])
  } else {
    for (const x of outlets.x) {
      const side = Math.sign(x)
      exhaust(x, outlets.y, 0.08)
      m.egg('jam', [side * 0.657, 0.543, half + 0.131], [0.301, 0.096, 0.065], [0, -side * 14, 0])
      for (let j = 0; j < 3; j++)
        m.block('clear', [side * (0.559 + j * 0.089), 0.546, half + 0.189], [0.021, 0.142, 0.016], 0.007, [
          0,
          -side * 18,
          0,
        ])
    }
  }
  for (let i = -2; i <= 2; i++) {
    const x = i * (gt ? 0.145 : hatch ? 0.132 : 0.189)
    if (!gt && !hatch && Math.abs(i) < 2) continue
    m.egg('jam', [x, 0.371, half - 0.114], [0.026, 0.083, 0.241], [-13, 0, 0], 16, 9)
  }
}

function aero(m, spec) {
  if (spec.name === 'boba') {
    // A pair of swept jelly fins rises from the rear fenders. A beaded
    // brake light bridges the two under the curved rear window.
    m.egg('gel', [0, 1.175, 1.802], [0.938, 0.091, 0.213], [-9, 0, 0], 44, 16)
    m.egg('red', [0, 1.194, 2.011], [0.283, 0.02, 0.023])
    for (const side of both) {
      m.egg('gel', [side * 0.822, 1.196, 1.507], [0.198, 0.186, 0.59], [-19, 0, side * 6], 32, 18)
      m.egg('clear', [side * 0.852, 1.323, 1.68], [0.146, 0.134, 0.452], [-24, 0, side * 6], 32, 16)
      m.egg('accent', [side * 0.847, 1.483, 2.069], [0.047, 0.045, 0.051])
      for (let i = 0; i < 3; i++) {
        const r = 0.023 + i * 0.011
        m.egg('pearl', [side * (0.41 + i * 0.107), 1.187, 1.997 - i * 0.019], [r, r, r])
      }
    }
    return
  }
  let [z, h, w, d] = spec.wing
  const hatch = spec.name === 'ramune',
    gt = spec.name === 'sakura'
  const deck = hatch ? 1.54 : gt ? 1.001 : 0.992
  if (!gt && !hatch) {
    // Yuzu's integral twin buttresses curve into a low ducktail.
    for (const side of both) {
      m.line(
        'gel',
        [
          [side * 0.58, 1.245, 0.666],
          [side * 0.706, 1.129, 1.14],
          [side * 0.829, 1.023, 1.771],
          [side * 0.91, 1.08, 2.204],
        ],
        0.083,
      )
      m.egg('gel', [side * 0.691, 1.07, 2.143], [0.405, 0.085, 0.201], [-18, -side * 6, 0], 32, 12)
    }
    m.egg('gel', [0, 1.064, 2.203], [1.047, 0.068, 0.14], [-16, 0, 0], 44, 12)
    m.egg('red', [0, 1.087, 2.327], [0.353, 0.019, 0.024])
    for (let j = 0; j < 4; j++) {
      const y = 1.264 - j * 0.068
      m.block('jam', [0, y, 1.028 + j * 0.183], [1.154, 0.04, 0.142], 0.019, [14, 0, 0])
    }
    return
  }
  h += hatch ? 0.253 : 0.05
  // A thick rolled wing, rounded pylons and squishy droplet end caps.
  m.block('gel', [0, h, z], [w, 0.166, d + 0.084], 0.082, [-7, 0, 0], 6)
  m.egg('gel', [0, h + 0.019, z + 0.019], [w * 0.487, 0.098, d * 0.636], [-7, 0, 0], 40, 16)
  m.egg('red', [0, h + 0.028, z + d * 0.639], [w * 0.194, 0.029, 0.027], [-9, 0, 0], 28, 10)
  for (const side of both) {
    m.egg(
      'jam',
      [side * 0.662, (h + deck) / 2, z - 0.048],
      [0.097, (h - deck) / 2 + 0.119, 0.104],
      [-21, 0, 0],
    )
    m.egg('gel', [side * 0.662, deck + 0.057, z - 0.091], [0.142, 0.113, 0.216])
    m.egg(
      'gel',
      [side * (w * 0.5 - 0.052), h + 0.021, z + 0.014],
      [0.087, 0.118, d * 0.82],
      [-10, 0, 0],
      28,
      14,
    )
  }
}

function lamps(m, { half, name, tail }) {
  const gt = name === 'sakura',
    hatch = name === 'ramune'
  const level = hatch ? 0.66 : gt ? 0.523 : 0.419
  m.block('paint', [0, tail + 0.058, half - 0.118], [2.061, 0.514, 0.53], 0.25, undefined, 7)
  m.egg('gel', [0, tail + 0.171, half - 0.13], [0.998, 0.177, 0.291], undefined, 36, 16)
  if (name === 'boba') {
    // Concentric headlamps and graduating pearl taillights.
    for (const side of both) {
      const front = (z) => [side * 0.645, 0.659, -half + z]
      m.egg('gel', front(0.112), [0.273, 0.258, 0.239], undefined, 32, 18)
      m.egg('jam', front(-0.064), [0.195, 0.189, 0.096])
      m.ring('white', front(-0.122), 0.152, 0.022)
      m.egg('white', front(-0.143), [0.101, 0.101, 0.038])
      m.egg('amber', [side * 0.797, 0.343, -half + 0.022], [0.101, 0.032, 0.044])
      for (const [x, y, r] of [
        [0.367, 0.0, 0.068],
        [0.565, 0.026, 0.102],
        [0.809, 0.085, 0.134],
      ]) {
        const point = (dz) => [side * x, tail + y, half + dz]
        m.egg('jam', point(0.102), [r * 1.28, r * 1.28, 0.123])
        m.egg('ruby', point(0.178), [r, r, 0.089])
        m.ring('red', point(0.233), r * 0.81, 0.016)
        m.egg('red', point(0.257), [r * 0.495, r * 0.495, 0.02])
        m.egg('hot', [side * (x - r * 0.21), tail + y + r * 0.263, half + 0.274], [0.012, 0.012, 0.01])
      }
    }
    for (const [x, dy] of [
      [0, 0.092],
      [-0.048, 0.016],
      [0.048, 0.016],
    ])
      m.egg('accent', [x, tail + dy, half + 0.161], [0.038, 0.038, 0.027])
    return
  }
  for (const side of both) {
    // Badge and front quarter
    m.egg('pearl', [side * 0.037, tail + 0.014, half + 0.157], [0.032, 0.055, 0.035], [0, -side * 26, 0])
    m.block('carbon', [side * 0.717, 0.307, -half + 0.021], [0.393, 0.192, 0.144], 0.046, [
      0,
      side * 8,
      side * 11,
    ])
    for (let i = 0; i < 3; i++)
      m.block(
        'black',
        [side * 0.716, 0.26 + i * 0.041, -half - 0.05],
        [0.28, 0.021, 0.066],
        0.009,
        [0, side * 8, side * 11],
        1,
      )
    const lightPos = (y, offset) => [side * 0.647, level + y, -half + offset]
    const tilt = [-17, side * 7, side * 13]
    if (!hatch) {
      m.block('black', lightPos(0, 0.027), [0.586, 0.161, 0.191], 0.063, tilt)
      m.block('white', lightPos(0.02, -0.062), [0.502, 0.047, 0.039], 0.018, tilt)
      m.block('white', lightPos(-0.03, -0.076), [0.437, 0.014, 0.042], 0.006, tilt)
      m.roll('white', [side * 0.762, level - 0.002, -half - 0.034], 0.054, 0.071, 'y', 24)
    } else {
      m.roll('black', [side * 0.654, level, -half + 0.017], 0.163, 0.127, 'y')
      m.ring('white', [side * 0.654, level, -half - 0.053], 0.126, 0.016)
      m.egg('white', [side * 0.654, level, -half - 0.065], [0.077, 0.077, 0.018])
    }
    if (gt) {
      for (const [x, r] of [
        [0.476, 0.107],
        [0.768, 0.138],
      ]) {
        const pt = (a) => [side * x, tail + 0.022, half + a]
        m.egg('gel', pt(0.056), [r * 1.284, r * 1.284, 0.128])
        m.egg('ruby', pt(0.168), [r, r, 0.072])
        m.ring('red', pt(0.238), r * 0.847, 0.02)
        m.ring('hot', pt(0.245), r * 0.737, 0.006)
        m.egg('ruby', pt(0.221), [r * 0.638, r * 0.638, 0.028])
        m.ring('red', pt(0.252), r * 0.338, 0.009)
      }
    } else if (hatch) {
      m.block('black', [side * 0.812, tail + 0.092, half + 0.066], [0.221, 0.458, 0.275], 0.081, [13, 0, 0])
      for (let i = 0; i < 3; i++)
        m.block(
          'red',
          [side * 0.802, tail - 0.044 + i * 0.119, half + 0.224 - i * 0.031],
          [0.147, 0.061, 0.034],
          0.015,
          [13, 0, 0],
        )
      m.block('red', [side * 0.468, tail, half + 0.164], [0.469, 0.028, 0.024], 0.011)
      m.block('black', [side * 0.75, 1.229, 1.763], [0.105, 0.479, 0.097], 0.046, [26, 0, 0])
      m.block('red', [side * 0.75, 1.223, 1.809], [0.055, 0.449, 0.025], 0.012, [26, 0, 0])
    } else {
      for (const dz of [0, 0.082]) {
        m.line(
          'red',
          [
            [side * 0.129, tail + 0.04 - dz, half + 0.173],
            [side * 0.74, tail + 0.04 - dz, half + 0.173],
            [side * 0.985, tail + 0.105 - dz, half + 0.124],
          ],
          0.019,
        )
        m.line(
          'hot',
          [
            [side * 0.13, tail + 0.04 - dz, half + 0.185],
            [side * 0.74, tail + 0.04 - dz, half + 0.185],
          ],
          0.005,
        )
      }
    }
  }
}

// A single wheel is instanced with steering and independent suspension travel.
function wheel() {
  const m = drawing()
  m.revolve(
    'rubber',
    [
      [0.285, -0.147],
      [0.341, -0.144],
      [0.36, -0.121],
      [0.368, -0.096],
      [0.368, 0.096],
      [0.362, 0.123],
      [0.344, 0.145],
      [0.327, 0.153],
      [0.301, 0.151],
      [0.288, 0.144],
      [0.285, -0.147],
    ],
    undefined,
    56,
  )
  m.revolve('carbon', [
    [0.256, -0.126],
    [0.286, -0.126],
    [0.294, 0.098],
    [0.298, 0.15],
    [0.287, 0.16],
    [0.272, 0.16],
    [0.257, 0.116],
    [0.256, -0.126],
  ])
  m.ring('clear', [0.152, 0, 0], 0.297, 0.034, [0, 90, 0], 48, 6)
  m.ring('pearl', [0.18, 0, 0], 0.277, 0.009, [0, 90, 0], 48, 6)
  m.roll('rotor', [0.045, 0, 0], 0.222, 0.029)
  m.roll('black', [0.048, 0, 0], 0.142, 0.048)
  m.roll('chrome', [0.095, 0, 0], 0.078, 0.065)
  m.roll('carbon', [0.124, 0, 0], 0.046, 0.032)
  m.roll('accent', [0.141, 0, 0], 0.023, 0.008)
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 0.4
    const radial = (f, r, x) => [x, r * Math.sin(f), r * Math.cos(f)]
    m.roll('black', radial(a, 0.056, 0.134), 0.011, 0.014, 'x', 8)
    for (const side of both) {
      const phi = a + side * 0.167
      m.line(
        'rim',
        [
          radial(a, 0.066, 0.112),
          radial(a + side * 0.102, 0.136, 0.121),
          radial(phi, 0.237, 0.142),
          radial(phi, 0.276, 0.135),
        ],
        0.026,
      )
    }
    for (let j = 0; j < 5; j++) m.roll('black', radial(a + j * 0.245, 0.201, 0.061), 0.006, 0.005, 'x', 6)
  }
  return m.code()
}
