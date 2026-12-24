import type { Topple } from '../game/works.ts'
import type { TagState } from '../game/tag.ts'
import type { Gap } from '../game/timing.ts'
import type { Loadout, Power } from '../game/pickups.ts'

export type Driver = { name: string; car: number; ready: boolean }
export const MAX_DRIVERS = 4
// If every connection disappears, keep the match through a network change
// or Worker restart, then let the same code open a fresh lobby.
export const reconnectWindowMs = 5 * 60 * 1000
export const gridLanes = [-2.18, 2.18, -6.54, 6.54]
export const driverColors = ['#ff5897', '#42e4ff', '#ffc941', '#ac91ff']
export type Rules = {
  course: number
  weather: number
  lighting: number
  pace: number
  rounds?: number
  roam?: boolean
  tag?: boolean
  mallOnly?: boolean
  factoryOnly?: boolean
}
export type Room = Rules & {
  players: (Driver | null)[]
  minimum?: number
  host?: number
  order?: number[]
  gaps?: Gap[]
  retired?: number[]
  start: number
  leader?: number
  winner: number
  noFinish?: boolean
  chase?: TagState
  topples?: Topple[]
  offTrack?: number
  time: number
  gates: number[]
}
export const raceEnded = (room: Room) =>
  room.winner >= 0 || room.noFinish === true || !!(room.tag && room.time > 0)
type StreetPose = [
  x: number,
  z: number,
  heading: number,
  vx: number,
  vz: number,
  yaw: number,
  rpm: number,
  gear: number,
  gas: number,
  brake: number,
  steer: number,
  drift: number,
  gate: number,
  progress: number,
]
// A street packet is unchanged. On the elevated circuit both clients use
// the same track frame so we only have to send local angles and offsets.
type DeckPose = [
  ...StreetPose,
  station: number,
  offset: number,
  speed: number,
  lateral: number,
  elevation: number,
  trackYaw: number,
  roll: number,
  pitch: number,
  vertical: number,
  // 0 deck, 1 stunt jump, 2 fall or train strike, 3 outer fork,
  // 4/5 crest jump on inner/outer road, 6/7 railway edge fall on inner/outer road.
  mode: number,
]
// Detours and free-roam drives name the road explicitly. Drivers can follow different routes.
export type SkyPose = DeckPose | [...DeckPose, detourCourse: number]
export type Pose = StreetPose | SkyPose
export type FactoryPose = [height: number, coating: number, dye: number]
type PoseUpdate = {
  type: 'pose'
  plant?: FactoryPose
  now: number
  start: number
  pose: Pose
  slot?: number
  nitro?: number
}
// Older browsers can still read the deployment pose during a rolling release.
export type PowerUpdate = PoseUpdate & { slot: number; kind: Power; targets?: number[] }
export type Inventory = Loadout & { refills?: Record<number, number> }
// Sent only to the driver who presents the matching private ticket.
export type Recovery = { pose?: Pose; nitroReadyAt?: number; kit: Inventory; splits: number[]; ack: number }
export type Update =
  | PowerUpdate
  | { type: 'state'; slot: number; room: Room; now: number; ticket?: string; recovery?: Recovery }
  | { type: 'ack'; start: number; seq: number }
  | { type: 'error'; reason: string }
  | { type: 'pong'; now: number; sent: number }
  | PoseUpdate

// Use an unbroken six-digit key on the wire, including leading zeros.
// Earlier links used the original 32-digit query and short preview paths.
export const roomCode = /^(?:(?!assets|models)[a-z0-9]{6}|[0-9a-f]{32})$/i
export function displayCode(code: string) {
  return code.replace(/^(\d{3})(\d{1,3})$/, '$1-$2')
}
export function roomPath(path: string) {
  const id = /^\/(\d{3}-\d{3}|[a-z0-9]{6})\/?$/i.exec(path)?.[1].toLowerCase().replace('-', '')
  return id && roomCode.test(id) ? id : ''
}
export function roomId(url: URL) {
  const old = url.searchParams
    .get('room')
    ?.toLowerCase()
    .replace(/^(\d{3})-(\d{3})$/, '$1$2')
  return roomPath(url.pathname) || (old && roomCode.test(old) ? old : '')
}
export function inviteURL(origin: string, id: string) {
  return new URL(id.length === 6 ? '/' + id : '/?room=' + id, origin)
}
export function newCode() {
  const n = new Uint32Array(1)
  do crypto.getRandomValues(n)
  while (n[0] >= 4294000000)
  return String(n[0] % 1000000).padStart(6, '0')
}
export const occupied = (room: Room) => room.players.flatMap((p, i) => (p ? [i] : []))
export const racingSlots = (room: Room) =>
  occupied(room).filter((i) => !room.retired?.includes(i) && (!room.roam || room.players[i]!.ready))
export const cleanName = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ')

export function nameError(value: string) {
  const name = cleanName(value)
  if (Array.from(name).length < 1 || Array.from(name).length > 16)
    return 'Choose a name with 1–16 characters.'
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'-]*$/u.test(name))
    return 'Start with a letter or number. Use letters, numbers, spaces or simple punctuation.'
  const substitutions: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't' }
  const simple = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[013457]/g, (d) => substitutions[d])
    .replace(/\p{M}/gu, '')
  const joined = simple.replace(/[^a-z]/g, '')
  const strong =
    /f+u+c+k+|s+h+i+t+|b+i+t+c+h+|c+u+n+t+|a+s+s+h+o+l+e+|d+i+c+k+h+e+a+d+|w+a+n+k+e+r+|n+i+g+g+[ae]+|f+a+g+g+o+t+/
  if (strong.test(joined) || /\b(ass|dick|prick|twat|slut|pussy|bastard|whore)\b/.test(simple))
    return 'Please choose a family-friendly driver name.'
  return ''
}
