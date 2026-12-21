import * as T from 'three/webgpu'
import { quay, towerTrack } from '../game/skyway.ts'

// The quay is still driveable across the tunnel. South of it the street
// surface follows the ramp, with no flat road left above the vehicle.
export function spireBoulevard() {
  const { x, half, archZ, portalZ, endZ } = quay
  const vertices: number[] = []
  function strip(l: number, r: number, a: number, b: number, ya = 0, yb = 0) {
    vertices.push(l, ya, a, l, yb, b, r, ya, a, r, ya, a, l, yb, b, r, yb, b)
  }
  strip(-1200, 1200, -1200, portalZ)
  strip(-1200, x - half, portalZ, endZ)
  strip(x + half, 1200, portalZ, endZ)
  strip(-1200, 1200, endZ, 1200)
  // Continue the reflective bay under both the factory and the wrap.
  strip(-1200, 2110, 1200, 2460)
  strip(1200, 2110, endZ, 1200)
  // Extend below the crossing to close both gutters between the
  // chamfered deck and the concrete retaining walls.
  const start = archZ - 12
  const spans = Math.ceil(endZ - start)
  let prevZ = start
  let y = towerTrack.at(towerTrack.returnStation(start)).pos.y
  for (let i = 1; i <= spans; i++) {
    const z = start + ((endZ - start) * i) / spans
    const next = i === spans ? 0 : towerTrack.at(towerTrack.returnStation(z)).pos.y
    strip(x - half, x + half, prevZ, z, y, next)
    prevZ = z
    y = next
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.computeVertexNormals()
  return geo
}
