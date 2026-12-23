import * as T from 'three/webgpu'
import { onTrack, quay, skyway, towerTrack } from '../game/skyway.ts'
import { islands } from '../game/harbour.ts'
import { arcade } from '../game/mall.ts'

export const streetHeight = 0.11
export const tubeSection = { width: 11.31, height: 10.83, spring: 0.527, segments: 28 }

// Find the two actual intersections of the banked tube with the pavement.
// The island is drawn in the southbound approach's rotated coordinates.
// A hole following the arch keeps the street right up to the lining
// without ever having to hide a plane as a driver crosses a trigger.
export function novaPaving() {
  const { west, east, north, south } = islands.nova
  const base = new T.Shape()
  base.moveTo(-east, north)
  base.lineTo(-west, north)
  base.lineTo(-west, south)
  base.lineTo(-east, south)
  base.closePath()
  const { width, height, spring, segments } = tubeSection
  for (const section of skyway.sections) {
    if (section.name !== 'Subway dive' && section.name !== 'Daybreak') continue
    const down = section.name === 'Subway dive'
    const contour: T.Vector2[] = []
    function cut(lateral: number, offset: number) {
      let a = section.start,
        b = section.end
      for (let i = 0; i < 20; i++) {
        const s = (a + b) / 2
        const above = onTrack(skyway.at(s), lateral, offset).y > streetHeight
        if (above === down) a = s
        else b = s
      }
      const pt = skyway.approach.toLocal(onTrack(skyway.at((a + b) / 2), lateral, offset))
      contour.push(new T.Vector2(pt.x, -pt.z))
    }
    // The ends overlap the chamfered underside of the ribbon.
    cut(-width, -0.9)
    for (let j = 0; j <= segments; j++) {
      const a = (j / segments - 0.5) * Math.PI
      cut(width * Math.sin(a), spring + height * Math.cos(a))
    }
    cut(width, -0.9)
    base.holes.push(new T.Path(contour))
  }
  return new T.ShapeGeometry(base).rotateX(-Math.PI / 2)
}

// The quay is still driveable across the tunnel. South of it the street
// surface follows the ramp, with no flat road left above the vehicle.
export function spireBoulevard() {
  const { x, half, archZ, portalZ, endZ } = quay
  const vertices: number[] = []
  function strip(l: number, r: number, a: number, b: number, ya = 0, yb = 0) {
    vertices.push(l, ya, a, l, yb, b, r, ya, a, r, ya, a, l, yb, b, r, yb, b)
  }
  // The islands have their own road and tunnel cuts. Keep the water
  // behind the quay clear of the shafts even for a wide photo camera.
  const { spire, nova } = islands
  strip(-1200, spire.west, -1200, spire.south)
  strip(spire.east, 1200, -1200, spire.south)
  strip(arcade.left, arcade.right, arcade.back, spire.south)
  strip(-1200, 1200, spire.south, portalZ)
  strip(-1200, x - half, portalZ, endZ)
  strip(x + half, 1200, portalZ, endZ)
  strip(-1200, 2110, endZ, nova.north)
  strip(-1200, nova.west, nova.north, nova.south)
  strip(nova.east, 2110, nova.north, nova.south)
  strip(-1200, 2110, nova.south, 2460)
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
