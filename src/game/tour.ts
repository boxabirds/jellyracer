import { wallDistance, type ObstacleField } from './collision.ts'
import { lanesX, lanesZ } from './map.ts'
import { distance, type XZ } from './math.ts'
import { cornerRadius, type Circuit } from './circuit.ts'
import { plazas } from './places.ts'

export const stops = [
  { name: 'Central Line', x: -2.18, z: -60 },
  { name: 'Sakura Garden', x: -33.4, z: -120 },
  { name: 'Mint Station', x: -180, z: -300 },
  { name: 'Lantern Square', x: -273.4, z: 0 },
  { name: 'Sugar Plaza', x: 33.4, z: 360 },
  { name: 'Sugar Pier', x: 120, z: 420 },
  { name: 'Peach Circuit', x: 180, z: 146.6 },
  { name: 'Jelly Bay', x: 360, z: -142 },
]

const junctions: XZ[] = lanesX.flatMap((x) => lanesZ.map((z) => ({ x, z })))
const nodes: XZ[] = [...stops, ...junctions]
for (const { x, z } of plazas) {
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    nodes.push({ x: x + dx * 60, z: z + dz * 60 }, { x: x + dx * 27, z: z + dz * 27 })
  }
}
function clear(a: XZ, b: XZ, d: number, padding: number, field?: ObstacleField) {
  if (d < 0.01) return true
  const dx = (b.x - a.x) / d,
    dz = (b.z - a.z) / d
  if (wallDistance(a.x, a.z, dx, dz, d, padding) < d) return false
  if (field)
    for (let s = 0; s < d; s += 1.2) {
      if (!field.clear(a.x + s * dx, a.z + s * dz, padding)) return false
    }
  return true
}
function graph(field?: ObstacleField) {
  const edges = nodes.map((a) =>
    nodes.flatMap((b, i) => {
      const d = distance(a, b)
      return d > 0.01 && d <= 158 && clear(a, b, d, 2.25, field) ? [{ i, d }] : []
    }),
  )
  // The extra destination is the junction before the grid. It gives a
  // companion returning from a side street a clear run onto the circuit.
  const home = nodes.findIndex((p) => p.x === 0 && p.z === 60)
  return { field, edges, routes: [...stops.map((_, id) => fromStop(id, edges)), fromStop(home, edges)] }
}

// Shortest routes back to each destination are computed once. While driving,
// only the first connection from the car to a visible node has to change.
function fromStop(id: number | XZ, edges: { i: number; d: number }[][], field?: ObstacleField) {
  const cost = nodes.map(() => Infinity)
  const next = nodes.map(() => -1)
  const pending = new Set<number>()
  if (typeof id === 'number') {
    pending.add(id)
    cost[id] = 0
  } else {
    // A gate approach is a temporary destination between graph nodes.
    // Seed the shortest-path search from every visible junction.
    for (let i = 0; i < nodes.length; i++) {
      const d = distance(id, nodes[i])
      if (d > 158 || !clear(id, nodes[i], d, 2.05, field)) continue
      cost[i] = d
      pending.add(i)
    }
  }
  while (pending.size) {
    let best = -1
    for (const i of pending) if (best === -1 || cost[i] < cost[best]) best = i
    pending.delete(best)
    for (const step of edges[best]) {
      const score = cost[best] + step.d
      if (score >= cost[step.i]) continue
      cost[step.i] = score
      next[step.i] = best
      pending.add(step.i)
    }
  }
  return { cost, next }
}
const basic = graph()

export function routeTo(start: XZ, id: number, map = basic, wide = false) {
  return connect(start, map.routes[id], map, wide ? [4.6, 2.65, 1.67, 0.86] : [1.67, 0.86])
}

