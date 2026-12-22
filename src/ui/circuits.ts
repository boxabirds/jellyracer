import { Circuit, courses, courseKm } from '../game/circuit.ts'
import { candyId } from '../game/candy.ts'
import { difficulties, type Game } from '../game/game.ts'
import { mod } from '../game/math.ts'
import type { Records } from '../game/records.ts'
import { icon } from './icons.ts'
import { roster } from './rivals.ts'
import { candyEdges, roundPicker } from './view.ts'

const count = courses.length
const number = (i: number) => String(i + 1).padStart(2, '0')
const el = (id: string) => document.getElementById(id)!

// Draw from the actual gate and centreline data, including the road back
// from Nova. Keep the stroke and chequered start marker in display units.
function outline(course: Circuit) {
  const pts = course.points
  const all = [...pts, ...Array.from(course.track?.fork?.outside.values() ?? [], (p) => p.pos)]
  const xs = all.map((p) => p.x),
    zs = all.map((p) => p.z)
  const l = Math.min(...xs),
    t = Math.min(...zs),
    w = Math.max(...xs) - l,
    h = Math.max(...zs) - t
  const scale = Math.min(128 / w, 104 / h)
  const x = (a: number) => (77 + (a - l - w / 2) * scale).toFixed(1)
  const y = (a: number) => (64 + (a - t - h / 2) * scale).toFixed(1)
  const fork = course.track?.fork
  const second = fork
    ? 'M' + Array.from(fork.outside.values(), (p) => x(p.pos.x) + ' ' + y(p.pos.z)).join('L')
    : ''
  const d =
    'M' +
    pts
      .filter((_, i) => !(i % 3))
      .map((p) => x(p.x) + ' ' + y(p.z))
      .join('L') +
    'Z' +
    second
  return `<svg class="courseShape" aria-hidden="true" viewBox="0 0 154 128" fill="none">
    <path d="${d}" stroke="#11092c" stroke-width="9" stroke-linejoin="round"/>
    <path d="${d}" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/>
    ${course.gates.map((g) => `<circle cx="${x(g.x)}" cy="${y(g.z)}" r="3.7" fill="white" stroke="#1c1142" stroke-width="1.5"/>`).join('')}
    <circle cx="${x(pts[0].x)}" cy="${y(pts[0].z)}" r="6" fill="#ff387f" stroke="white" stroke-width="2.5"/>
  </svg>`
}

function poster(i: number) {
  const c = new Circuit(i)
  return `<article class="coursePoster" aria-roledescription="slide" aria-label="${i + 1} of ${count}">
    <img alt="" draggable="false" data-src="/circuits/${courses[i].key}.jpg">
    <div class="posterType"><b>${number(i)}</b> <span>${courses[i].feature}</span></div>
    <div class="trackTime" id="best${i}" hidden></div>
    <div class="posterCopy"><h3>${c.name}</h3><div data-length="${c.length}" data-fork="${c.track?.fork?.rail?.extra ?? !!c.track?.fork}" data-gates="${c.gates.length}"></div></div>
    ${outline(c)}
  </article>`
}

