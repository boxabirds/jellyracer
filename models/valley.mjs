import { drawing, both } from './kit.mjs'

// Tiered drops with rounded tips, the largest at the foot of the fir.
function fir() {
  const m = drawing()
  m.roll('bark', [0, 0.98, 0], 0.16, 2.64, 'z', 7)
  for (let i = 0; i < 3; i++) {
    const y = 2.04 + i * 1.07,
      r = 1.32 - i * 0.18
    m.add(
      i === 0 ? 'shade' : i === 1 ? 'leaf' : 'tip',
      'revolve([(.02,-.7),(' +
        r * 0.72 +
        ',-.63),(' +
        r +
        ',-.36),(' +
        r * 0.98 +
        ',-.14),(.33,1.11),(.13,1.26),(0,1.29)],segs=9) | move(0,0,' +
        y +
        ')',
    )
  }
  return m.code()
}

function orchard() {
  const m = drawing()
  m.roll('bark', [0, 1.06, 0], 0.19, 2.83, 'z', 7)
  m.egg('leaf', [0, 3.83, -0.32], [1.53, 1.88, 1.56], undefined, 10, 7)
  for (const side of both) {
    m.egg(
      side > 0 ? 'tip' : 'shade',
      [side * 1.04, 3.15, 0.22 * side],
      [1.14, 1.2, 1.26],
      [0, side * 36, 0],
      8,
      5,
    )
    m.egg('fruit', [side * 0.83, 2.72, side * 1.32], [0.24, 0.28, 0.25], undefined, 7, 4)
    m.egg('fruit', [side * 1.75, 3.21, -side * 0.76], [0.23, 0.25, 0.23], undefined, 7, 4)
  }
  return m.code()
}

function cottage() {
  const m = drawing()
  m.block('brick', [0, -0.52, 0], [11.8, 2.5, 8.95], 0.23, undefined, 2)
  m.block('cream', [0, 2.54, 0], [11.5, 4.58, 8.6], 0.5, undefined, 2)
  const gable = [
    [-4.36, 4.92],
    [4.36, 4.92],
    [0.12, 7.33],
    [-0.12, 7.33],
  ]
  m.loft(
    'cream',
    [
      [-5.73, gable],
      [5.73, gable],
    ],
    ' | rot(0,0,90)',
  )
  m.block('jam', [0, 4.95, 0], [12.5, 0.67, 10], 0.26, undefined, 2)
  for (const side of both) {
    m.block('roof', [0, 6.06, side * 2.4], [12.54, 0.81, 5.54], 0.34, [side * 27, 0, 0], 2)
    for (let i = 0; i < 5; i++) {
      m.block(
        'jam',
        [0, 7.701 - i * 0.448, side * (0.844 + i * 0.881)],
        [12.49, 0.133, 0.158],
        0.06,
        [side * 27, 0, 0],
        1,
      )
    }
    m.block('plum', [0, 1.71, side * 4.35], [1.97, 3.5, 0.21], 0.078, undefined, 2)
    m.block('window', [0, 2.47, side * 4.46], [1.18, 1.33, 0.14], 0.06, undefined, 1)
    m.block('roof', [0, 3.44, side * 4.89], [3.04, 0.36, 1.83], 0.15, [side * 14, 0, 0], 2)
    for (const x of [-3.46, 3.46]) {
      m.block('plum', [x, 2.48, side * 4.31], [2.02, 2.54, 0.18], 0.08, undefined, 1)
      m.block('window', [x, 2.48, side * 4.39], [1.75, 2.3, 0.16], 0.06, undefined, 1)
      m.block('jam', [x, 2.48, side * 4.52], [0.12, 2.4, 0.08])
      m.block('cream', [x, 2.73, side * 4.55], [2, 0.1, 0.1])
      m.block('jam', [x, 1.3, side * 4.61], [2.46, 0.35, 0.54], 0.13, undefined, 1)
    }
    m.block('window', [side * 5.75, 2.4, 0], [0.14, 2.2, 3.68], 0.066, undefined, 1)
    m.block('jam', [side * 5.82, 2.4, 0], [0.12, 2.23, 0.19])
    m.block('jam', [side * 5.82, 2.4, 0], [0.12, 0.15, 3.66])
    m.roll('plum', [side * 5.758, 5.96, 0], 0.657, 0.24, 'x', 16)
    m.roll('window', [side * 5.874, 5.96, 0], 0.478, 0.11, 'x', 16)
    m.block('cream', [side * 5.94, 5.96, 0], [0.11, 0.11, 1.04])
    m.block('cream', [side * 5.94, 5.96, 0], [0.11, 1.04, 0.11])
    m.block('gold', [0, 0.29, side * 4.86], [2.84, 0.51, 1.36], 0.17, undefined, 2)
  }
  m.block('jam', [0, 7.37, 0], [12.64, 0.52, 0.57], 0.24, undefined, 2)
  m.block('brick', [4.1, 6.91, -1.18], [1.12, 3.47, 1.14], 0.14, undefined, 1)
  m.block('jam', [4.1, 8.54, -1.18], [1.48, 0.63, 1.49], 0.17, undefined, 2)
  return m.code()
}

