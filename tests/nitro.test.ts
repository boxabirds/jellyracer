import test from 'node:test'
import assert from 'node:assert/strict'
import { Car, neutral, STEP } from '../src/game/physics.ts'
import { Game } from '../src/game/game.ts'
import { cars } from '../src/game/cars.ts'
import { ObstacleField } from '../src/game/collision.ts'
import { Nitro } from '../src/game/nitro.ts'
import { attach } from '../src/game/ride.ts'
import { skyway } from '../src/game/skyway.ts'

test('Reloading during boost or recharge keeps the original tank deadline for every car', () => {
  for (const spec of cars) {
    const car = new Car(spec)
    const tank = new Nitro()
    assert.ok(tank.fire(car))
    const full = tank.readyIn
    const rejoined = new Nitro()
    rejoined.restore(car, full - 1)
    assert.equal(rejoined.remaining, spec.nitro.duration - 1)
    assert.equal(car.nitro, 1)
    assert.ok(!rejoined.fire(car))
    rejoined.restore(car, full - spec.nitro.duration - 3)
    assert.equal(rejoined.cooldown, spec.nitro.recharge - 3)
    assert.equal(car.nitro, 0)
    assert.ok(!rejoined.fire(car))
    rejoined.restore(car, -1)
    assert.ok(rejoined.fire(car))
  }
})

