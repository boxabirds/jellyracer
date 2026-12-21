export const MAX_ROUNDS = 10

export function validRounds(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= MAX_ROUNDS
}

// Gate numbers in the room count up for the whole race. Physics and route
// guidance use the local gate on the current circuit traversal.
export function lapIndex(passed: number, gateCount: number, rounds: number) {
  return Math.min(Math.floor(passed / gateCount), rounds - 1)
}