function windmill() {
  const m = drawing()
  m.add('cream', 'cone(4.85,2.82,17,segs=22) | move(0,0,6.5)')
  m.egg('roof', [0, 15, 0], [3.36, 2.8, 3.36], undefined, 18, 10)
  m.egg('gold', [0, 18.07, 0], [0.64, 0.84, 0.64], undefined, 12, 7)
  m.roll('jam', [0, 1.14, 0], 4.57, 1.31, 'z', 22)
  m.roll('jam', [0, 14.58, 0], 3.42, 0.83, 'z', 22)
  m.roll('jam', [0, 7.17, 0], 4.86, 0.65, 'z', 22)
  for (const y of [8.22, 8.91]) m.ring('gold', [0, y, 0], 4.71, 0.1, [0, 0, 0], 24, 5)
  for (let i = 0; i < 18; i++) {
    const th = (2 * Math.PI * i) / 18
    m.roll('bark', [Math.sin(th) * 4.67, 8.07, Math.cos(th) * 4.67], 0.101, 1.86, 'z', 6)
    if (i % 3 === 0) {
      for (const y of [4.21, 10.83]) {
        const r = y < 6 ? 4.04 : 3.27
        m.egg('plum', [Math.sin(th) * r, y, Math.cos(th) * r], [1.02, 1.74, 1.02], undefined, 10, 6)
        m.egg(
          'window',
          [Math.sin(th) * (r + 0.16), y, Math.cos(th) * (r + 0.16)],
          [0.82, 1.43, 0.82],
          undefined,
          10,
          6,
        )
      }
    }
  }
  return m.code()
}

function sails() {
  const m = drawing()
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2
    const blade = (id, x, y, w, h, r) =>
      m.block(
        id,
        [x * Math.cos(a) + y * Math.sin(a), y * Math.cos(a) - x * Math.sin(a), 0],
        [w, h, 0.43],
        r,
        [0, 90 * i, 0],
        2,
      )
    blade('jam', 0, 5.48, 0.52, 11.53, 0.21)
    blade('sugar', 1.21, 7.06, 2.08, 8.34, 0.19)
    for (let k = 0; k < 5; k++) blade('gold', 1.21, 3.55 + k * 1.73, 2.21, 0.154, 0.068)
    blade('jam', 2.24, 7.06, 0.17, 8.21, 0.07)
  }
  m.roll('plum', [0, 0, -0.75], 0.73, 2.76, 'y', 14)
  m.egg('gold', [0, 0, 0.4], [1.24, 1.24, 0.71], undefined, 16, 9)
  m.egg('jam', [0, 0, 0.87], [0.66, 0.66, 0.51], undefined, 14, 8)
  return m.code()
}

