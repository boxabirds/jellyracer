// Browser fixture for tests that need a specific power on demand. Sample
// the actual bottle positions and run collection before testing the button.
// A separate chassis keeps the photographed car in the intended shot.
export function collectBottles(kinds = [0, 1, 2]) {
  const input = { turn: 0, gas: 0, brake: 0, drift: false }
  for (const kind of kinds) {
    if (game.powers.kit.stock[kind]) continue
    const item = game.powers.items.find((i) => i.kind === kind && game.powers.available(i.id))
    if (!item) throw Error('No bottle of kind ' + kind)
    const probe = new car.constructor(car.spec).place(item.x, item.z, item.heading)
    if (item.deck) {
      const c = new game.circuit.constructor(item.road)
      const { track } = c
      c.place(probe, 0, track.entry - 0.025)
      probe.vx = 16 * track.approach.sin
      probe.vz = -16 * track.approach.cos
      game.drive(probe, input, 0, 1 / 120)
      probe.ride = new probe.ride.constructor(item.s, item.u, 16, track)
      probe.ride.pose(probe)
    }
    if (game.powers.pickup(probe, game.mode === 'roam') !== item) throw Error('Missed power ' + kind)
    game.online?.publish(probe, game.lap, input, true, { take: item.id })
  }
}
