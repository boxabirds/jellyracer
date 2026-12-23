// This routine can also run inside page.evaluate. Its only actions are
// normal driving inputs, firing the player's tank and spending earned glue.
// Start from the same grid and use the same comparison driver at every level.
export function paceDriver(pace, game = window.game) {
  const { player: car, circuit, lap } = game
  const pilot = new game.pilot.constructor(circuit)
  const idle = { gas: 0, brake: 0, turn: 0, drift: false }
  const plan = { line: 0, straight: 0, braking: 0, evading: false }
  const drive = () => {
    if (game.mode !== 'race') return idle
    const corner = circuit.corners[lap.next]
    const remaining = corner ? corner.s - lap.s : Infinity
    if (
      game.powers.kit.stock[0] &&
      !car.glued &&
      !car.oil &&
      (car.ride ? Math.abs(car.ride.point.sideBend) > 0.016 : remaining > 6 && remaining < 104)
    )
      game.usePower(0)
    if (
      game.nitro.ready &&
      !car.ride &&
      !car.oil &&
      remaining > 155 &&
      (game.timer < 0.1 || (car.speed > 15 && car.speed < 36 && Math.abs(car.yaw) < 0.28))
    )
      game.boost()
    let closest = null,
      dist = Infinity
    for (const { car: other } of game.opponents) {
      const d = Math.hypot(other.x - car.x, other.z - car.z, other.elevation - car.elevation)
      if (d < dist) {
        closest = other
        dist = d
      }
    }
    if (circuit.track?.fork?.rail) {
      plan.outside = false
      plan.railTime = game.railTime
    }
    plan.straight = Math.max(40, pace * 34.32) * Math.min(1.86, car.driveRatio)
    plan.braking = Math.min(11, 6.4 + 2.18 * pace) * Math.min(2.15, car.driveRatio)
    const target = car.ride ? Math.min(1.04, 0.76 + pace * 0.14) : pace
    return pilot.drive(car, closest, game.weather.water, target, 1 / 120, plan)
  }
  if (typeof window !== 'undefined') window.driveLap = drive
  else return drive
}
