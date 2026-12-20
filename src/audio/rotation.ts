// Draw every song once per shuffle, including when the player skips songs.
// Peeking allows the next file to buffer without changing the order.
export class Rotation<T> {
  private songs: readonly T[]
  private draw: () => number
  private queue: T[] = []
  private last?: T
  constructor(songs: readonly T[], draw = Math.random) {
    this.songs = songs
    this.draw = draw
  }
  peek() {
    if (!this.queue.length) {
      this.queue = [...this.songs]
      for (let i = this.queue.length - 1; i > 0; i--) {
        const j = Math.floor(this.draw() * (i + 1))
        ;[this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]]
      }
      const end = this.queue.length - 1
      if (end > 0 && this.queue[end] === this.last) {
        const j = Math.floor(this.draw() * end)
        ;[this.queue[end], this.queue[j]] = [this.queue[j], this.queue[end]]
      }
    }
    return this.queue.at(-1)
  }
  next() {
    this.peek()
    this.last = this.queue.pop()
    return this.last
  }
}
