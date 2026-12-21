import { drawing, both } from './kit.mjs'

// A little flask of fruit jelly with an inset label and a twist cap.
function refill() {
  const m = drawing()
  m.block('gel', [0, 0, 0], [1.93, 1.76, 1.23], 0.51, undefined, 6)
  m.roll('neck', [0, 0.88, 0], 0.398, 0.23, 'z')
  m.ring('lip', [0, 0.94, 0], 0.4, 0.056, [0, 0, 0])
  m.block('cap', [0, 1.102, 0], [0.96, 0.29, 0.89], 0.112)
  for (let i = -2; i <= 2; i++) m.block('ridge', [i * 0.141, 1.11, 0.44], [0.055, 0.153, 0.036], 0.014)
  m.roll('seal', [0, 0, 0.595], 0.639, 0.059, 'y', 48)
  m.ring('lip', [0, 0, 0.601], 0.644, 0.036)
  for (const side of both) {
    m.egg('glint', [0.625 * side, 0.546, 0.55], [0.113, 0.046, 0.043], [0, 25 * side, 0], 12, 8)
    m.egg('glint', [0.754 * side, 0.404, 0.51], [0.044, 0.044, 0.044], undefined, 10, 7)
    m.egg('glint', [0.787 * side, -0.32, 0.487], [0.047, 0.046, 0.048], undefined, 10, 7)
  }
  return m.code()
}

export const refills = { refill }
