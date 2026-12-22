// The highways are surveyed in a common local frame. North, south,
// east and west each have one permanent entrance and one return carriageway.
// Quarter-turns are exact so a grid or joint can lie on a street centreline.
type Vector = { x: number; y: number; z: number }
type Plan = { x: number; z: number }
function approach(direction: string, x: number, z: number, cos: number, sin: number, returnLane = 240) {
  const heading = Math.atan2(sin, cos)
  const point = (u: number, v: number) => ({ x: x + cos * u - sin * v, z: z + sin * u + cos * v })
  return {
    direction,
    x,
    z,
    cos,
    sin,
    heading,
    returnLane,
    point,
    axis: (a: Vector) => ({ x: cos * a.x - sin * a.z, y: a.y, z: sin * a.x + cos * a.z }),
    toLocal: (p: Plan) => ({ x: (p.x - x) * cos + (p.z - z) * sin, z: (p.z - z) * cos - (p.x - x) * sin }),
    entry: { ...point(0, -348), heading },
    exit: { ...point(returnLane, -348), heading: heading + Math.PI },
  }
}
export const approaches = {
  railroad: approach('Southwest', -22, 420, 0, -1, 120),
  candy: approach('Southeast', 22, 420, 0, 1, -120),
  tower: approach('North', 0, 0, 1, 0),
  skyline: approach('South', 0, 0, -1, 0),
  country: approach('West', 60, 180, 0, -1),
  alpine: approach('East', -60, -60, 0, 1),
}
