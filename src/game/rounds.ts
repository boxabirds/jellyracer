export const MAX_ROUNDS = 10

export function validRounds(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= MAX_ROUNDS
}

// Avoid class instances here. The same scorecard runs locally against Mochi
// and survives Durable Object hibernation in each WebSocket attachment.
export type Series = {
  total: number
  round: number
  points: number[]
  best: number[]
  order: number[]
}

export function newSeries(total: number | undefined, seats: number): Series | undefined {
  if (!validRounds(total) || total === 1) return
  return { total, round: 1, points: Array(seats).fill(0), best: Array(seats).fill(0), order: [] }
}

export function hasNextRound(series?: Series) {
  return !!series && series.round < series.total
}

export function roundPoints(finish: number[], slot: number, retired: number[] = []) {
  const position = finish.indexOf(slot)
  return position < 0 || retired.includes(slot) ? 0 : finish.length - 1 - position
}

// One point for each rival behind you at the flag. Retired drivers score
// zero. A win by retirement has no completed lap to use as a tiebreaker.
export function scoreRound(series: Series, finish: number[], time: number, retired: number[] = []) {
  const winner = finish[0]
  for (const slot of finish) series.points[slot] += roundPoints(finish, slot, retired)
  const ms = Math.floor(time * 1000)
  if (ms > 0) series.best[winner] = Math.min(series.best[winner] || ms, ms)
  // Stable sort preserves this round's finishing order if both keys tie.
  series.order = finish
    .slice()
    .sort(
      (a, b) =>
        series.points[b] - series.points[a] ||
        (series.best[a] || Number.MAX_SAFE_INTEGER) - (series.best[b] || Number.MAX_SAFE_INTEGER),
    )
}