const accelerator = { ...neutral(), gas: 1 }
for (const [index, spec] of cars.entries()) {
  test(spec.name + ' turns 90° on street tyres, with a digital steering input and no handbrake', () => {
    for (const wet of [0, 0.8, 1])
      for (const gas of [0, 1])
        for (const direction of [-1, 1]) {
          const car = new Car(spec).place(0, 0, 0)
          // An actual launch keeps the clutch, wheel speeds and springs loaded.
          for (let i = 0; i < 8 / STEP && car.groundSpeed < 25; i++) car.step(accelerator, wet)
          assert.ok(car.groundSpeed >= 25)
          car.z = -156
          car.x = car.heading = car.yaw = car.vx = 0
          car.vz = -25
          let released = 0
          let slip = 0
          let peakRoll = 0
          for (let i = 0; i < 3 / STEP; i++) {
            if (!released && car.heading * direction >= 1.45) released = i
            car.step({ ...neutral(), gas: released ? 1 : gas, turn: released ? 0 : direction }, wet)
            slip = Math.max(slip, Math.abs(Math.atan2(car.lateral, car.speed)))
            peakRoll = Math.max(peakRoll, Math.abs(car.roll))
            assert.ok(Math.abs(car.height) < 0.05, 'body stays close to the wheels')
            assert.ok(Math.abs(car.rollV) < 1, 'no hidden spin at the travel stop')
            if (released && i - released >= 72) break
          }
          assert.ok(released && released * STEP < 1.8)
          assert.ok(slip < 0.06)
          assert.ok(peakRoll > 0.015 && peakRoll < 0.1, 'visible, bounded roll')
          const [fl, fr, rl, rr] = car.wheelY
          const bank = ((fr - fl) / spec.track[0] + (rr - rl) / spec.track[1]) * 0.25
          assert.ok(Math.abs(car.roll - bank) < 0.012, 'returns to road angle within 0.6 seconds')
          assert.ok(Math.abs(car.height - (fl + fr + rl + rr) / 4) < 0.012)
          assert.ok(Math.abs(car.z + 180) < 8, 'inside the exit street')
          assert.ok(Math.abs(direction * Math.atan2(car.vx, -car.vz) - Math.PI / 2) < 0.06)
        }
  })
  const [multiplier, duration, recharge] = spec.id === 'boba' ? [3, 7.5, 15] : [2, 5, 20]
  test(
    spec.name + ' nitro multiplies speed and distance by ' + multiplier + ' with clutch and wheels live',
    () => {
      const a = new Car(spec).place(0, 0, 0)
      const b = new Car(spec).place(0, 0, 0)
      for (let i = 0; i < 4 / STEP; i++) {
        a.step(accelerator, 0)
        b.step(accelerator, 0)
      }
      const tank = new Nitro()
      assert.ok(tank.fire(b))
      let za = 0,
        zb = 0
      const end = duration / STEP
      for (let i = 1; i <= end; i++) {
        tank.tick(b, STEP)
        a.step(accelerator, 0)
        b.step(accelerator, 0)
        if (i === 60) {
          za = a.z
          zb = b.z
        }
        if (i >= 60 && i <= end - 60) {
          assert.ok(Math.abs(b.groundSpeed / a.groundSpeed - multiplier) < 0.045)
          assert.ok(Math.abs(b.vz / a.vz - multiplier) < 0.045)
          assert.ok(b.rpm < spec.redline * 1.03)
          if (i === end - 60) assert.ok(Math.abs((zb - b.z) / (za - a.z) - multiplier) < 0.04)
        }
      }
      assert.equal(b.nitro, 0)
      assert.equal(tank.cooldown, recharge)
      assert.ok(Math.abs(b.groundSpeed / a.groundSpeed - 1) < 0.025)
      assert.ok(Math.abs(b.spin[0]) > Math.abs(a.spin[0]) * 1.5)
    },
  )
  test(spec.name + ' at boosted top speed cannot skip a thin rail at any impact phase', () => {
    const game = new Game()
    game.select(index)
    game.start(false)
    const rail = { x: 0, z: -86, hw: 5, hd: 0.071, r: 0.071 }
    game.obstacles = new ObstacleField([rail])
    game.crowd.all = []
    const car = game.player
    let hits = 0
    game.onEvent = (event, _, source) => {
      if (event === 'impact' && source === car) hits++
    }
    for (let i = 0; i < 120; i++) {
      hits = 0
      car.place(0, rail.z + spec.half + 0.12 + i / 60, 0)
      car.vz = -(spec.top * multiplier) / 3.6
      game.nitro = new Nitro()
      assert.ok(game.boost())
      car.nitro = 1
      game.nitro.remaining = 3
      for (let n = 0; n < 50; n++) {
        game.tick(neutral())
        assert.ok(rail.z + rail.hd + spec.half + 0.03 - car.z <= 0.462)
        if (hits && car.vz > 0 && car.z > rail.z + spec.half + 0.18) break
      }
      assert.equal(hits, 1)
      assert.ok(car.vz > 0)
    }
  })
}
test('nitro fires exactly once if held at Go, and cancels on early release', () => {
  for (const [index, spec] of cars.entries()) {
    const game = new Game()
    game.select(index)
    const held = { ...neutral(), nitroHeld: true }
    let launches = 0
    game.onEvent = (name) => {
      if (name === 'nitro') launches++
    }
    game.start(true)
    game.tick(held)
    for (let n = 0; n < 4 / STEP; n++) game.tick(neutral())
    assert.equal(launches, 0)
    assert.ok(game.nitro.ready)
    game.start(true)
    while (game.mode === 'countdown') {
      assert.ok(game.nitro.ready)
      game.tick(held)
    }
    assert.equal(launches, 1)
    assert.equal(game.nitro.remaining, spec.nitro.duration)
    for (let i = 0; i < 26 / STEP; i++) game.tick(held)
    assert.equal(launches, 1)
    assert.ok(game.nitro.ready)
    assert.ok(game.boost())
    assert.equal(launches, 2)
  }
})
test('Boba Jet is the slowest unboosted car on both dry and wet streets', () => {
  const game = new Game()
  game.select(-1)
  assert.equal(game.player.spec.id, 'boba')
  assert.equal(game.player.spec.nitro.multiplier, cars[0].nitro.multiplier * 1.5)
  game.select(4)
  assert.equal(game.selected, 0)
  for (const wet of [0, 1]) {
    const runs = cars.map((spec) => {
      const car = new Car(spec).place(0, 0, 0)
      let ticks = 0
      for (let i = 0; i < 40 / STEP; i++) {
        car.step(accelerator, wet)
        if (!ticks && car.speed >= 100 / 3.6) ticks = i + 1
      }
      assert.ok(ticks > 0)
      return { ticks, top: car.speed }
    })
    const jet = runs[3]
    for (const run of runs.slice(0, 3)) {
      assert.ok(jet.ticks > run.ticks && jet.top < run.top)
    }
  }
})
for (const [index, duration, recharge] of [
  [0, 5, 20],
  [3, 7.5, 15],
]) {
  test(
    cars[index].name + ' spends exactly ' + duration + ' seconds, recharges in ' + recharge + ' seconds',
    () => {
      const game = new Game()
      game.select(index)
      const step = (count: number) => {
        for (let i = 0; i < count; i++) game.tick(neutral())
      }
      assert.equal(game.boost(), false)
      game.start(true)
      assert.equal(game.boost(), false)
      step(390)
      assert.ok(game.boost())
      assert.equal(game.boost(), false)
      assert.equal(game.nitro.remaining, duration)
      assert.equal(game.nitro.charge, 1)
      step(duration / STEP / 2)
      game.paused = true
      const left = game.nitro.remaining
      assert.ok(Math.abs(left - duration / 2) < 1e-8)
      assert.ok(Math.abs(game.nitro.charge - 0.5) < 1e-7)
      step(240)
      assert.equal(game.nitro.remaining, left)
      game.paused = false
      step(duration / STEP / 2 - 1)
      assert.ok(game.nitro.remaining > 0)
      step(1)
      assert.equal(game.nitro.remaining, 0)
      assert.equal(game.nitro.cooldown, recharge)
      assert.equal(game.nitro.charge, 0)
      step(recharge / STEP / 2)
      assert.ok(Math.abs(game.nitro.charge - 0.5) < 1e-7)
      game.recover()
      step(recharge / STEP / 2 - 1)
      assert.equal(game.boost(), false)
      step(1)
      assert.ok(game.nitro.ready && game.boost())
      step(45)
      game.recover()
      assert.equal(game.nitro.cooldown, recharge)
      assert.equal(game.player.nitro, 0)
      assert.equal(game.boost(), false)
      game.start(false)
      assert.ok(game.boost())
      game.finish()
      assert.equal(game.boost(), false)
      assert.equal(game.player.nitro, 0)
    },
  )
}
for (const [index, multiplier] of [
  [2, 2],
  [3, 3],
]) {
  test(
    cars[index].name + ' can boost on the aerial circuit but cannot launch a falling or reversing car',
    () => {
      const game = new Game()
      game.select(index)
      game.route(3)
      game.start(false)
      const c = game.player
      c.speed = -5
      assert.equal(game.boost(), false)
      const roll = skyway.sections.find((s) => s.kind === 'roll')!
      const control = new Game()
      control.select(index)
      control.route(3)
      control.start(false)
      const normal = attach(control.player, roll.start + 24, 0, 58)
      const r = attach(c, roll.start + 24, 0, 58)
      assert.equal(game.boost(), true)
      for (let i = 0; i < 60; i++) {
        control.tick(accelerator)
        game.tick(accelerator)
      }
      assert.ok(r.v > 91 && Math.abs(c.groundSpeed / normal.v - multiplier) < 0.025)
      assert.ok(r.s > roll.start + 60 && !r.air)
      game.start(false)
      attach(c, roll.start + 24, 0, 58).leave(c, 'edge')
      assert.equal(game.boost(), false)
    },
  )
}
