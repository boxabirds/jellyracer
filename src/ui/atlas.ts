import { atlas, centerAt, cityBounds, contain, frame, key, type MapView } from '../game/atlas.ts'
import { courses, courseKm } from '../game/circuit.ts'
import { difficulties, type Game } from '../game/game.ts'
import { clamp, mod, smooth } from '../game/math.ts'
import type { Records } from '../game/records.ts'
import { icon } from './icons.ts'
import { paintChart, pickCourse } from './chart.ts'
import { candyEdges, roundPicker } from './view.ts'

type Fit = 'world' | 'city' | 'course' | 'custom'
type Finger = { x: number; y: number }
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const distance = (a: Finger, b: Finger) => Math.hypot(a.x - b.x, a.y - b.y)
const km = (distance: number) => (distance / 1000).toFixed(2) + ' km'

function markup() {
  return `
    <section class="atlasMap" aria-label="Course map">
      <div class="atlasViewport">
        <canvas id="atlasPlot" tabindex="0" aria-label="City and surrounding districts. Select a course in the list or tap a numbered route. Drag to move, scroll or pinch to zoom."></canvas>
        <div id="atlasNorth" aria-hidden="true">N<svg viewBox="0 0 24 24"><path d="M12 0 21 22 12 17 3 22Z" fill="white"/><path d="M12 0 12 17 3 22Z" fill="#72daf1"/></svg></div>
        <div id="atlasScale" aria-hidden="true"></div>
        <div class="atlasZoom">
          <button type="button" id="atlasIn" title="Zoom in (+)" aria-label="Zoom in">+</button>
          <button type="button" id="atlasOut" title="Zoom out (−)" aria-label="Zoom out">−</button>
        </div>
      </div>
      <div class="atlasToolbar">
        <div id="atlasViews" role="group" aria-label="Map area">
          <button type="button" data-view="world">${icon('map')}All courses</button>
          <button type="button" data-view="city">City</button>
          <button type="button" data-view="course">${icon('pin')}Fit course</button>
        </div>
        <span class="atlasKey"><i></i>Tunnel</span>
      </div>
    </section>
    <nav class="atlasList" aria-label="Browse courses">
      <div class="atlasLegend"><span>Courses</span><span>Per lap</span></div>
      <div id="atlasCourses">
        ${atlas()
          .routes.map(
            (
              r,
            ) => `<button type="button" data-course="${r.id}" style="--route:${r.colour}" aria-label="${r.name} · ${courseKm(r.length, 1, r.extra)} per lap">
          <b>${key(r.id)}</b><span>${r.name}</span><small>${km(r.length)}${r.belts ? '+' : ''}</small>
        </button>`,
          )
          .join('')}
      </div>
    </nav>
    <div class="atlasFooter">
      <div class="atlasSummary" aria-live="polite" aria-atomic="true">
        <img alt="" id="atlasPhoto"><div><strong id="atlasName"></strong><span id="atlasDesc"></span><span id="atlasLength"></span></div>
      </div>
      <div id="atlasRules">
        <div class="pacePicker"><label for="atlasPace">Difficulty</label><select id="atlasPace">${difficulties.map((name) => '<option>' + name + '</option>').join('')}</select></div>
        ${roundPicker('atlasRounds')}
      </div>
      <div class="atlasActions">
        <button type="button" id="atlasRoam" class="action">${icon('compass')}<span>Free roam</span></button>
        <button type="button" id="atlasRace" class="action primary">${icon('flag')}<span>Start race</span></button>
        <button type="button" id="atlasPin" class="action primary">${icon('pin')}<span>Drive there</span></button>
        <button type="button" id="atlasResume" class="action primary">${icon('play')}<span>Resume</span></button>
      </div>
    </div>`
}

