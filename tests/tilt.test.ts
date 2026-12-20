import test from 'node:test'
import assert from 'node:assert/strict'
import { bankFromGravity, bankFromAngles, steeringFromBank } from '../src/ui/tilt.ts'
test('accelerometer steering turns toward the lowered edge in each orientation and sign convention', () => {
  for (const angle of [0, 90, -90, 180, 270]) {
    const change = (angle * Math.PI) / 180
    for (const tilt of [23, -21, 0]) {
      const side = -Math.sin((tilt * Math.PI) / 180)
      const up = Math.cos((tilt * Math.PI) / 180) * Math.cos(0.4)
      for (const gravity of [-9.81, 9.81]) {
        const x = (Math.cos(change) * side + Math.sin(change) * up) * gravity
        const y = (-Math.sin(change) * side + Math.cos(change) * up) * gravity
        const z = Math.sin(0.4) * Math.cos((tilt * Math.PI) / 180) * gravity
        const measured = bankFromGravity(x, y, z, angle)!
        assert.ok(Math.abs(measured - tilt) < 1e-6)
      }
    }
  }
  assert.equal(bankFromGravity(0, 0, 0, 0), undefined)
  assert.equal(bankFromGravity(NaN, 0, 0, 90), undefined)
})
test('beta and gamma orientation fallback, steering dead zone and full lock', () => {
  assert.ok(Math.abs(bankFromAngles(0, 18, 0) - 18) < 1e-6)
  assert.ok(Math.abs(bankFromAngles(18, 0, 90) - 18) < 1e-6)
  assert.ok(Math.abs(bankFromAngles(18, 0, -90) + 18) < 1e-6)
  assert.equal(steeringFromBank(1.9), 0)
  assert.equal(steeringFromBank(-40), -1)
  assert.ok(steeringFromBank(16) > 0.5 && steeringFromBank(16) < 0.65)
})
