import assert from 'node:assert/strict'
import test from 'node:test'
import { cars } from '../src/game/cars.ts'
import { Car, STEP, neutral } from '../src/game/physics.ts'
import { attach } from '../src/game/ride.ts'
import { railroadTrack } from '../src/game/skyway.ts'
import { cone, icePoint, inBlast, iceDuration, thawProtection } from '../src/game/ice.ts'
import { PowerField } from '../src/game/powers.ts'
import { Game } from '../src/game/game.ts'
const street = (x = 0, z = 0) => new Car(cars[0]).place(x, z, 0)

test('Ice Blast measures 100 metres from the nose and excludes cars behind, beside or above it', () => {
  const car = street()
  const a = cone(icePoint(car), car.spec.half)
  const hits = (x: number, z: number, y = 0) => inBlast(a, { x, z: z + a.z, heading: 0, y })
  assert.ok(hits(0, -100) && hits(25, -42))
  assert.ok(!hits(0, -100.01) && !hits(0, 1) && !hits(17, -5) && !hits(0, -16, 49))
  const lead = street()
  attach(car, 10, 0, 43, railroadTrack)
  attach(lead, 90, 2, 46, railroadTrack)
  const deck = cone(icePoint(car), car.spec.half)
  assert.ok(inBlast(deck, icePoint(lead)))
  assert.ok(!inBlast(deck, { ...icePoint(lead), road: 5 }))
})
test('A collected blast hardens multiple opponents and neutralises only oil in front', () => {
  const g = new Game()
  g.route(1)
  g.start(true)
  g.mode = 'race'
  const field = g.powers
  const car = g.player
  assert.equal(g.usePower(3), false)
  const item = field.items.find((i) => i.kind === 3)!
  car.place(item.x, item.z, item.heading)
  assert.equal(field.pickup(car, false)?.kind, 3)
  car.place(0, 0, 0)
  const [a, b, c] = g.drivers.filter((x) => x !== car)
  a.place(0, -33, 0)
  b.place(3, -78, 0)
  c.place(1, -144, 0)
  field.apply(a, 1)
  field.apply(c, 1)
  a.glue = 5
  assert.equal(g.usePower(3), true)
  assert.equal(field.kit.stock[3], 0)
  assert.deepEqual([a.frozen, b.frozen, car.frozen, c.frozen], [iceDuration, iceDuration, 0, 0])
  assert.ok(a.gel.rigid && !a.glued && a.gripScale < 0.12)
  a.gel.hit(1, 0, 1, 0, 21)
  assert.ok(!a.gel.velocity.some(Boolean))
  assert.deepEqual(
    field.slicks.map((p) => !!p.frozen),
    [true, false],
  )
  const patch = field.slicks[0]
  car.place(patch.x, patch.z, 0)
  for (let i = 0; i < iceDuration / STEP; i++) field.tick(g.drivers, STEP, car)
  assert.equal(car.oil, 0)
  assert.ok(!a.frozen && a.glued && !a.gel.rigid)
  field.blast(car, g.drivers)
  assert.equal(b.frozen, 0)
  for (let i = 0; i < thawProtection / STEP; i++) field.tick(g.drivers, STEP, car)
  field.blast(car, g.drivers)
  assert.equal(b.frozen, iceDuration)
})
test('A frozen player coasts on the road and cannot steer, fire or ignite nitro until thaw', () => {
  const g = new Game()
  g.start(true)
  g.mode = 'race'
  const car = g.player
  car.place(0, -45, 0)
  car.vz = -32
  const field = new PowerField()
  field.blast(street(), [car])
  field.kit.stock[0] = 1
  assert.ok(!field.canUse(car, 0) && !g.boost())
  for (let i = 0; i < 120; i++) car.step({ ...neutral(), gas: 1, turn: 1 }, 0, STEP)
  assert.ok(Math.abs(car.x) < 0.3 && car.z < -64 && car.speed < 27)
})