export class CourseBrowser {
  private game: Game
  private records: Records
  private time: (s: number) => string
  private updateSelection: () => void
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private painted?: ReturnType<typeof paintChart>
  private buttons: HTMLButtonElement[]
  private views: HTMLButtonElement[]
  private fit: Fit = 'world'
  private active = 0
  private w = 0
  private h = 0
  private zoomBox?: { x: number; y: number; w: number; h: number }
  private view: MapView = { x: 0, z: 0, scale: 1 }
  private focused = false
  private drawRequest = 0
  private tween = 0
  private lastLive = 0
  private first?: Finger
  private fingers = new Map<number, Finger>()
  private visible = false
  constructor(
    game: Game,
    records: Records,
    time: (s: number) => string,
    select: () => void,
    save: () => void,
  ) {
    this.game = game
    this.records = records
    this.time = time
    this.updateSelection = select
    const root = byId('atlasPane')
    root.innerHTML = markup()
    this.canvas = byId('atlasPlot')
    this.ctx = this.canvas.getContext('2d', { alpha: false })!
    this.buttons = Array.from(root.querySelectorAll('#atlasCourses button'))
    this.views = Array.from(root.querySelectorAll('#atlasViews button'))
    this.buttons.forEach((b, i) => (b.onclick = () => this.select(i)))
    for (const b of this.views) b.onclick = () => this.frame(b.dataset.view as Fit)
    byId('atlasIn').onclick = () => this.zoom(1.55)
    byId('atlasOut').onclick = () => this.zoom(1 / 1.55)
    const pace = byId<HTMLSelectElement>('atlasPace')
    pace.onchange = () => {
      game.difficulty = pace.selectedIndex
      this.details()
      save()
    }
    const rounds = byId<HTMLSelectElement>('atlasRounds')
    rounds.onchange = () => {
      game.rounds = +rounds.value
      this.details()
      select()
      save()
    }
    this.bindPointers()
    new ResizeObserver(() => this.resize()).observe(this.canvas)
  }
  get selected() {
    return this.active
  }
  open() {
    const g = this.game
    const garage = g.mode === 'garage'
    this.visible = true
    this.active = g.course
    this.fit = 'world'
    this.focused = false
    byId('atlasRules').hidden = !garage
    byId('atlasRace').hidden = !garage
    byId('atlasRoam').hidden = !garage
    byId('atlasPin').hidden = g.mode !== 'roam'
    byId('atlasResume').hidden = garage
    byId('atlasResume').querySelector('span')!.textContent = g.online?.room.roam
      ? 'Back to drive'
      : g.online
        ? 'Back to race'
        : 'Resume'
    byId<HTMLSelectElement>('atlasPace').selectedIndex = g.difficulty
    byId<HTMLSelectElement>('atlasRounds').value = String(g.rounds)
    this.details()
    this.resize()
    this.buttons[this.active].scrollIntoView({ block: 'nearest', inline: 'nearest' })
    byId(garage ? 'atlasRace' : 'atlasResume').focus({ preventScroll: true })
  }
  close() {
    this.visible = false
    cancelAnimationFrame(this.drawRequest)
    cancelAnimationFrame(this.tween)
    this.drawRequest = 0
    this.fingers.clear()
    this.first = undefined
    this.painted = undefined
    // A closed chart should not hold a full-resolution backing store.
    this.canvas.width = this.canvas.height = 1
  }
  live(t: number) {
    if (this.visible && this.game.online && t - this.lastLive > 180) {
      this.lastLive = t
      this.invalidate()
    }
  }
  private details() {
    const { game, active } = this
    const r = atlas().routes[active]
    const personal = this.records.list[active]
    this.buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === active)))
    const laps = game.mode === 'garage' ? game.rounds : game.viewLap.rounds
    const best = personal.time < Infinity ? ' · Best ' + this.time(personal.time) : ''
    byId('atlasName').textContent = r.name
    byId('atlasDesc').textContent =
      r.belts && typeof r.extra !== 'number' ? r.feature + ' · ' + candyEdges[game.difficulty] : r.feature
    byId('atlasLength').textContent =
      r.district +
      ' grid · ' +
      courseKm(r.length, laps, r.extra) +
      (laps > 1 ? ' · ' + laps + ' laps' : ' · ' + r.gates.length + ' gates') +
      best
    const photo = byId<HTMLImageElement>('atlasPhoto')
    photo.src = '/circuits/' + courses[active].key + '.jpg'
    byId('atlasPane').style.setProperty('--course-colour', r.colour)
    byId('atlasPin').querySelector('span')!.textContent =
      game.tour.course === active ? 'Clear route' : 'Drive there'
    byId('atlasRace').setAttribute('aria-label', 'Start race on ' + r.name)
  }
  private select(i: number) {
    const again = this.active === i && this.focused
    this.active = i
    if (this.game.mode === 'garage') {
      this.game.route(i)
      this.updateSelection()
    }
    this.focused = true
    this.details()
    this.buttons[i].scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (
      again ||
      this.fit === 'course' ||
      this.fit === 'custom' ||
      (this.fit === 'city' && atlas().routes[i].district !== 'City')
    )
      this.frame('course')
    else this.invalidate()
  }
  command(code: string) {
    if (['ArrowRight', 'ArrowDown', 'KeyD', 'KeyS', 'ArrowLeft', 'ArrowUp', 'KeyA', 'KeyW'].includes(code)) {
      const dir = ['ArrowRight', 'ArrowDown', 'KeyD', 'KeyS'].includes(code) ? 1 : -1
      this.select(mod(this.active + dir, this.buttons.length))
      if (document.activeElement?.hasAttribute('data-course'))
        this.buttons[this.active].focus({ preventScroll: true })
    } else if (['Equal', 'NumpadAdd'].includes(code)) this.zoom(1.55)
    else if (['Minus', 'NumpadSubtract'].includes(code)) this.zoom(1 / 1.55)
    else if (code === 'Digit0') this.frame('world')
    else if (code === 'KeyC') this.frame('city')
    else if (code === 'KeyZ') this.frame('course')
    else if (code === 'KeyF' && this.game.mode === 'garage') byId('atlasRoam').click()
    else if (code === 'Enter' || code === 'Space')
      byId(this.game.mode === 'garage' ? 'atlasRace' : 'atlasResume').click()
    else if (/^Digit[1-9]$/.test(code)) this.select(Number(code.slice(-1)) - 1)
  }
  private destination(fit: Fit) {
    const full = atlas()
    const bounds =
      fit === 'city' ? cityBounds : fit === 'course' ? full.routes[this.active].bounds : full.bounds
    const pad =
      fit === 'world' ? Math.min(this.w, this.h) * 0.033 : Math.min(46, Math.min(this.w, this.h) * 0.09)
    return frame(bounds, this.w, this.h, pad)
  }
  private resize() {
    if (!this.visible) return
    this.w = this.canvas.clientWidth
    this.h = this.canvas.clientHeight
    if (!this.w || !this.h) return
    const zoom = byId('atlasIn').parentElement!
    this.zoomBox = {
      x: zoom.offsetLeft + zoom.offsetWidth / 2,
      y: zoom.offsetTop + zoom.offsetHeight / 2,
      w: zoom.offsetWidth,
      h: zoom.offsetHeight,
    }
    const density = Math.min(2.25, devicePixelRatio, Math.sqrt(6800000 / (this.w * this.h)))
    this.canvas.width = Math.round(this.w * density)
    this.canvas.height = Math.round(this.h * density)
    this.ctx.setTransform(this.canvas.width / this.w, 0, 0, this.canvas.height / this.h, 0, 0)
    this.frame(this.fit === 'custom' ? 'world' : this.fit, true)
  }
  private frame(fit: Fit, immediate = false) {
    cancelAnimationFrame(this.tween)
    this.fit = fit
    this.focused = fit === 'course'
    const dest = this.destination(fit)
    if (immediate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.view = dest
      this.invalidate()
      return
    }
    const current = { ...this.view },
      start = performance.now()
    const step = (t: number) => {
      const k = smooth((t - start) / 300)
      this.view = {
        x: current.x + (dest.x - current.x) * k,
        z: current.z + (dest.z - current.z) * k,
        scale: current.scale * (dest.scale / current.scale) ** k,
      }
      this.invalidate()
      if (k < 1) this.tween = requestAnimationFrame(step)
    }
    this.tween = requestAnimationFrame(step)
  }
  private zoom(factor: number, x = this.w / 2, y = this.h / 2) {
    cancelAnimationFrame(this.tween)
    const min = this.destination('world').scale
    const scale = clamp(this.view.scale * factor, min, Math.max(min * 14, 1.8))
    if (scale === min && factor < 1) return this.frame('world', true)
    this.fit = 'custom'
    centerAt(this.view, x - this.w / 2, y - this.h / 2, scale)
    contain(this.view)
    this.invalidate()
  }
  private invalidate() {
    if (this.drawRequest || !this.visible || !this.w || !this.h) return
    this.drawRequest = requestAnimationFrame(() => {
      this.drawRequest = 0
      this.draw()
    })
  }
  private draw() {
    const { game, view, ctx } = this
    for (const b of this.views) b.setAttribute('aria-pressed', String(b.dataset.view === this.fit))
    this.painted = paintChart(ctx, {
      width: this.w,
      height: this.h,
      view,
      selected: this.active,
      focus: this.focused,
      zoom: this.zoomBox,
      player: game.mode !== 'garage' ? game.viewCar : undefined,
      gate: game.racing && this.active === game.course ? game.viewLap.goal : undefined,
      friends: game.online?.room.roam
        ? game.opponents.map(({ car, slot }) => ({
            x: car.x,
            z: car.z,
            name: game.driverName(slot),
            colour: game.driverColor(slot),
          }))
        : undefined,
    })
    const m =
      [1000, 500, 200, 100, 50, 25, 10, 5].find((d) => d * view.scale < Math.min(90, this.w * 0.22)) ?? 5
    const scale = byId('atlasScale')
    scale.style.width = m * view.scale + 'px'
    scale.textContent = m === 1000 ? '1 km' : m + ' m'
    byId<HTMLButtonElement>('atlasOut').disabled = this.fit === 'world'
    byId<HTMLButtonElement>('atlasIn').disabled =
      this.view.scale >= Math.max(this.destination('world').scale * 14, 1.8)
  }
  private bindPointers() {
    const { canvas, fingers } = this
    const point = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        const p = point(e)
        this.zoom(Math.exp(-0.0023 * clamp(e.deltaY * (e.deltaMode ? 18 : 1), -380, 380)), p.x, p.y)
      },
      { passive: false },
    )
    canvas.onpointerdown = (e) => {
      if (e.button !== 0 || fingers.size === 2) return
      cancelAnimationFrame(this.tween)
      canvas.setPointerCapture(e.pointerId)
      fingers.set(e.pointerId, point(e))
      this.first = fingers.size === 1 ? point(e) : undefined
    }
    canvas.onpointermove = (e) => {
      const previous = fingers.get(e.pointerId)
      if (!previous) return
      const p = point(e)
      if (this.first && distance(this.first, p) < 5) return
      this.first = undefined
      const other = [...fingers.entries()].find(([id]) => id !== e.pointerId)?.[1]
      const mid = (a: Finger) => (other ? { x: (a.x + other.x) / 2, y: (a.y + other.y) / 2 } : a)
      const before = mid(previous),
        after = mid(p)
      this.view.x -= (after.x - before.x) / this.view.scale
      this.view.z -= (after.y - before.y) / this.view.scale
      this.fit = 'custom'
      contain(this.view)
      if (other) this.zoom(distance(other, p) / Math.max(distance(other, previous), 1), after.x, after.y)
      fingers.set(e.pointerId, p)
      this.invalidate()
    }
    canvas.onpointerup = (e) => {
      if (!fingers.delete(e.pointerId)) return
      if (this.first && this.painted) {
        const p = point(e)
        const id = pickCourse(this.ctx, this.painted, p.x, p.y, this.active)
        if (id !== undefined) this.select(id)
      }
      this.first = undefined
    }
    canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
      if (fingers.delete(e.pointerId)) this.first = undefined
    }
  }
}
