import test from 'node:test'
import assert from 'node:assert/strict'
import { RaceOrder } from '../worker/src/order.ts'

test('a one metre lead stays stable at speed with staggered updates and unequal network delays', () => {
  const rank = new RaceOrder()
  const events = []
  // 60 m/s. A 25 ms stagger is already larger than the gap between cars.
  for (let i = 0; i < 100; i++) {
    for (const slot of [0, 1]) {
      const t = 1000 + i * 50 + slot * 25
      const delay = (slot === 1 ? 96 : 20) + (i % 9)
      events.push({ slot, t, now: t + delay, distance: 0.06 * t + slot })
    }
  }
  let leader = 0,
    changes = 0
  for (const e of events.sort((a, b) => a.now - b.now)) {
    const next = rank.update(e.slot, 1, e.distance, e.now, e.t, [leader, 1 - leader])[0]
    if (next !== leader) changes++
    leader = next
  }
  assert.equal(leader, 1)
  assert.equal(changes, 1)
})

test('order survives ties, passes in both directions and a car that stops sending poses', () => {
  const rank = new RaceOrder()
  let leader = 0
  const drive = (slot: number, at: number, distance: number, gate = 0) => {
    leader = rank.update(slot, gate, distance, at + 15, at, [leader, 1 - leader])[0]
  }
  drive(0, 1000, 19.86)
  drive(1, 1000, 20)
  assert.equal(leader, 0)
  drive(1, 1050, 21.3)
  drive(0, 1050, 20.5)
  assert.equal(leader, 1)
  drive(0, 1100, 22.1)
  drive(1, 1100, 22)
  assert.equal(leader, 1)
  drive(0, 1150, 24.5)
  drive(1, 1150, 22.6)
  assert.equal(leader, 0)
  drive(1, 1450, 31)
  assert.equal(leader, 1)
  drive(0, 1450, 28, 1)
  assert.equal(leader, 0)
})

test('a recovery cannot move a car backwards before its actual reset time', () => {
  const rank = new RaceOrder()
  rank.update(0, 2, 420, 1000, 1000, [0, 1])[0]
  rank.update(1, 2, 415, 1000, 1000, [0, 1])[0]
  rank.update(0, 2, 350, 1050, 1050, [0, 1])[0]
  assert.equal(rank.update(1, 2, 416, 1060, 1030, [0, 1])[0], 0)
  assert.equal(rank.update(1, 2, 417, 1080, 1050, [0, 1])[0], 1)
})

test('missing, outlying and adjusted clocks do not freeze the race order', () => {
  const rank = new RaceOrder()
  rank.update(0, 0, 2, 1000, Infinity, [0, 1])[0]
  rank.update(1, 0, 3, 1000, -1e8, [0, 1])[0]
  rank.update(1, 0, 4, 1050, 1050, [0, 1])[0]
  assert.equal(rank.update(0, 0, 3, 1050, 1e8, [0, 1])[0], 1)
  rank.update(0, 0, 5, 1075, 1030, [1, 0])[0]
  assert.equal(rank.update(1, 0, 4.5, 1080, 1050, [1, 0])[0], 0)
  assert.equal(rank.update(1, 0, 18, 1450, NaN, [0, 1])[0], 1)
})
