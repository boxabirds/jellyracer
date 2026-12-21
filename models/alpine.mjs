import { drawing, both } from './kit.mjs'

// Snow settles in three overhanging scalloped tiers. The underside stays
// dark so a stand of pines still has a legible silhouette against snow.
function spruce() {
  const m = drawing()
  m.roll('bark', [0, 1.2, 0], 0.19, 3.6, 'z', 7)
  for (let i = 0; i < 3; i++) {
    const height = 1.89 + i * 1.31,
      r = 1.54 - i * 0.24
    m.add(
      'needle',
      'revolve([(0,-.72),(' +
        r * 0.87 +
        ',-.62),(' +
        r +
        ',-.44),(' +
        r * 0.97 +
        ',-.24),(.2,1.36),(0,1.37)],segs=10) | move(0,0,' +
        height +
        ')',
    )
    m.add(
      'snow',
      'revolve([(0,-.32),(' +
        r * 0.94 +
        ',-.25),(' +
        r +
        ',-.14),(' +
        r * 0.96 +
        ',.03),(.29,1.38),(.13,1.49),(0,1.52)],segs=10) | move(0,0,' +
        height +
        ')',
    )
  }
  return m.code()
}

// Suspended cable car with a ruby gel skirt, a wraparound glazed bubble
// and a white cap. Local origin sits at the top cable attachment.
function gondola() {
  const m = drawing()
  m.block('mount', [0, -0.06, 0], [1.31, 0.35, 0.48], 0.135)
  m.line(
    'metal',
    [
      [0, -0.12, 0],
      [0, -1.09, -1.19],
      [0, -1.66, 0],
    ],
    0.113,
  )
  m.block('shell', [0, -3.85, 0], [3.96, 1.61, 2.96], 0.661)
  m.block('window', [0, -2.84, 0], [3.82, 2.16, 2.88], 0.718)
  m.block('shell', [0, -1.95, 0], [3.89, 0.61, 2.93], 0.291)
  m.block('snow', [0, -1.757, 0], [3.78, 0.46, 2.81], 0.219)
  m.block('light', [0, -3.466, 0], [4.04, 0.171, 3.02], 0.079)
  for (const s of both) {
    m.block('metal', [0, -2.77, 1.43 * s], [0.132, 1.35, 0.098], 0.035)
    for (const x of both) {
      m.egg('light', [1.831 * s, -3.77, x * 1.16], [0.138, 0.146, 0.172], undefined, 9, 6)
      m.block('metal', [1.58 * s, -2.65, x * 1.173], [0.14, 1.38, 0.17], 0.063)
    }
    m.egg('glint', [1.875 * s, -2.61, 0.4], [0.055, 0.146, 0.42], undefined, 9, 6)
  }
  return m.code()
}

function snowpal() {
  const m = drawing()
  m.egg('snow', [0, 1.19, 0], [1.4, 1.38, 1.25])
  m.egg('snow', [0, 2.96, 0], [1.13, 1.08, 1.06])
  m.ring('wool', [0, 2.14, 0], 0.947, 0.23, [0, 0, 0], 20, 7)
  m.block('wool', [0.38, 1.67, 1.179], [0.432, 1.22, 0.16], 0.076, [7, 0, 0])
  m.egg('wool', [0, 3.81, 0], [1.115, 0.635, 1.04])
  m.ring('cream', [0, 3.583, 0], 1.018, 0.137, [0, 0, 0], 20, 7)
  m.egg('cream', [0, 4.52, 0], [0.326, 0.326, 0.326])
  for (const s of both) {
    m.egg('eye', [0.427 * s, 3.095, 0.953], [0.097, 0.168, 0.067], undefined, 10, 8)
    m.egg('glint', [0.427 * s + 0.02, 3.15, 1.011], [0.036, 0.036, 0.026], undefined, 8, 6)
    m.egg('cheek', [0.621 * s, 2.862, 0.872], [0.219, 0.115, 0.067], undefined, 10, 8)
    m.line(
      'bark',
      [
        [1.02 * s, 1.5, 0],
        [1.65 * s, 1.82, 0],
        [1.99 * s, 2.28, 0],
      ],
      0.073,
    )
    m.egg('wool', [2.04 * s, 2.36, 0], [0.281, 0.39, 0.293])
  }
  m.egg('nose', [0, 2.949, 1.091], [0.153, 0.135, 0.294])
  m.line(
    'eye',
    [
      [-0.17, 2.744, 1.022],
      [0, 2.687, 1.031],
      [0.17, 2.744, 1.022],
    ],
    0.029,
  )
  return m.code()
}
export const alpine = { spruce, gondola, snowpal }
