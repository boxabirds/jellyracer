import type { Game } from '../game/game.ts'
import { arcade } from '../game/mall.ts'
import { mallBarriers, tagBarriers, tagDuration, tagGrace, tagLocked } from '../game/tag.ts'
import { icon } from './icons.ts'

const element = (id: string) => document.getElementById(id)!
function set(id: string, value: string) {
  const el = element(id)
  if (el.textContent !== value) el.textContent = value
}
// Draw closures in street coordinates on the north-up and rotating maps.
export function tagLimits(g: CanvasRenderingContext2D, mallOnly = false) {
  g.save()
  if (mallOnly) {
    const { left, back, right, front } = arcade
    const mask = new Path2D()
    mask.rect(-650, -800, 1300, 1500)
    mask.roundRect(left, back, right - left, front - back, 12)
    g.fillStyle = '#0a051ed9'
    g.fill(mask, 'evenodd')
    g.strokeStyle = '#ff8fd7'
    g.lineWidth = 1.65
    g.stroke(mask)
  }
  for (const gate of mallOnly ? mallBarriers : tagBarriers) {
    g.save()
    g.translate(gate.x, gate.z)
    g.rotate(gate.heading)
    g.fillStyle = '#391032'
    g.fillRect(-16, -7, 32, 14)
    g.fillStyle = '#ff5366'
    g.fillRect(-14, -5, 28, 10)
    g.fillStyle = '#fff9e3'
    g.fillRect(-7, -5, 5, 10)
    g.fillRect(2, -5, 5, 10)
    g.restore()
  }
  g.restore()
}
export function tagTime(game: Game) {
  const remaining = Math.max(0, Math.ceil(tagDuration - game.timer))
  return Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0')
}
export const tagStatus = (game: Game) =>
  game.tag!.it === game.slot ? 'You’re IT' : game.driverName(game.tag!.it) + ' is IT'
const distanceLabel = (d: number) => (d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m')

export function tagHUD(game: Game, rear: boolean) {
  const { player, tagTarget: other, tag } = game
  if (!tag || !other) return
  const hunter = game.slot === tag.it
  const dx = other.car.x - player.x,
    dz = other.car.z - player.z
  const direction = Math.atan2(dx, -dz) - player.heading + (rear ? Math.PI : 0)
  const gap = distanceLabel(Math.hypot(dx, dz, player.elevation - other.car.elevation))
  const left = tagLocked(tag, game.timer)
  const frozen = (hunter ? player : other.car).frozen
  const safe = left > 0 && tag.previous === (hunter ? other.slot : game.slot)
  const countdown = element('tagBack')
  countdown.hidden =
    !left || (hunter ? !game.opponents.some((o) => o.slot === tag.previous) : game.slot !== tag.previous)
  if (!countdown.hidden) {
    set(
      'tagBackLabel',
      !hunter ? 'You’re safe' : safe ? 'No tag-back' : 'Safe · ' + game.driverName(tag.previous),
    )
    set('tagBackCount', Math.ceil(left) + 's')
    countdown.style.setProperty('--remaining', (left / tagGrace).toFixed(3))
  }
  set('tagClock', tagTime(game))
  set('tagWho', hunter ? 'You’re' : game.driverName(tag.it))
  set('tagRole', hunter ? ' IT' : ' is IT')
  set(
    'tagHint',
    frozen
      ? (hunter ? 'Can’t tag' : 'IT frozen') + ' · ' + (Math.ceil(frozen * 10) / 10).toFixed(1) + 's'
      : (hunter ? (safe ? 'Chase ' : 'Tag ') + game.driverName(other.slot) : 'Get away') + ' · ' + gap,
  )
  element('tagCompass').style.transform = 'rotate(' + direction.toFixed(3) + 'rad)'
  element('hud').classList.toggle('youIt', hunter)
  element('tagHUD').classList.toggle('tagSafe', safe)
  element('tagHUD').classList.toggle('tagFrozen', frozen > 0)
  element('tagInfo').classList.toggle('lastSeconds', game.timer >= tagDuration - 10)
}

// Keep untrusted room names as plain text, including when the game ends.
export function tagRoster(game: Game, parent: HTMLElement, finished: boolean) {
  const tag = game.tag!
  const list = document.createElement('div')
  list.className = 'tagRoster'
  for (const { slot, car } of [{ slot: game.slot, car: game.player }, ...game.opponents]) {
    const it = slot === tag.it
    const row = document.createElement('div')
    row.classList.toggle('caught', it)
    row.style.setProperty('--driver', game.driverColor(slot))
    const name = document.createElement('strong')
    name.textContent = slot === game.slot ? 'You' : game.driverName(slot)
    const detail = document.createElement('small')
    detail.textContent = finished
      ? tag.tags[slot] + ' tag' + (tag.tags[slot] === 1 ? '' : 's')
      : slot === game.slot
        ? ''
        : distanceLabel(
            Math.hypot(car.x - game.player.x, car.z - game.player.z, car.elevation - game.player.elevation),
          )
    const status = document.createElement('b')
    status.textContent = it ? 'IT' : finished ? 'Escaped' : 'Runner'
    row.append(name, detail, status)
    list.append(row)
  }
  parent.replaceChildren(list)
}
export function tagResults(game: Game) {
  element('title').innerHTML =
    icon(game.wonGame ? 'trophy' : 'tag') + (game.wonGame ? 'You escaped!' : 'Caught!')
  set('resultTime', game.wonGame ? game.driverName(game.tag!.it) + ' was IT' : 'You were IT')
  tagRoster(game, element('resultMeta'), true)
}