function connect(
  start: XZ,
  { cost, next }: ReturnType<typeof fromStop>,
  map: typeof basic,
  margins: number[],
  destination?: XZ,
) {
  let best = -1,
    total = Infinity
  for (const padding of margins) {
    if (destination && clear(start, destination, distance(start, destination), padding, map.field))
      return [{ x: start.x, z: start.z }, destination]
    for (let i = 0; i < nodes.length; i++) {
      const d = distance(start, nodes[i]),
        trial = d + cost[i]
      if (d > 185 || trial >= total || !clear(start, nodes[i], d, padding, map.field)) continue
      total = trial
      best = i
    }
    if (best !== -1) break
  }
  const points: XZ[] = [{ x: start.x, z: start.z }]
  for (let i = best; i !== -1; i = next[i]) points.push(nodes[i])
  if (destination && best !== -1 && distance(points.at(-1)!, destination) > 0.1) points.push(destination)
  return points
}

export class Tour {
  found = new Set<number>()
  target = -1
  course = -1
  destination?: XZ & { name: string }
  private plan?: (from: XZ) => XZ[]
  // Send drivers to the correct side of a one-way bridge. Leaving a
  // turn right at its foot would make the ramp impossible to line up.
  driveTo(course: number, circuit: Circuit) {
    this.pick(-1)
    this.course = course
    // The three street races share a start. Use their first turn so
    // setting directions at the garage doesn't count as an arrival.
    const street = !circuit.track && !circuit.mall
    const station = circuit.track?.entry ?? (circuit.mall ? 113 : circuit.gates[0].s)
    const goal = circuit.sample(station)
    const { heading } = goal
    const lead = street ? cornerRadius : 36
    const before = { x: goal.x - lead * Math.sin(heading), z: goal.z + lead * Math.cos(heading) }
    const destination = (this.destination = { x: goal.x, z: goal.z, name: circuit.name })
    const path = this.approach(before)
    this.plan = (from) => {
      const x = from.x - goal.x,
        z = from.z - goal.z
      const straight =
        Math.abs(x * Math.cos(heading) + z * Math.sin(heading)) < 7.8 &&
        x * Math.sin(heading) - z * Math.cos(heading) < 0
      if (straight && this.clear(from, destination, 1.4)) return [from, destination]
      const points = path(from)
      if (points.length > 1) points.push(destination)
      if (points.length === 3 && distance(points[1], from) < 5) points.splice(1, 1)
      return points
    }
  }
  path: XZ[] = []
  private updated = -1
  private map = basic
  bind(field: ObstacleField) {
    this.map = graph(field)
  }
  route(start: XZ, id: number, wide = false) {
    return routeTo(start, id, this.map, wide)
  }
  approach(destination: XZ) {
    const map = this.map
    const plan = fromStop(destination, map.edges, map.field)
    return (start: XZ) => connect(start, plan, map, [2.5, 1.68, 0.86, 0.21], destination)
  }
  clear(a: XZ, b: XZ, padding = 1.68) {
    return (
      clear(a, b, distance(a, b), padding, this.map.field) &&
      (!this.map.field || this.map.field.clear(b.x, b.z, padding))
    )
  }
  get complete() {
    return this.found.size === stops.length
  }
  pick(id: number) {
    this.course = -1
    this.destination = undefined
    this.plan = undefined
    this.target = this.found.has(id) || this.target === id ? -1 : id
    this.path = []
    this.updated = -1
  }
  reset() {
    this.found.clear()
    this.pick(-1)
  }
  tick(position: XZ, time: number) {
    if (this.destination && distance(position, this.destination) < 9.4) this.pick(-1)
    if ((this.target >= 0 || this.plan) && (time - this.updated > 0.199 || time < this.updated)) {
      this.path = this.plan?.(position) ?? this.route(position, this.target)
      this.updated = time
    }
    for (let i = 0; i < stops.length; i++) {
      if (!this.found.has(i) && distance(stops[i], position) < 3.47) {
        this.found.add(i)
        if (this.target === i) this.pick(-1)
        return i
      }
    }
    return -1
  }
}
