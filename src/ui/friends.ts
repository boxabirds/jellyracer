import type { Game } from '../game/game.ts'
import { cars } from '../game/cars.ts'
import { courses } from '../game/circuit.ts'
import { Duel } from '../net/duel.ts'
import {
  cleanName,
  nameError,
  driverColors,
  roomId,
  newCode,
  displayCode,
  inviteURL,
  occupied,
  raceEnded,
  reconnectWindowMs,
  type Rules,
  type Room,
  type Update,
} from '../net/protocol.ts'
import { parseInvite, RecentGames, recentKey } from './recents.ts'
import { nitroStats } from './view.ts'

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const click = (id: string, action: () => void) => {
  get(id).onclick = () => {
    get(id).blur()
    action()
  }
}
const driverKey = 'jellyracer.driver'
const text = (id: string, v: string) => {
  get(id).textContent = v
}
export function invitedRoom() {
  return roomId(new URL(location.href))
}

export class Friends {
  private game: Game
  private begin: (race: Duel) => void
  private interrupted: () => void
  private missing: (code: string) => void
  private creating = false
  private roaming = false
  private tagging = false
  private tagArea = 'city'
  private retries = 0
  private socket?: WebSocket
  private ticket?: string
  private reconnects = 0
  private reconnectTimer = 0
  private shareTimer = 0
  private pending = new Map<number, string>()
  private sequence = 0
  private linked = false
  private lostAt = 0
  private slot = 0
  private room?: Room
  private car = 0
  private timer = 0
  private saved?: Rules
  private weatherEnabled = true
  private code = ''
  private recent = new RecentGames()
  private offset = Date.now() - performance.now()
  private latency = Infinity
  private name = get<HTMLInputElement>('driverName')
  private field = get<HTMLInputElement>('friendURL')
  private share = get<HTMLButtonElement>('share')
  private submit = get<HTMLButtonElement>('ready')
  private rounds = get<HTMLSelectElement>('roomRounds')
  private area = get<HTMLSelectElement>('roomArea')
  private choices = cars.map((car, index) => {
    const button = document.createElement('button')
    button.style.setProperty('--paint', car.paint)
    button.textContent = car.name
    button.title = car.top + ' km/h · ' + nitroStats(car)
    button.id = 'roomCar' + index
    button.onclick = () => {
      this.car = index
      this.draw()
    }
    get('roomCars').append(button)
    return button
  })
  constructor(
    game: Game,
    begin: (race: Duel) => void,
    interrupted: () => void,
    visit: (code?: string, roam?: boolean, tag?: boolean) => void,
    missing: (code: string) => void,
  ) {
    this.game = game
    this.begin = begin
    this.interrupted = interrupted
    this.missing = missing
    click('share', () => void this.shareLink())
    click('copyLink', () => void this.copyLink())
    click('ready', () => this.ready())
    click('createRoom', () => visit())
    click('createTag', () => visit(undefined, false, true))
    click('createRoam', () => visit(undefined, true))
    click('shareDrive', () => void this.shareLink())
    this.area.onchange = () => {
      if (this.socket?.readyState === 1)
        this.socket.send(
          JSON.stringify({
            type: 'area',
            mallOnly: this.area.value === 'mall',
            factoryOnly: this.area.value === 'factory',
          }),
        )
    }
    this.rounds.onchange = () => {
      if (this.socket?.readyState === 1) {
        this.socket.send(JSON.stringify({ type: 'rounds', count: +this.rounds.value }))
      }
    }
    for (const b of document.querySelectorAll<HTMLButtonElement>('#waitFor button')) {
      b.onclick = () => {
        if (this.socket?.readyState === 1)
          this.socket.send(JSON.stringify({ type: 'minimum', count: Number(b.dataset.count) }))
      }
    }
    const field = get<HTMLInputElement>('inviteCode')
    field.oninput = (e) => {
      get('codeError').hidden = true
      field.removeAttribute('aria-invalid')
      if ((e as InputEvent).isComposing) return
      const value = field.value.normalize('NFKC')
      const at = field.selectionStart ?? value.length
      const left = value.slice(0, at).replace(/\D/g, '').length
      // Inserting the dash with the fourth digit keeps backspacing natural.
      const pasted = parseInvite(value)
      if (/^\d{6}$/.test(pasted)) {
        field.value = displayCode(pasted)
      } else if (/^[\d\s–‑-]{0,7}$/.test(value)) {
        const digits = value.replace(/\D/g, '')
        if (digits.length > 6) return
        field.value = displayCode(digits)
      } else return
      const cursor = left + Number(left > 3)
      if (at < value.length) field.setSelectionRange(cursor, cursor)
    }
    get<HTMLFormElement>('joinGame').onsubmit = (e) => {
      e.preventDefault()
      const code = parseInvite(field.value)
      if (code) visit(code)
      else {
        text('codeError', 'Enter six digits, like 123-456, or paste the invite link.')
        get('codeError').hidden = false
        field.setAttribute('aria-invalid', 'true')
        field.focus()
      }
    }
    this.historyLabel()
    window.addEventListener('storage', (e) => {
      if (e.key === recentKey) this.historyLabel()
    })
    this.field.onclick = () => this.field.select()
    this.name.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        this.ready()
      }
    }
    this.name.oninput = () => this.draw()
    try {
      this.name.value = localStorage.getItem(driverKey) || ''
    } catch {
      /* Local names are optional. */
    }
    click('retryConnection', () => this.retry())
    window.addEventListener('online', () => this.retry())
    window.addEventListener('offline', () => {
      if (this.ticket && this.game.onlineActive) this.lost()
    })
    window.addEventListener('pagehide', () => {
      // The browser also fires pagehide during a refresh. Only the game's
      // explicit Leave control surrenders a live seat immediately.
      if (this.ticket && this.game.onlineActive) {
        this.keepTicket(this.ticket)
        this.socket?.close(3002, 'Page hidden')
      } else this.socket?.close(1000, 'Left the page')
    })
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) this.retry()
    })
  }
  private rules(): Rules {
    const { course, weather, difficulty, rounds } = this.game
    return { course, weather: weather.preset, lighting: weather.lighting, pace: difficulty, rounds }
  }
  private historyLabel() {
    const empty = !this.recent.list().length
    get('recentGames').hidden = empty || document.documentElement.hasAttribute('data-portable')
    get('previousRooms').hidden = empty
  }
  history(visit: (id: string) => void, missing = '') {
    const list = get('recentList')
    list.replaceChildren()
    text('hostCourse', courses[this.game.course].name)
    const field = get<HTMLInputElement>('inviteCode')
    field.value = displayCode(missing)
    field.setAttribute('aria-invalid', String(!!missing))
    get('codeError').hidden = !missing
    if (missing) text('codeError', 'Game not found. Check the code with your host.')
    this.historyLabel()
    for (const item of this.recent.list()) {
      const row = document.createElement('div')
      const play = document.createElement('button')
      play.className = 'rejoinRoom'
      play.dataset.code = item.code
      play.onclick = () => visit(item.code)
      const code = document.createElement('strong')
      code.textContent = item.code.length === 6 ? displayCode(item.code) : item.code.slice(0, 6) + '…'
      const meta = document.createElement('span')
      meta.textContent = item.roam
        ? 'Free roam'
        : item.tag
          ? item.factoryOnly
            ? 'Tag · Candyworks'
            : item.mallOnly
              ? 'Tag · Mochi Mall'
              : 'Tag · City'
          : courses[item.course].name
      const details = document.createElement('small')
      const date = new Date(item.played).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
      details.textContent = date + ' · ' + (item.friends.join(', ') || cars[item.car].name)
      meta.append(details)
      play.append(code, meta)
      const forget = document.createElement('button')
      forget.className = 'forgetRoom'
      forget.textContent = '×'
      forget.title = 'Remove ' + item.code + ' from recent games'
      forget.setAttribute('aria-label', forget.title)
      forget.onclick = () => {
        this.recent.remove(item.code)
        this.historyLabel()
        row.remove()
      }
      row.append(play, forget)
      list.append(row)
    }
  }
  open(code?: string, roam = false, tag = false, area = 'city') {
    this.leave()
    this.saved = this.rules()
    this.weatherEnabled = this.game.weather.enabled
    this.creating = !code
    this.roaming = roam
    this.tagging = tag
    this.tagArea = tag ? area : 'city'
    this.retries = 0
    const last = this.recent.list().find((g) => g.code === code)
    this.car = last?.car ?? this.game.selected
    if (last?.name) this.name.value = last.name
    this.enter(code ?? newCode())
  }
  private enter(code: string) {
    this.code = code
    const url = inviteURL(location.origin, code)
    this.field.value = url.href
    this.field.hidden = code.length === 6
    get('copyLink').hidden = !this.field.hidden
    get('copyLink').title = 'Copy link · ' + url.href
    text('roomKey', this.creating ? '•••-•••' : displayCode(code))
    history.replaceState(null, '', url)
    if (!this.creating) {
      try {
        this.ticket = sessionStorage.getItem('jellyracer.seat.' + code) || undefined
      } catch {
        /* In-memory reconnect still works. */
      }
    }
    if (this.ticket) this.draw('Rejoining your game…')
    this.connect(!!this.ticket)
  }
  leave() {
    window.clearInterval(this.timer)
    window.clearTimeout(this.reconnectTimer)
    window.clearTimeout(this.shareTimer)
    this.keepTicket()
    this.pending.clear()
    this.sequence = this.lostAt = 0
    this.linked = false
    get('connection').hidden = true
    this.reconnects = 0
    const socket = this.socket
    this.socket = undefined
    socket?.close(1000, 'Left the garage')
    this.room = undefined
    if (this.saved) {
      this.game.weather.preset = this.saved.weather
      this.game.weather.enabled = this.weatherEnabled
      this.game.weather.lighting = this.saved.lighting
      this.game.difficulty = this.saved.pace
      if (this.game.course !== this.saved.course) this.game.route(this.saved.course)
      this.saved = undefined
    }
    if (this.code) {
      history.replaceState(null, '', '/')
    }
    this.code = ''
  }
  private copyNote(message: string) {
    text('copyNote', message)
    text('driveKey', message || displayCode(this.code))
    window.clearTimeout(this.shareTimer)
    if (message) this.shareTimer = window.setTimeout(() => text('driveKey', displayCode(this.code)), 2000)
  }
  async shareLink() {
    this.copyNote('')
    if (navigator.share) {
      try {
        const label = this.code.length === 6 ? ' · ' + displayCode(this.code) : ''
        await navigator.share({
          title: 'Jellyracer',
          text:
            (this.room?.tag
              ? this.room.factoryOnly
                ? 'Play Tag at Candyworks with me!'
                : this.room.mallOnly
                  ? 'Play Tag in Mochi Mall with me!'
                  : 'Play Tag with me in Jellyracer!'
              : this.room?.roam
                ? 'Explore Jellyracer with me!'
                : 'Race me in Jellyracer!') + label,
          url: this.field.value,
        })
        this.copyNote('Shared')
        return
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
      }
    }
    await this.copyLink()
  }
  private async copyLink() {
    try {
      await navigator.clipboard.writeText(this.field.value)
      this.copyNote('Link copied')
    } catch {
      if (this.game.onlineActive) return this.copyNote(displayCode(this.code))
      get('copyLink').hidden = true
      this.field.hidden = false
      this.field.select()
      text('copyNote', 'Select and copy the link')
    }
  }
  private keepTicket(ticket?: string) {
    this.ticket = ticket
    if (!this.code) return
    // Tab storage keeps refreshes private, including when two local drivers
    // share a browser. The invite and Recent games only store the room code.
    try {
      const key = 'jellyracer.seat.' + this.code
      if (ticket) sessionStorage.setItem(key, ticket)
      else sessionStorage.removeItem(key)
    } catch {
      /* A restricted browser can still reconnect in the current page. */
    }
  }
  private transmit(packet: object, immediate: boolean) {
    // A socket can still look open when the network has already failed.
    // Retain crossings, power events and retirements until the room commits
    // them. Movement samples are superseded by the next physics frame.
    const socket = this.socket
    const open = this.linked && socket?.readyState === 1
    if (!immediate && (!open || socket.bufferedAmount >= 64000)) return
    const wire = JSON.stringify(immediate ? { ...packet, seq: ++this.sequence } : packet)
    if (immediate && this.ticket && this.pending.size < 512) this.pending.set(this.sequence, wire)
    if (open) socket.send(wire)
  }
  private confirm(seq: number) {
    this.sequence = Math.max(this.sequence, seq)
    for (const id of this.pending.keys()) if (id <= seq) this.pending.delete(id)
  }
  private lost() {
    const old = this.socket
    this.socket = undefined
    this.linked = false
    window.clearInterval(this.timer)
    window.clearTimeout(this.reconnectTimer)
    old?.close(3001, 'Retry')
    this.lostAt ||= Date.now()
    const automatic = Date.now() - this.lostAt < reconnectWindowMs
    const status = get('connection')
    status.hidden = !this.game.onlineActive
    status.querySelector('span')!.textContent = automatic ? 'Reconnecting…' : 'Offline'
    if (status.hidden) this.draw('Rejoining your game…')
    if (!automatic) return
    const wait = [0, 300, 1000, 2000][this.reconnects++] ?? 4000 + Math.random() * 1000
    this.reconnectTimer = window.setTimeout(() => this.retry(), wait)
  }
  private retry() {
    if (!this.ticket || this.linked || this.socket) return
    window.clearTimeout(this.reconnectTimer)
    this.connect(true)
  }
  private connect(resuming = false) {
    window.clearTimeout(this.reconnectTimer)
    this.linked = false
    const url = new URL('/api/rooms/' + this.code, location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    if (this.creating) url.searchParams.set('create', '1')
    const recent = this.creating ? undefined : this.recent.list().find((i) => i.code === this.code)
    for (const [key, value] of Object.entries({
      ...this.rules(),
      course: recent?.course ?? this.game.course,
      weather: this.game.weather.climate,
      ...(this.creating && this.tagging ? { tag: 1, area: this.tagArea } : {}),
      ...(this.creating && this.roaming ? { roam: 1 } : {}),
    }))
      url.searchParams.set(key, String(value))
    this.latency = Infinity
    const socket = (this.socket = resuming ? new WebSocket(url, 'resume.' + this.ticket) : new WebSocket(url))
    if (!resuming) {
      this.room = undefined
      text('copyNote', '')
      this.draw()
    }
    // Track a full round trip. Peer poses can still arrive on a broken
    // uplink, and a suspended tab may go a long time between pings.
    let waitingSince: number | undefined = performance.now()
    const ping = () => {
      if (socket.readyState !== 1) return
      const sent = performance.now()
      waitingSince ??= sent
      socket.send(JSON.stringify({ type: 'ping', sent }))
    }
    socket.onopen = () => {
      if (socket === this.socket) ping()
    }
    this.timer = window.setInterval(() => {
      if (socket !== this.socket) return
      if (this.ticket && waitingSince !== undefined && performance.now() - waitingSince > 10000)
        return this.lost()
      ping()
    }, 3000)
    socket.onmessage = (e) => {
      if (this.socket !== socket) return
      // Peer packets keep the simulation running when the browser throttles
      // animation frames and background timers.
      if (document.hidden) this.game.continueOnline()
      const data: Update = JSON.parse(e.data)
      if (data.type === 'ack') {
        if (data.start === this.room?.start) this.confirm(data.seq)
        return
      }
      if (data.type === 'error') {
        this.draw(data.reason)
        return
      }
      if (data.type === 'pong') {
        waitingSince = undefined
        const now = performance.now()
        const latency = (now - data.sent) * 0.5
        if (latency < this.latency) {
          this.latency = latency
          this.offset = data.now + latency - now
        }
        return
      }
      if (data.type === 'pose') {
        if ('kind' in data) return this.game.receivePower(data)
        const race = this.game.online
        if (race?.room.start === data.start)
          race.receive(data.pose, data.now, data.nitro, data.slot, data.plant)
        return
      }
      if (data.type !== 'state') return
      this.linked = true
      const first = !this.room
      if (first || this.room?.start !== data.room.start || raceEnded(data.room)) {
        this.pending.clear()
        this.sequence = 0
      }
      if (data.recovery) this.confirm(data.recovery.ack)
      if (data.ticket !== this.ticket || raceEnded(data.room))
        this.keepTicket(raceEnded(data.room) ? undefined : data.ticket)
      this.reconnects = this.lostAt = 0
      get('connection').hidden = true
      if (resuming) this.offset = data.now - performance.now()
      if (first) {
        this.creating = false
        text('roomKey', displayCode(this.code))
        text('driveKey', displayCode(this.code))
        this.offset = data.now - performance.now()
      }
      this.slot = data.slot
      const wasReady = this.room?.players[this.slot]?.ready
      const roundsChanged = !first && (this.room?.rounds ?? 1) !== (data.room.rounds ?? 1)
      const area = data.room.factoryOnly ? 'factory' : data.room.mallOnly ? 'mall' : 'city'
      const areaChanged = !first && this.tagArea !== area
      const room = (this.room = data.room)
      this.roaming = !!room.roam
      this.tagging = !!room.tag
      this.tagArea = area
      const race = this.game.online
      const me = room.players[this.slot]
      if (me?.ready && !wasReady) {
        try {
          localStorage.setItem(driverKey, me.name)
        } catch {
          /* Keep it for this tab. */
        }
      }
      if (
        first ||
        areaChanged ||
        (me?.ready && !wasReady) ||
        (room.start && room.start !== race?.room.start && !raceEnded(room)) ||
        (room.roam && race && room.players.some((driver, i) => driver?.ready && !race.room.players[i]?.ready))
      ) {
        this.recent.remember(this.code, room, this.slot, this.car, this.name.value)
        this.historyLabel()
      }
      // A friend can open the invite during a drive. They stay in the
      // garage until the server has accepted their name and car.
      if (room.roam && room.start && !me?.ready) return this.draw()
      if (room.start && race && room.start === race.room.start && !raceEnded(room)) {
        const changed =
          room.players.some(
            (driver, i) =>
              !!driver !== !!race.room.players[i] ||
              (room.roam && driver?.ready !== race.room.players[i]?.ready),
          ) || room.retired?.length !== race.room.retired?.length
        Object.assign(race.room, room)
        if (changed) this.game.syncGrid()
        this.game.updateTag(room.chase)
        if (resuming) {
          for (const packet of this.pending.values()) socket.send(packet)
          this.game.continueOnline()
          resuming = false
        }
        return
      }
      if (room.start && (!raceEnded(room) || data.recovery) && room.start !== race?.room.start) {
        if (data.recovery && me) {
          this.car = me.car
          this.name.value = me.name
          this.rounds.value = String(room.rounds ?? 1)
        }
        resuming = false
        this.begin(
          new Duel(
            this.slot,
            room,
            () => performance.now() + this.offset,
            (pose, immediate, nitro, action) => {
              const sampled = Math.round(performance.now() + this.offset)
              const { lift, syrup, dye } = this.game.player
              const recharge = Math.ceil(this.game.nitro.readyIn * 1000) || undefined
              this.transmit(
                {
                  type: action ? 'power' : 'pose',
                  start: room.start,
                  sampled,
                  pose,
                  nitro,
                  recharge,
                  plant: lift || syrup ? [+lift.toFixed(3), +syrup.toFixed(3), dye] : undefined,
                  action,
                },
                immediate,
              )
            },
            () => this.transmit({ type: 'offTrack', start: room.start }, true),
            data.recovery,
          ),
        )
        if (raceEnded(room)) {
          this.game.timer = room.time
          this.game.finish()
        }
        return
      }
      if (raceEnded(room) && race && this.game.racing) {
        Object.assign(race.room, room)
        this.game.timer = room.time
        this.game.updateTag(room.chase)
        this.game.finish()
        return
      }
      if (!room.start && race && this.game.racing) {
        this.interrupted()
        this.draw('The other drivers left. Share this link to race again.')
        return
      }
      this.draw(
        areaChanged && wasReady
          ? 'Tag area changed. Ready up again to confirm.'
          : roundsChanged && wasReady
            ? 'Lap count changed. Ready up again to confirm.'
            : '',
      )
    }
    socket.onclose = (e) => {
      if (socket !== this.socket) return
      window.clearInterval(this.timer)
      this.socket = undefined
      this.linked = false
      if (this.ticket && e.code !== 4008 && e.reason !== 'Resumed') {
        this.lost()
        return
      }
      this.keepTicket()
      this.lostAt = 0
      get('connection').hidden = true
      this.room = undefined
      if (e.code === 4006 && this.creating && this.retries++ < 10) {
        this.enter(newCode())
        return
      }
      if (e.code === 4007) {
        const code = this.code
        this.leave()
        this.missing(code)
        return
      }
      if (this.game.onlineActive) this.interrupted()
      this.draw(
        e.code === 4008
          ? 'This game has ended or your seat has expired. Reconnect to open the lobby.'
          : e.reason === 'Resumed'
            ? 'Your seat is open in another tab.'
            : e.code === 4004
              ? 'All four places are taken. Try again when someone leaves.'
              : e.code === 4005
                ? 'Game in progress. Reconnect after the final lap.'
                : 'Connection lost. Reconnect to try again.',
      )
    }
  }
  draw(message = '') {
    const room = this.room
    const me = room?.players[this.slot]
    const drivers = room ? occupied(room) : []
    const minimum = room?.minimum ?? 2
    const host = room && this.slot === (room.host ?? drivers[0])
    const ready = !!me?.ready
    const live = this.roaming && !!room?.start
    this.area.hidden = !this.tagging
    this.area.disabled = !host || ready
    this.area.value = this.tagArea
    this.rounds.parentElement!.hidden = this.roaming || this.tagging
    get('waitFor').hidden = live
    this.rounds.disabled = !host || ready
    this.rounds.value = String(room ? (room.rounds ?? 1) : this.game.rounds)
    this.name.disabled = ready
    this.share.disabled = !room
    get<HTMLButtonElement>('copyLink').disabled = !room
    this.submit.disabled = !room && !!this.socket
    const caption = !room
      ? this.socket
        ? 'Connecting…'
        : 'Reconnect'
      : ready
        ? 'Change selection'
        : live
          ? 'Join drive'
          : 'Ready'
    this.submit.querySelector('span')!.textContent = caption
    this.submit.classList.toggle('primary', !ready)
    text(
      'roomCourse',
      this.tagging
        ? 'Tag · 3 min'
        : this.roaming
          ? 'Free roam'
          : courses[room?.course ?? this.game.course].name,
    )
    for (const b of document.querySelectorAll<HTMLButtonElement>('#waitFor button')) {
      b.disabled = !host
      b.setAttribute('aria-pressed', String(+b.dataset.count! === minimum))
    }
    text('roomNitro', nitroStats(cars[this.car]))
    this.choices.forEach((btn, i) => {
      btn.setAttribute('aria-pressed', String(this.car === i))
      btn.disabled = ready
    })
    const list = get('otherDriver')
    list.replaceChildren()
    if (drivers.length < 2) list.textContent = 'Waiting for friends · 1 / 4'
    else
      for (const slot of drivers) {
        if (slot === this.slot) continue
        const p = room!.players[slot]!
        const item = document.createElement('span')
        item.style.setProperty('--driver', driverColors[slot])
        item.classList.toggle('locked', p.ready)
        const away = live && !p.ready && !!p.name
        item.textContent = (p.name || 'Driver ' + (slot + 1)) + (p.ready ? ' ✓' : away ? ' · Offline' : ' …')
        item.title = p.ready ? cars[p.car].name + ' · Ready' : away ? 'Disconnected' : 'Choosing a car'
        list.append(item)
      }
    text(
      'roomMessage',
      message ||
        (!room
          ? 'Connecting to the grid…'
          : live
            ? 'Drive in progress. Pick a car to join your friends.'
            : ready && minimum > drivers.length
              ? 'Ready · Waiting for ' + (minimum - drivers.length) + ' more to join.'
              : ready
                ? 'You’re ready. Waiting for the other drivers.'
                : this.tagging
                  ? (this.tagArea === 'factory'
                      ? 'Candyworks'
                      : this.tagArea === 'mall'
                        ? 'Mochi Mall only'
                        : 'City streets') + ' · Bump another driver to pass IT. Whoever is IT at zero loses.'
                  : this.roaming
                    ? 'Explore the whole city together. No laps or finish line.'
                    : 'Starts when everyone is ready · ' +
                      (minimum === 4 ? '4' : minimum + '–4') +
                      ' drivers.'),
    )
    get('roomMessage').classList.toggle('problem', !!message)
  }
  rematch() {
    if (this.room && !this.room.players[this.slot]?.ready) this.ready()
    else if (!this.socket) this.connect()
  }
  private ready() {
    if (!this.socket) {
      this.connect(!!this.ticket)
      return
    }
    if (!this.room || this.socket.readyState !== 1) return
    const ready = !this.room.players[this.slot]?.ready
    const name = cleanName(this.name.value)
    const reason = nameError(name)
    if (ready && reason) {
      this.draw(reason)
      this.name.focus()
      return
    }
    if (ready) {
      this.name.value = name
      this.name.blur()
    }
    this.socket.send(
      JSON.stringify({
        type: 'ready',
        ready,
        name,
        car: this.car,
        rounds: Number(this.rounds.value),
        continuous: true,
        roam: this.roaming,
        tag: this.tagging,
        mallOnly: this.tagArea === 'mall',
        factoryOnly: this.tagArea === 'factory',
      }),
    )
  }
}
