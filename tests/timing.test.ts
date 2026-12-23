import test from 'node:test'
import assert from 'node:assert/strict'
import { Circuit } from '../src/game/circuit.ts'
import { raceDistance, RaceTiming } from '../src/game/timing.ts'

test('Finish margins use the winning car’s measured pace, including stops and a partial last interval', () => {
  const timing = new RaceTiming()
  timing.record(1, 20, 1)
  timing.record(1, 42, 4)
  timing.record(1, 42, 6)
  timing.record(1, 50, 7)
  const gaps = timing.atFlag(1, 53, 7.5, [10, 53, 51.5, 0])
  assert.deepEqual(gaps, [
    { seconds: 7, metres: 43 },
    { seconds: 0, metres: 0 },
    { seconds: 0.25, metres: 1.5 },
    { seconds: 7.5, metres: 53 },
  ])
  timing.record(0, 53, 9)
  assert.equal(gaps[0].metres, 43)
})

test('A recovery does not erase a split and a trailing driver can be multiple laps behind', () => {
  const timing = new RaceTiming()
  timing.record(0, 75, 5)
  timing.record(0, 45, 7)
  timing.record(0, 90, 9)
  const circuit = new Circuit(8)
  const gates = circuit.gates.length
  const position = raceDistance(circuit, 0, 60)
  assert.equal(raceDistance(circuit, gates * 2, 60), 2 * circuit.length + 60)
  assert.equal(raceDistance(circuit, gates + 2, 0), circuit.length + circuit.gates[1].s)
  assert.equal(raceDistance(circuit, 0, circuit.length), circuit.gates[0].s)
  const finish = 5 * circuit.length
  const gaps = timing.atFlag(0, finish, 620, [finish, position])
  assert.deepEqual(gaps[1], { seconds: 616, metres: finish - 60 })
})
