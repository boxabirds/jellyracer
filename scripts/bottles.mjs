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
      const previous = game.aiLap.next
      game.aiLap.next = 1
      probe.place(0, -348.4, 0)
      probe.vz = -16
      game.drive(probe, input, 0, 1 / 120)
      game.aiLap.next = previous
      probe.ride = new probe.ride.constructor(item.s, item.u, 16, game.circuit.track)
      probe.ride.pose(probe)
    }
    if (game.powers.pickup(probe, game.mode === 'roam') !== item) throw Error('Missed power ' + kind)
    game.online?.publish(probe, game.lap, input, true, { take: item.id })
  }
}
