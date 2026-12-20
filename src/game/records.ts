import { courses } from './circuit.ts'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
type Result = { time: number; splits: number[]; medal: number }
const key = 'jellyracer.v1.record.'
function validSplits(id: number, splits: unknown): splits is number[] {
  return (
    Array.isArray(splits) &&
    splits.length === courses[id].corners.length + 1 &&
    splits.every((t, i) => Number.isFinite(t) && t > (i ? splits[i - 1] : 0))
  )
}

// Each time comparison uses the splits from a single completed run. Beating a
// faster opponent can earn a new trophy even without a new personal best.
export class Records {
  list: Result[] = courses.map(() => ({ time: Infinity, splits: [], medal: -1 }))
  private storage?: StorageLike
  constructor(storage?: StorageLike) {
    try {
      this.storage = storage ?? globalThis.localStorage
    } catch {
      return
    }
    for (let i = 0; i < this.list.length; i++) {
      try {
        const value = this.storage?.getItem(key + i)
        if (value) {
          const data = JSON.parse(value)
          if (Number.isFinite(data.time) && data.time > 0) this.list[i].time = data.time
          if (Number.isInteger(data.medal) && data.medal >= 0 && data.medal < 3)
            this.list[i].medal = data.medal
          if (validSplits(i, data.splits) && data.splits.at(-1) === data.time)
            this.list[i].splits = data.splits
        } else {
          const previous = Number(this.storage?.getItem('jellyracer.v1.best.' + i))
          if (Number.isFinite(previous) && previous > 0) this.list[i].time = previous
        }
      } catch {
        /* Corrupt data for one course must not hide the others. */
      }
    }
  }
  next(after = -1) {
    for (let step = 1; step <= this.list.length; step++) {
      const id = (after + step) % this.list.length
      if (this.list[id].medal < 0) return id
    }
    return -1
  }
  finish(id: number, splits: number[], medal: number) {
    const run = this.list[id]
    if (!run || !validSplits(id, splits) || !Number.isInteger(medal) || medal < -1 || medal > 2) return false
    const time = splits.at(-1)!
    const improved = time < run.time
    if (improved) {
      run.splits = splits.slice()
      run.time = time
    }
    run.medal = Math.max(run.medal, medal)
    try {
      this.storage?.setItem(key + id, JSON.stringify(run))
    } catch {
      /* The result stays available this session. */
    }
    return improved
  }
}