function lamb() {
  const m = drawing()
  m.egg('fleece', [0, 0.9, 0], [0.85, 0.78, 1.12], undefined, 10, 7)
  for (const side of both) {
    m.egg('fleece', [side * 0.51, 1, 0.31], [0.52, 0.57, 0.65], undefined, 8, 5)
    m.egg('fleece', [side * 0.39, 1.26, -0.37], [0.52, 0.62, 0.65], undefined, 8, 5)
    for (const z of [-0.54, 0.55]) m.roll('hoof', [side * 0.43, 0.24, z], 0.15, 0.56, 'z', 7)
    m.egg('face', [side * 0.53, 1.42, 1.27], [0.26, 0.15, 0.17], [0, side * 28, 0], 8, 5)
    m.egg('plum', [side * 0.168, 1.2, 1.68], [0.073, 0.119, 0.063], undefined, 8, 5)
  }
  m.egg('face', [0, 1.17, 1.22], [0.52, 0.53, 0.5], undefined, 10, 6)
  m.egg('fleece', [0, 1.59, 1.25], [0.53, 0.34, 0.51], undefined, 9, 5)
  m.egg('fleece', [0, 1, -1.15], [0.31, 0.31, 0.31], undefined, 8, 4)
  return m.code()
}
// A single low-poly clump. Plant it in little runs so there is enough
// volume at the roadside to see the flowers from the driver's seat.
function blossoms() {
  const m = drawing()
  for (const side of both) {
    m.egg('leaf', [side * 0.49, 0.284, 0.06], [0.68, 0.49, 0.72], [0, side * 19, 0], 7, 4)
    m.egg('shadow', [side * 0.848, 0.159, -0.32], [0.58, 0.38, 0.57], undefined, 6, 4)
    m.egg('tip', [side * 0.22, 0.45, -0.18], [0.52, 0.77, 0.5], [0, side * 34, 0], 7, 4)
  }
  for (const [x, y, z, r] of [
    [-0.7, 0.85, 0.394, 0.31],
    [0.38, 1.146, 0.286, 0.356],
    [1, 0.67, 0.292, 0.211],
  ]) {
    m.egg('bloom', [x, y, z], [r, r * 0.9, r * 0.87], undefined, 7, 5)
    m.egg('pollen', [x - 0.01, y + 0.26 * r, z + 0.65 * r], [r * 0.53, r * 0.56, r * 0.44], undefined, 6, 4)
  }
  return m.code()
}

// A festival aerostat with a scalloped skirt, a heart-shaped muzzle
// and a suspended wicker car. The rig is animated as a single assembly.
function bunny() {
  const m = drawing()
  m.egg('shell', [0, 0, 0], [4.5, 4.75, 4.31], undefined, 26, 18)
  for (const side of both) {
    m.egg('shell', [side * 1.76, 4.54, 0], [1.36, 3.56, 1.313], [0, side * 14, 0], 16, 12)
    m.egg('inner', [side * 1.955, 5.24, 0.868], [0.813, 2.35, 0.543], [0, side * 14, 0], 16, 10)
    m.egg('eye', [side * 1.63, 0.32, 3.98], [0.407, 0.611, 0.343], [0, 0, -side * 19], 14, 9)
    m.egg('glint', [side * 1.63 - 0.039, 0.52, 4.27], [0.143, 0.185, 0.14], undefined, 8, 5)
    m.egg('inner', [side * 2.44, -0.648, 3.54], [0.659, 0.339, 0.29], [0, 0, side * 34], 12, 7)
    m.egg('cream', [side * 0.461, -0.75, 4.15], [0.716, 0.593, 0.46], undefined, 12, 7)
    m.egg('shell', [side * 3.914, -1.99, 1.518], [0.941, 1.4, 0.984], [0, -side * 21, 0], 13, 8)
    for (const back of both) {
      m.line(
        'rig',
        [
          [side * 0.87, -7.12, back * 0.62],
          [side * 1.644, -4.1, back * 1.36],
        ],
        0.048,
      )
    }
  }
  m.egg('nose', [0, -0.482, 4.574], [0.352, 0.279, 0.217], undefined, 12, 7)
  for (let i = 0; i < 14; i++) {
    const a = (i * Math.PI) / 7
    m.egg(
      i % 2 ? 'trim' : 'cream',
      [Math.cos(a) * 2.32, -3.79, Math.sin(a) * 2.246],
      [0.719, 0.567, 0.738],
      undefined,
      10,
      6,
    )
  }
  m.ring('trim', [0, -4.56, 0], 1.32, 0.15, [0, 0, 0], 18, 6)
  m.egg('glow', [0, -5.313, 0], [0.43, 0.945, 0.431], undefined, 10, 7)
  m.block('basket', [0, -7.56, 0], [1.968, 1.23, 1.613], 0.263, undefined, 2)
  m.block('trim', [0, -7.044, 0], [2.105, 0.316, 1.768], 0.122, undefined, 2)
  return m.code()
}
export const valley = { fir, orchard, cottage, windmill, sails, lamb, blossoms, bunny }
