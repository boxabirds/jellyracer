import { courses } from '../game/circuit.ts'
import { cars } from '../game/cars.ts'
import { cleanName, nameError, roomCode, roomId, type Room } from '../net/protocol.ts'

export const recentKey = 'jellyracer.rooms.v1'
export type RecentGame = {
  code: string
  course: number
  roam?: boolean
  tag?: boolean
  mallOnly?: boolean
  factoryOnly?: boolean
  car: number
  name: string
  friends: string[]
  played: number
}

export function parseInvite(input: string) {
  const text = input.normalize('NFKC').trim().toLowerCase()
  if (/^\d{3}[-\s–‑]?\d{3}$/.test(text)) return text.replace(/\D/g, '')
  if (/^[0-9a-f]{32}$/.test(text)) return text
  if (!text.includes('/')) return ''
  try {
    const url = new URL(
      text.includes('://') || text.startsWith('/') ? text : 'https://' + text,
      'https://jellyracer.away.software',
    )
    return roomId(url)
  } catch {
    return ''
  }
}

// Store only the six most recent links on this device. Filter old or
// malformed saves before a link is passed to the WebSocket constructor.
export class RecentGames {
  private storage?: Pick<Storage, 'getItem' | 'setItem'>
  private memory: RecentGame[] = []
  constructor(storage?: Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      this.storage = storage ?? globalThis.localStorage
    } catch {
      // Private browsing can still use the current tab's history.
    }
  }
  list() {
    try {
      const items = JSON.parse(this.storage?.getItem(recentKey) ?? 'null')
      if (Array.isArray(items))
        this.memory = items
          .filter(
            (g): g is RecentGame =>
              g &&
              typeof g.code === 'string' &&
              roomCode.test(g.code) &&
              Number.isInteger(g.course) &&
              courses[g.course] &&
              (g.roam === undefined || g.roam === true) &&
              (g.tag === undefined || g.tag === true) &&
              (g.mallOnly === undefined || (g.tag && g.mallOnly === true)) &&
              (g.factoryOnly === undefined || (g.tag && !g.mallOnly && g.factoryOnly === true)) &&
              Number.isInteger(g.car) &&
              cars[g.car] &&
              typeof g.name === 'string' &&
              (!g.name || !nameError(g.name)) &&
              Array.isArray(g.friends) &&
              g.friends.length <= 3 &&
              g.friends.every((s: unknown) => typeof s === 'string' && !nameError(s)) &&
              Number.isFinite(g.played) &&
              g.played > 0,
          )
          .slice(0, 6)
    } catch {
      // A bad entry cannot block starting a race.
    }
    return this.memory
  }
  private save(items: RecentGame[]) {
    this.memory = items
    try {
      this.storage?.setItem(recentKey, JSON.stringify(items))
    } catch {
      this.storage = undefined
    }
  }
  remember(code: string, room: Room, slot: number, car: number, name: string) {
    const list = this.list()
    const previous = list.find((g) => g.code === code)
    const friends = room.players.flatMap((p, i) => (i !== slot && p?.name ? [p.name] : []))
    const record: RecentGame = {
      code,
      course: room.course,
      ...(room.roam ? { roam: true } : room.tag ? { tag: true } : {}),
      ...(room.mallOnly ? { mallOnly: true } : {}),
      ...(room.factoryOnly ? { factoryOnly: true } : {}),
      car,
      name: nameError(name) ? (previous?.name ?? '') : cleanName(name),
      friends: friends.length ? friends : (previous?.friends ?? []),
      played: Date.now(),
    }
    this.save([record, ...list.filter((g) => g.code !== code)].slice(0, 6))
  }
  remove(code: string) {
    this.save(this.list().filter((g) => g.code !== code))
  }
}