export class CircuitPicker {
  private cards: HTMLElement[]
  private tabs: HTMLButtonElement[]
  private gallery: HTMLElement
  private game: Game
  private onSelect: () => void
  private pace: HTMLSelectElement
  private rounds: HTMLSelectElement
  constructor(game: Game, onSelect: () => void, onRules: () => void) {
    this.game = game
    this.onSelect = onSelect
    const root = el('tracksPane')
    root.innerHTML = `
      <div class="courseWindow" id="courseWindow" role="group" aria-roledescription="carousel" aria-label="Circuit previews">
        ${courses.map((_, i) => poster(i)).join('')}
        <button type="button" id="previousCircuit" aria-label="Previous circuit">${icon('arrow', 'flip')}</button>
        <button type="button" id="followingCircuit" aria-label="Next circuit">${icon('arrow')}</button>
      </div>
      <div id="courseTabs" role="group" aria-label="Jump to a circuit">
        ${courses.map((c, i) => `<button type="button" id="course${i}" aria-label="${c.name}"><b>${number(i)}</b><span>${c.name}</span><i class="trackMedal" hidden id="medal${i}">${icon('trophy')}</i></button>`).join('')}
      </div>
      <div id="seriesInfo" aria-live="polite"></div>
      <div class="courseActions">
        <div class="pacePicker"><label for="coursePace">Difficulty</label><select id="coursePace" aria-label="Difficulty">${difficulties.map((n) => '<option>' + n + '</option>').join('')}</select></div>
        ${roundPicker('courseRounds')}
        <button id="inviteCircuit" class="action" title="Play against a friend" aria-label="Play against a friend">${icon('friends')}<span>Race a friend</span></button>
        <button id="startRace" class="action primary">${icon('flag')}<span>Start race</span></button>
      </div>`
    el('close').before(el('seriesInfo'))
    this.pace = el('coursePace') as HTMLSelectElement
    this.pace.onchange = () => {
      game.difficulty = this.pace.selectedIndex
      this.showEdges()
      onRules()
    }
    this.rounds = el('courseRounds') as HTMLSelectElement
    this.rounds.onchange = () => {
      game.rounds = +this.rounds.value
      this.showDistance()
      onRules()
      onSelect()
    }
    this.gallery = el('courseWindow')
    this.cards = Array.from(root.querySelectorAll('.coursePoster'))
    this.tabs = Array.from(root.querySelectorAll('#courseTabs button'))
    const pick = (i: number) => {
      this.select(mod(i, count))
      el('startRace').focus({ preventScroll: true })
    }
    this.tabs.forEach((button, i) => (button.onclick = () => pick(i)))
    el('previousCircuit').onclick = () => pick(game.course - 1)
    el('followingCircuit').onclick = () => pick(game.course + 1)
    this.gestures()
  }
  private gestures() {
    const rail = this.gallery
    let id = -1,
      x = 0,
      delta = 0
    rail.onpointerdown = (e) => {
      if (id !== -1 || e.button !== 0 || (e.target as Element).closest('button')) return
      id = e.pointerId
      rail.setPointerCapture(id)
      x = e.clientX
      delta = 0
      rail.classList.add('scrubbing')
    }
    rail.onpointermove = (e) => {
      if (e.pointerId !== id) return
      delta = e.clientX - x
      const limit = rail.clientWidth * 0.6
      rail.style.setProperty('--pull', Math.min(limit, Math.max(-limit, delta)) + 'px')
    }
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      id = -1
      rail.classList.remove('scrubbing')
      // Reposition only the off-screen card before releasing the drag.
      // The animated part starts where the finger left the visible card.
      if (e.type === 'pointerup') {
        const b = this.cards[this.game.course].getBoundingClientRect()
        if (Math.abs(delta) > Math.min(60, b.width * 0.12)) this.step(delta < 0 ? 1 : -1)
        else if (Math.abs(delta) < 5 && (e.clientX < b.left || e.clientX > b.right))
          this.step(e.clientX < b.left ? -1 : 1)
      }
      rail.style.removeProperty('--pull')
    }
    rail.onpointerup = rail.onpointercancel = rail.onlostpointercapture = end
  }
  private showEdges() {
    this.cards[candyId].querySelector('.posterType span')!.textContent =
      'Candyworks · ' + candyEdges[this.game.difficulty]
  }
  private showDistance() {
    const laps = this.game.rounds
    for (const card of this.cards) {
      const info = card.querySelector<HTMLElement>('[data-length]')!
      const km = courseKm(
        Number(info.dataset.length),
        laps,
        Number(info.dataset.fork) || info.dataset.fork === 'true',
      )
      const detail = laps > 1 ? laps + ' laps' : info.dataset.gates + ' gates'
      info.innerHTML = `${km} <i></i> ${detail}`
    }
  }
  open(records: Records, clock: (s: number) => string) {
    let won = 0
    records.list.forEach(({ time, medal }, i) => {
      const img = this.cards[i].querySelector('img')!
      if (!img.hasAttribute('src')) img.src = img.dataset.src!
      const best = el('best' + i)
      best.hidden = !Number.isFinite(time)
      if (!best.hidden) best.textContent = 'Best · ' + clock(time)
      const cup = el('medal' + i)
      cup.hidden = medal < 0
      if (medal >= 0) {
        won++
        cup.title = difficulties[medal] + ' trophy'
        cup.dataset.pace = String(medal)
      }
      this.tabs[i].setAttribute('aria-label', courses[i].name + (medal >= 0 ? ', ' + cup.title : ''))
    })
    el('seriesInfo').innerHTML =
      icon('trophy') +
      `<strong>${won} / ${count}</strong> <span class="roster">${won === count ? 'All circuits won' : roster}</span>`
    this.pace.selectedIndex = this.game.difficulty
    this.showEdges()
    this.rounds.value = String(this.game.rounds)
    this.showDistance()
    this.select(this.game.course, true)
  }
  name(i: number) {
    return courses[i].name
  }
  step(direction: number) {
    this.select(mod(this.game.course + direction, count))
  }
  private select(index: number, initial = false) {
    const game = this.game
    const step = mod(index - game.course, count)
    if (!initial && !step) return
    // Move the offscreen card to the incoming side before sliding the rail.
    const direction = step === count - 1 ? -1 : 1
    const jump = initial || (step !== 1 && step !== count - 1)
    const slot = (i: number, center: number) => {
      const delta = mod(i - center + 1, count) - 1
      return delta > 1 ? 2 : delta
    }
    this.cards.forEach((card, i) => {
      const from = slot(i, game.course)
      const to = slot(i, index)
      card.classList.toggle('positioning', jump || from === 2)
      card.style.setProperty('--slot', String(jump ? to : from === 2 ? 2 * direction : from))
      if (jump) card.dataset.slot = String(to)
    })
    void this.gallery.offsetWidth
    if (step) game.route(index)
    this.cards.forEach((card, i) => {
      card.classList.remove('positioning')
      const offset = slot(i, index)
      card.dataset.slot = String(offset)
      card.style.setProperty('--slot', String(offset === 2 ? -2 * direction : offset))
      card.setAttribute('aria-hidden', String(i !== index))
      this.tabs[i].setAttribute('aria-pressed', String(i === index))
    })
    el('startRace').setAttribute('aria-label', 'Start race on ' + game.circuit.name)
    if (!initial) this.onSelect()
  }
}
