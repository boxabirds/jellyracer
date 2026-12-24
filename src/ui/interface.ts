import * as T from 'three/webgpu'
import type { Sound } from '../audio/sound.ts'
import { cars } from '../game/cars.ts'
import { atRailTurn, nextTrain, railBrakeDistance, turnLength, yard } from '../game/railroad.ts'
import { docked, vats, gapRadius } from '../game/works.ts'
import { belts } from '../game/candy.ts'
import type { Gap } from '../game/timing.ts'
import { braking } from '../game/circuit.ts'
import { arcade } from '../game/mall.ts'
import { difficulties, type Game } from '../game/game.ts'
import { angle, distance } from '../game/math.ts'
import { wallDistance } from '../game/collision.ts'
import { valleySpeed } from '../game/ride.ts'
import { driftSpeed, hairpin } from '../game/snow.ts'
import { targetZ, candyTrack } from '../game/skyway.ts'
import { stops } from '../game/tour.ts'
import { climates, lightingModes } from '../game/weather.ts'
import { Records } from '../game/records.ts'
import { validRounds } from '../game/rounds.ts'
import type { Chase } from '../render/camera.ts'
import { Photo } from '../render/photo.ts'
import type { Stage } from '../render/stage.ts'
import { Input } from './controls.ts'
import { bindPowers } from './power-bar.ts'
import { powers, type Power } from '../game/pickups.ts'
import { brakeToStop } from '../game/physics.ts'
import { Pad, navigatePanel, type PadButton } from './pad.ts'
import { icon, type Icon } from './icons.ts'
import { district, Minimap } from './map.ts'
import { guide, paintGuide } from './guide.ts'
import { nitroStats, view } from './view.ts'
import { Friends, invitedRoom } from './friends.ts'
import { faces } from './rivals.ts'
import { inviteURL, newCode, occupied } from '../net/protocol.ts'
import { preferences, preferencesKey } from './preferences.ts'
import { CourseBrowser } from './atlas.ts'
import { CircuitPicker } from './circuits.ts'
import './style.css'
import './friends.css'
import './circuits.css'
import './rivals.css'
import './atlas.css'
import './tag.css'
import { tagHUD, tagResults } from './tag.ts'

type Pane = 'tag' | 'atlas' | 'guide' | 'settings' | 'help' | 'tracks' | 'results' | 'friends' | 'recent'
const renderScales = [1, 0.713, 1, 1.304]
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const show = (id: string, on: boolean) => {
  byId(id).hidden = !on
}
const text = (id: string, value: string) => {
  const el = byId(id)
  if (el.textContent !== value) el.textContent = value
}
const click = (id: string, action: () => void) =>
  byId(id).addEventListener('click', function () {
    this.blur()
    action()
  })
const options = (id: string, names: readonly string[]) => {
  const control = byId<HTMLSelectElement>(id)
  control.innerHTML = names.map((name) => '<option>' + name + '</option>').join('')
  return control
}
const clock = (seconds: number) => {
  const ms = Math.floor(1000 * seconds)
  return (
    Math.floor(ms / 60000) +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
    '.' +
    String(ms % 1000).padStart(3, '0')
  )
}
// Only clock values enter this markup. Player-supplied names always go
// through textContent when building the multiplayer table.
function margin(winningTime: number, winner: boolean, retired: boolean, gap?: Gap) {
  if (retired) return 'DNF'
  if (winner) return clock(winningTime)
  if (!gap) return '—'
  const seconds = Number(gap.seconds).toFixed(2)
  const metres = gap.metres < 10 ? Number(gap.metres).toFixed(1) : Math.round(gap.metres)
  return `+${seconds} s <i>${metres} m</i>`
}
const gapHint = 'At the flag · Time since the winner passed your position and distance behind'
export class Interface {
  readonly input: Input
  readonly pad = new Pad((key) => this.controller(key))
  readonly photo: Photo
  private records = new Records()
  private picker: CircuitPicker
  private atlas: CourseBrowser
  private fromPause = false
  private map: Minimap
  private updatePowers: () => void
  private game: Game
  private chase: Chase
  private stage: Stage
  private sound: Sound
  private friends: Friends
  private tagArea = new URL(location.href).searchParams.get('area') ?? 'city'
  private rivalPos = new T.Vector3()
  private pane?: Pane
  private guideAt = 0
  private lastIcon = ''
  private noteUntil = 0
  private updateAt = 0
  private frames = 0
  private slow = 0
  private fast = 0
  private mapAt = 0
  private previousFocus?: HTMLElement
  private lastMode = ''
  private cursorMode = ''
  private cursorUntil = 0
  private lastUI = ''
  private lastSong = ''
  private radioTimer = 0
  private prompted = false
  private exterior = 0
  mirror?: DOMRect
  quality = 0
  constructor(game: Game, chase: Chase, stage: Stage, sound: Sound) {
    this.game = game
    this.chase = chase
    this.stage = stage
    this.sound = sound
    byId('ui').innerHTML = view
    // Read the compact mirror mount only on layout changes, never in
    // the render loop. Its anchor follows the safe area and lap display.
    const mount = byId('mirrorMount')
    const measure = () => {
      const rect = mount.getBoundingClientRect()
      this.mirror = rect.width ? rect : undefined
    }
    const observer = new ResizeObserver(measure)
    observer.observe(mount)
    observer.observe(byId('rank'))
    window.addEventListener('resize', measure)
    this.updatePowers = bindPowers(game)
    this.map = new Minimap(byId('map'))
    this.input = new Input((code) => this.command(code))
    this.photo = new Photo(stage)
    window.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerType !== 'touch') this.updateCursor(true)
      },
      { capture: true, passive: true },
    )
    this.friends = new Friends(
      game,
      (match) => {
        this.prepareStart()
        game.start(!match.room.roam, match)
        this.selector()
      },
      () => this.lobby(),
      (code, roam, tag) => this.invite(code, roam, tag),
      (code) => this.rooms(false, code),
    )
    click('friends', () => this.rooms())
    click('recentGames', () => this.rooms(true))
    const next = (id: number) => {
      game.select(id)
      this.selector()
    }
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.pane) e.preventDefault()
      if (
        e.key === 'Tab' &&
        !e.shiftKey &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !this.pane &&
        !this.photo.active &&
        (game.racing || game.mode === 'roam')
      ) {
        e.preventDefault()
        if (!e.repeat) this.driverView()
        return
      }
      if (e.key === 'Tab' && this.pane) {
        const els = Array.from(
          byId('panel').querySelectorAll<HTMLElement>('input,button,select,a[href]'),
        ).filter((el) => el.offsetParent !== null)
        if (document.activeElement === els.at(-1) && !e.shiftKey) {
          els[0].focus()
          e.preventDefault()
        } else if (document.activeElement === els[0] && e.shiftKey) {
          els.at(-1)?.focus()
          e.preventDefault()
        }
      }
    })
    window.addEventListener('blur', () => {
      if (!game.online && !this.photo.active && !this.pane && game.mode !== 'garage') this.open('settings')
    })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.input.clear()
        if (!game.online && !this.photo.active && game.mode !== 'garage' && !this.pane) this.open('settings')
      }
    })
    click('prev', () => next(game.selected - 1))
    click('next', () => next(game.selected + 1))
    for (const btn of document.querySelectorAll<HTMLButtonElement>('.dot'))
      btn.onclick = () => {
        btn.blur()
        next(+btn.dataset.id!)
      }
    const rules = byId('tagRules').textContent!
    const chooseArea = (area: string) => {
      this.tagArea = ['mall', 'factory'].includes(area) ? area : 'city'
      for (const id of ['City', 'Mall', 'Factory'])
        byId('tag' + id).setAttribute('aria-pressed', String(this.tagArea === id.toLowerCase()))
      const plant = this.tagArea === 'factory'
      text(
        'tagVenue',
        '3 minutes · ' +
          (plant ? 'Candyworks factory' : this.tagArea === 'mall' ? 'Inside Mochi Mall' : 'City streets'),
      )
      text(
        'tagRules',
        plant
          ? 'Bump a driver to pass IT. Tip stacks to block pursuit. Cross green bridges or hit the ramps at 70 km/h. No tagging when frozen or tagging back for 3 seconds.'
          : rules,
      )
    }
    chooseArea(this.tagArea)
    for (const id of ['City', 'Mall', 'Factory']) click('tag' + id, () => chooseArea(id.toLowerCase()))
    click('tag', () => this.open('tag'))
    click('startTag', () => this.start(true, true))
    click('tagFriends', () => this.invite(undefined, false, true))
    click('roam', () => this.start(false))
    click('race', () => this.open('tracks'))
    click('challenge', () => {
      if (game.online?.room.roam) {
        void this.friends.shareLink().then(() => this.note(byId('driveKey').textContent!))
      } else this.start(true)
    })
    click('audio', () => this.mute())
    click('radio', () => this.radioButton())
    click('keys', () => this.open('help'))
    click('settings', () => this.open('settings'))
    click('photo', () => this.enterPhoto())
    click('exitPhoto', () => this.exitPhoto())
    click('closer', () => this.photo.move(0, 0, -0.126))
    click('wider', () => this.photo.move(0, 0, 0.126))
    click('savePhoto', () => this.savePhoto())
    const exposure = byId<HTMLInputElement>('exposure')
    exposure.oninput = () => {
      this.photo.exposure = +exposure.value * 0.1
      stage.dirty = true
    }
    click('course', () => this.open('tracks'))
    click('stars', () => this.open('guide'))
    click('mapWrap', () => this.open('guide'))
    byId('guidePane').addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-target]')
      if (!button || button.disabled) return
      const id = Number(button.dataset.target)
      if (id === -3) game.recover()
      else if (id === -2) {
        game.tour.reset()
        this.saveTour()
      } else if (id >= 0) {
        game.tour.pick(id)
        this.note(game.tour.target < 0 ? 'Route cleared' : stops[id].name)
      }
      this.close()
    })
    try {
      const saved = Number(localStorage.getItem('jellyracer.v1.stars')) || 0
      stops.forEach((_, i) => {
        if (saved & (1 << i)) game.tour.found.add(i)
      })
    } catch {
      /* Private windows can disable storage. */
    }
    click('close', () => this.close())
    click('home', () => this.garage())
    click('back', () => this.garage())
    click('resume', () => this.close())
    click('reset', () => game.recover())
    click('changeView', () => this.driverView())
    click('wipe', () => this.command('KeyE'))
    click('regain', () => game.recover())
    // A second finger on the boost button must work while holding gas.
    byId('nitro').addEventListener('pointerdown', (event) => {
      if (event.button === 0) game.boost()
    })
    // A keyboard or assistive click has no preceding pointer press.
    byId('nitro').addEventListener('click', (event) => {
      if (!event.detail) game.boost()
    })
    click('again', () => this.rematch())
    click('restart', () => {
      this.prepareStart()
      game.restart()
    })
    byId('shade').addEventListener('click', (e) => {
      if (e.target === byId('shade') && this.pane !== 'results') this.close()
    })
    this.picker = new CircuitPicker(
      game,
      () => this.selector(),
      () => this.savePreferences(),
    )
    this.atlas = new CourseBrowser(
      game,
      this.records,
      clock,
      () => this.selector(),
      () => this.savePreferences(),
    )
    click('browseCity', () => this.open('atlas'))
    click('openAtlas', () => this.open('atlas'))
    click('previews', () => this.open(game.mode === 'garage' ? 'tracks' : 'guide'))
    click('atlasRace', () => this.start(true))
    click('atlasRoam', () => this.start(false))
    click('atlasResume', () => this.close())
    click('atlasPin', () => {
      if (game.mode !== 'roam') return
      const id = this.atlas.selected
      if (game.tour.course === id) game.tour.pick(-1)
      else {
        game.route(id)
        game.tour.driveTo(id, game.circuit)
        this.selector()
      }
      this.close()
      this.note(game.tour.destination?.name ?? 'Route cleared')
    })
    click('startRace', () => this.start(true))
    click('inviteCircuit', () => {
      this.close()
      this.invite()
    })
    click('nextCircuit', () => {
      const next = this.records.next(game.course)
      this.garage()
      if (next >= 0) game.route(next)
      this.selector()
      this.open('tracks')
    })
    const weather = options('climate', climates)
    const weatherOn = byId<HTMLInputElement>('weatherOn')
    weatherOn.onchange = () => {
      game.weather.enabled = weatherOn.checked
      weather.disabled = !weatherOn.checked
    }
    weather.onchange = () => {
      game.weather.preset = weather.selectedIndex
    }
    const lighting = options('lighting', lightingModes)
    lighting.onchange = () => {
      game.weather.lighting = lighting.selectedIndex
    }
    const difficulty = options('level', difficulties)
    difficulty.onchange = () => {
      game.difficulty = difficulty.selectedIndex
    }
    const camera = byId<HTMLSelectElement>('camera')
    camera.onchange = () => {
      if (chase.view !== 2) this.exterior = chase.view
      chase.view = camera.selectedIndex
      this.prompted = false
    }
    const quality = byId<HTMLSelectElement>('quality')
    quality.onchange = () => {
      this.quality = quality.selectedIndex
      stage.resize(renderScales[this.quality])
    }
    const volume = byId<HTMLInputElement>('volume')
    volume.oninput = () => {
      sound.volume = +volume.value / 100
      if (!sound.enabled && sound.volume > 0) this.mute()
    }
    const { radio } = sound
    const music = byId<HTMLInputElement>('music')
    music.onchange = () => {
      if (music.checked && !sound.enabled) this.mute()
      radio.setEnabled(music.checked)
      void sound.unlock()
    }
    const musicVolume = byId<HTMLInputElement>('musicVolume')
    musicVolume.oninput = () => {
      if (!sound.enabled && +musicVolume.value > 0) this.mute()
      radio.setVolume(+musicVolume.value / 100)
    }
    const monitor = byId<HTMLInputElement>('monitor')
    monitor.onchange = () => show('fps', monitor.checked)
    const vibration = byId<HTMLInputElement>('vibration')
    vibration.checked = this.pad.vibration
    vibration.onchange = () => {
      this.pad.vibration = vibration.checked
    }
    const motion = byId<HTMLInputElement>('motion')
    motion.checked = stage.motionBlur = !matchMedia('(prefers-reduced-motion: reduce)').matches
    motion.onchange = () => {
      stage.motionBlur = motion.checked
    }
    try {
      const prefs = preferences()
      this.volumeIcon()
      if (Number.isInteger(prefs.pace) && difficulties[prefs.pace]) game.difficulty = prefs.pace
      if (validRounds(prefs.rounds)) game.rounds = prefs.rounds
      if (typeof prefs.weather === 'boolean') game.weather.enabled = prefs.weather
      if (Number.isInteger(prefs.climate) && climates[prefs.climate]) game.weather.preset = prefs.climate
      if (Number.isInteger(prefs.quality) && renderScales[prefs.quality]) {
        quality.selectedIndex = this.quality = prefs.quality
        if (this.quality) stage.resize(renderScales[this.quality])
      }
      if (typeof prefs.motion === 'boolean') motion.checked = stage.motionBlur = prefs.motion
      if (typeof prefs.vibration === 'boolean') vibration.checked = this.pad.vibration = prefs.vibration
      if (Number.isInteger(prefs.lighting) && lightingModes[prefs.lighting]) {
        game.weather.lighting = prefs.lighting
        game.weather.night = +(prefs.lighting === 1)
      }
      chase.view = [0, 1, 2].includes(prefs.view) ? prefs.view : +(prefs.wide === true)
      this.exterior = chase.view === 2 ? +(prefs.wide === true) : chase.view
      monitor.checked = prefs.monitor === true
      show('fps', monitor.checked)
    } catch {
      /* Use defaults if the browser does not provide local storage. */
    }
    byId('settingsPane').addEventListener('change', () => this.savePreferences())
    radio.onChange = () => this.radioDisplay()
    this.radioDisplay()
    const recommended = this.records.next()
    if (recommended > 0 && !invitedRoom() && !new URL(location.href).searchParams.has('map'))
      game.route(recommended)
    const params = new URL(location.href).searchParams
    const rounds = Number(params.get('rounds'))
    if ((!invitedRoom() || params.has('host')) && validRounds(rounds)) game.rounds = rounds
    this.selector()
    const invite = invitedRoom()
    if (document.documentElement.hasAttribute('data-portable')) {
      show('recentGames', false)
      byId('friends').title = 'Open the online game to race a friend'
      byId('friends').querySelector('span')!.textContent = 'Race online ↗'
    } else if (invite) {
      this.invite(params.has('host') ? undefined : invite, false, params.get('tag') === '1')
    }
    if (!invite && params.get('mode') === 'tag') this.open('tag')
    else if (!invite && params.get('view') === 'city') this.open('atlas')
  }
  private rooms(recent = false, missing = '') {
    if (document.documentElement.hasAttribute('data-portable')) return this.invite()
    this.friends.history((code) => this.invite(code), missing)
    this.open('recent')
    byId('panel').scrollTop = 0
    if (recent) byId('recentList').querySelector<HTMLButtonElement>('.rejoinRoom')?.focus()
    else if (matchMedia('(pointer: fine)').matches) {
      const field = byId<HTMLInputElement>('inviteCode')
      field.focus()
      if (missing) field.select()
    }
  }
  private invite(code?: string, roam = false, tag = false) {
    if (document.documentElement.hasAttribute('data-portable')) {
      const url = inviteURL('https://jellyracer.away.software', newCode())
      url.searchParams.set('host', '1')
      if (tag) url.searchParams.set('tag', '1')
      if (tag) url.searchParams.set('area', this.tagArea)
      url.searchParams.set('course', String(this.game.course))
      url.searchParams.set('car', String(this.game.selected))
      url.searchParams.set('rounds', String(this.game.rounds))
      window.open(url.href, '_blank', 'noopener,noreferrer')
      return
    }
    this.friends.open(code, roam, tag, this.tagArea)
    this.open('friends')
  }
  private lobby() {
    if (this.pane) this.close(false)
    this.game.park()
    this.selector()
    this.open('friends')
    this.friends.draw()
  }
  private rematch() {
    if (this.game.online) {
      this.lobby()
      this.friends.rematch()
    } else this.start(true, !!this.game.tag)
  }
  private savePreferences() {
    const prefs = {
      muted: !this.sound.enabled,
      volume: this.sound.volume,
      music: this.sound.radio.enabled,
      musicVolume: this.sound.radio.volume,
      view: this.chase.view,
      wide: this.chase.inside ? this.exterior === 1 : this.chase.far,
      pace: this.game.difficulty,
      rounds: this.game.rounds,
      quality: this.quality,
      motion: this.stage.motionBlur,
      monitor: byId<HTMLInputElement>('monitor').checked,
      vibration: this.pad.vibration,
      lighting: this.game.weather.lighting,
      weather: this.game.weather.enabled,
      climate: this.game.weather.preset,
    }
    try {
      localStorage.setItem(preferencesKey, JSON.stringify(prefs))
    } catch {
      /* Retain in memory. */
    }
  }
  private enterPhoto() {
    this.fromPause = this.pane === 'settings'
    if (this.fromPause) this.close()
    this.input.clear()
    this.photo.open(this.game.player)
    this.game.paused = true
    this.updateCursor()
    byId('ui').classList.add('photographing')
    show('photoUI', true)
    byId<HTMLInputElement>('exposure').value = '0'
    text('photoHint', 'Drag to orbit · Scroll or pinch to zoom')
  }
  private exitPhoto() {
    this.photo.close()
    this.input.clear()
    this.game.paused = false
    byId('ui').classList.remove('photographing')
    show('photoUI', false)
    if (this.fromPause) this.open('settings')
  }
  private savePhoto() {
    this.photo.request((ok) =>
      text('photoHint', ok ? 'PNG ready · Check your downloads' : 'Unable to save this photo'),
    )
  }
  private mute() {
    this.sound.toggle()
    this.volumeIcon()
    this.savePreferences()
  }
  private volumeIcon() {
    const on = this.sound.enabled
    const btn = byId('audio')
    btn.title = on ? 'Mute sound (M)' : 'Enable sound (M)'
    btn.setAttribute('aria-label', btn.title)
    btn.innerHTML = icon(on ? 'sound' : 'mute')
    byId<HTMLInputElement>('volume').value = String(this.sound.volume * 100)
  }
  private radioButton() {
    const { sound } = this
    const { radio } = sound
    if (radio.driving && radio.playing) {
      radio.next()
      return
    }
    const turnOn = !radio.playing
    if (turnOn && !sound.enabled) this.mute()
    radio.setEnabled(turnOn)
    void sound.unlock()
    this.savePreferences()
  }
  private radioDisplay() {
    const { radio } = this.sound
    const button = byId('radio')
    const song = radio.driving && radio.playing ? (radio.current?.title ?? '') : ''
    button.classList.toggle('playing', radio.playing)
    button.classList.toggle('tuned', !!song)
    const label = song
      ? 'Jelly FM · ' + song + ' · Next song (N)'
      : radio.playing
        ? 'Turn music off'
        : 'Play Jelly FM'
    button.title = label
    button.setAttribute('aria-label', label)
    byId('radioAction').innerHTML = icon(song ? 'skip' : radio.playing ? 'pause' : 'play')
    text('nowPlaying', song)
    show('nowPlaying', !!song)
    byId<HTMLInputElement>('music').checked = radio.enabled
    const slider = byId<HTMLInputElement>('musicVolume')
    slider.value = String(Math.round(radio.volume * 100))
    slider.disabled = !radio.enabled
    text('musicLevel', slider.value + '%')
    if (song === this.lastSong) return
    this.lastSong = song
    window.clearTimeout(this.radioTimer)
    show('radioToast', !!song)
    if (song) {
      text('radioToast', song)
      this.radioTimer = window.setTimeout(() => show('radioToast', false), 3200)
    }
  }
  private selector() {
    const { selected, circuit } = this.game
    const car = cars[selected]
    text('model', car.name)
    const traits = [car.drive ? 'AWD' : 'RWD', car.cylinders === 10 ? 'V10' : 'Turbo I' + car.cylinders]
    byId('specs').innerHTML = [...traits, car.top + ' km/h'].join('<i></i>')
    text('garageNitro', nitroStats(car))
    byId('nitro').title = nitroStats(car) + ' (Space)'
    text('courseName', circuit.name)
    text(
      'length',
      this.game.rounds > 1 ? this.game.rounds + ' laps' : (circuit.length / 1000).toFixed(2) + ' km',
    )
    document
      .querySelectorAll<HTMLButtonElement>('.dot')
      .forEach((el, i) => el.setAttribute('aria-pressed', String(i === selected)))
  }
  poll(dt: number) {
    const { pad, photo, game } = this
    if (this.pane === 'atlas') this.atlas.live(performance.now())
    if (game.online && this.pane === 'guide' && performance.now() >= this.guideAt) {
      this.guideAt = performance.now() + 200
      paintGuide(game)
    }
    pad.read(!!this.pane || (!photo.active && game.mode === 'garage'))
    if (game.onlineActive && this.pane) return brakeToStop(game.player)
    if (photo.active && (pad.steer || pad.lift || pad.throttle || pad.brake)) {
      photo.move(dt * pad.steer * 1.82, dt * pad.lift * 1.26, dt * (pad.brake - pad.throttle))
    }
    return this.input.drive(pad)
  }
  private controller(button: PadButton) {
    if (button === 'Menu' || button === 'B') {
      if (button === 'Menu' && this.game.onlineActive && !this.pane) {
        this.open('settings')
        return
      }
      this.command('Escape')
      return
    }
    if (this.photo.active) {
      if (button === 'A') this.savePhoto()
      if (button === 'RB') this.exitPhoto()
      if (button === 'Left' || button === 'Right') {
        const exposure = byId<HTMLInputElement>('exposure')
        exposure.stepUp(button === 'Left' ? -1 : 1)
        exposure.dispatchEvent(new Event('input'))
      }
      return
    }
    if (this.pane) {
      if (this.pane === 'atlas' && (button === 'LB' || button === 'RB'))
        this.atlas.command(button === 'LB' ? 'ArrowLeft' : 'ArrowRight')
      else if (this.pane === 'atlas' && button === 'View') this.close()
      else if (
        this.pane === 'tracks' &&
        (button === 'LB' ||
          button === 'RB' ||
          (!(document.activeElement instanceof HTMLSelectElement) &&
            (button === 'Left' || button === 'Right')))
      ) {
        this.picker.step(button === 'Right' || button === 'RB' ? 1 : -1)
        byId('startRace').focus({ preventScroll: true })
      } else if (this.pane === 'guide' && button === 'View') this.close()
      else if (this.pane === 'help' && (button === 'Up' || button === 'Down'))
        byId('panel').scrollBy(0, button === 'Down' ? 94 : -94)
      else navigatePanel(byId('panel'), button)
      return
    }
    const choices: Partial<Record<PadButton, string>> =
      this.game.mode === 'garage'
        ? {
            A: 'Enter',
            X: 'KeyF',
            Y: 'KeyQ',
            LB: 'ArrowLeft',
            RB: 'ArrowRight',
            Left: 'ArrowLeft',
            Right: 'ArrowRight',
            View: 'Slash',
            R3: 'KeyJ',
          }
        : {
            A: this.game.mode === 'roam' && this.pad.rear ? 'Enter' : 'Space',
            Y: 'KeyC',
            L3: 'KeyB',
            Up: this.pad.rear ? 'Digit4' : 'KeyR',
            Down: this.pad.rear ? 'Digit2' : 'KeyT',
            Left: this.pad.rear ? 'Digit1' : 'Slash',
            Right: this.pad.rear ? 'Digit3' : 'KeyM',
            R3: 'KeyN',
            View: 'KeyG',
            RB: 'KeyH',
          }
    const code = choices[button]
    if (code) this.command(code)
  }
  private driverView() {
    if (this.chase.coated) return
    if (this.chase.view !== 2) this.exterior = this.chase.view
    this.chase.view = this.chase.view === 2 ? this.exterior : 2
    this.prompted = false
    this.savePreferences()
  }
  private command(code: string) {
    const { game, chase } = this
    if (this.photo.active) {
      if (code === 'Escape' || code === 'KeyH') this.exitPhoto()
      if (code === 'Enter') this.savePhoto()
      return
    }
    if (code === 'KeyH' && !game.online && (!this.pane || this.pane === 'settings')) {
      this.enterPhoto()
      return
    }
    if (code === 'KeyM') {
      this.mute()
      return
    }
    void this.sound.unlock()
    if (this.pane) {
      if (
        code === 'Escape' ||
        (code === 'KeyP' && this.pane === 'settings' && !game.online) ||
        (code === 'KeyQ' && this.pane === 'tracks') ||
        (code === 'KeyG' && (this.pane === 'guide' || this.pane === 'atlas'))
      )
        this.close()
      else if (this.pane === 'atlas') this.atlas.command(code)
      else if (this.pane === 'tracks') {
        if (code === 'KeyG') return this.open('atlas')
        if (['ArrowLeft', 'KeyA', 'ArrowRight', 'KeyD'].includes(code)) {
          this.picker.step(code === 'ArrowRight' || code === 'KeyD' ? 1 : -1)
          byId('startRace').focus({ preventScroll: true })
        }
        if (code === 'Enter' || code === 'Space') this.start(true)
      } else if (this.pane === 'tag' && (code === 'Enter' || code === 'Space')) this.start(true, true)
      else if (code === 'Enter' && this.pane === 'results') this.rematch()
      return
    }
    if (code === 'Escape' || code === 'KeyP') {
      if (!game.online) this.open('settings')
    } else if (code === 'Slash') this.open('help')
    else if (game.online && (code === 'KeyT' || code === 'KeyL')) this.note('Weather and lighting are shared')
    else if (code === 'KeyT') {
      game.weather.preset = game.weather.enabled ? (game.weather.preset + 1) % climates.length : 0
      game.weather.enabled = true
      this.savePreferences()
      this.note(climates[game.weather.preset])
    } else if (code === 'KeyL') {
      game.weather.lighting = (game.weather.lighting + 1) % lightingModes.length
      this.note(lightingModes[game.weather.lighting] + ' lighting')
      this.savePreferences()
    } else if (game.mode === 'garage') {
      if (code === 'KeyG') return this.open('atlas')
      if (code === 'KeyJ') return this.rooms()
      if (code === 'KeyQ') {
        this.open('tracks')
        return
      }
      if (/^Digit\d$/.test(code) && cars[+code[5] - 1]) game.select(+code[5] - 1)
      if (['ArrowLeft', 'KeyA'].includes(code)) game.select(game.selected - 1)
      if (['ArrowRight', 'KeyD'].includes(code)) game.select(game.selected + 1)
      if (['KeyF', 'KeyW', 'KeyS', 'ArrowUp', 'ArrowDown'].includes(code)) this.start(false)
      if (code === 'Enter') this.open('tracks')
      if (code === 'Space') this.start(true)
      this.selector()
    } else if (code === 'Space') game.boost()
    else if (/^(Digit|Numpad)[1234]$/.test(code)) {
      const id = (Number(code.at(-1)) - 1) as Power
      if (!game.usePower(id) && !game.powers.kit.stock[id]) this.note('Collect ' + powers[id].toLowerCase())
    } else if (code === 'KeyN') this.sound.radio.next()
    else if (code === 'KeyG') this.open('guide')
    else if (code === 'KeyR') game.recover()
    else if (code === 'KeyC' && !chase.coated) {
      if (chase.view !== 2) this.exterior = chase.view
      chase.view = (chase.view + 1) % 3
      this.prompted = false
      this.savePreferences()
    } else if (code === 'KeyE' || code === 'KeyB') {
      game.wipers.toggle()
      this.prompted = true
      this.note(game.wipers.active ? 'Wipers on' : 'Wipers off')
    } else if (code === 'Enter' && game.mode === 'roam' && !game.online) this.start(true)
  }
  private prepareStart() {
    if (this.pane) this.close(false)
    // Close home controls immediately, even between display refreshes.
    show('garage', false)
    show('github', false)
    this.noteUntil = 0
    this.lastMode = ''
  }
  private start(race: boolean, tag = false) {
    if (this.game.onlineActive) return
    this.prepareStart()
    if (tag) this.game.startTag(this.tagArea === 'mall', this.tagArea === 'factory')
    else this.game.start(race)
  }
  private garage() {
    this.close(false)
    this.friends.leave()
    this.noteUntil = 0
    this.game.park()
    this.selector()
  }
  private open(pane: Pane) {
    const { game } = this
    this.input.clear()
    this.previousFocus = document.activeElement as HTMLElement
    if (this.pane === 'atlas') this.atlas.close()
    this.pane = pane
    this.updateCursor()
    game.paused = pane !== 'results' && !game.online
    byId('shade').classList.toggle('podium', pane === 'results')
    if (pane === 'guide') {
      byId('guidePane').innerHTML = guide(game)
      paintGuide(game)
    }
    if (pane === 'tracks') this.picker.open(this.records, clock)
    for (const name of [
      'tag',
      'atlas',
      'guide',
      'settings',
      'help',
      'tracks',
      'results',
      'friends',
      'recent',
    ])
      show(name + 'Pane', name === pane)
    show('openAtlas', pane === 'tracks' || (pane === 'guide' && !game.tag))
    show('previews', pane === 'atlas')
    byId('previews').querySelector('span')!.textContent =
      game.mode === 'garage' ? 'Previews' : game.racing ? 'My route' : 'Jelly stars'
    const title = {
      tag: 'Tag',
      atlas: 'City & surrounds',
      friends: 'Game lobby',
      recent: 'Play with friends',
      guide: game.tag
        ? game.factoryOnly
          ? 'Tag · Candyworks'
          : game.mallOnly
            ? 'Tag · Mochi Mall'
            : 'Tag · Live map'
        : game.racing
          ? 'My route'
          : 'Explore',
      settings: game.mode === 'garage' || game.online ? 'Settings' : 'Paused',
      tracks: 'Choose circuit',
      help: 'Controls',
      results: 'Race results',
    }
    text('title', title[pane])
    const settingsIcon = byId('close')
    show('photo', pane === 'settings' && !game.online)
    show('liveNotice', !!game.online)
    const drive = !!game.online?.room.roam
    show('shareDrive', drive)
    if (game.online)
      text(
        'liveNotice',
        (game.tag ? 'Tag' : drive ? 'Free roam' : 'The race') +
          ' is live. Your car will brake while settings are open.',
      )
    show('restart', !game.online)
    if (pane === 'help')
      for (const el of byId('helpPane').querySelectorAll<HTMLElement>('[data-solo]'))
        el.hidden = !!game.online
    for (const id of ['weatherOn', 'lighting', 'level']) byId<HTMLSelectElement>(id).disabled = !!game.online
    byId<HTMLInputElement>('weatherOn').checked = game.weather.enabled
    byId<HTMLSelectElement>('climate').disabled = !!game.online || !game.weather.enabled
    byId('home').querySelector('span')!.textContent = drive
      ? 'Leave drive'
      : game.online
        ? game.tag
          ? 'Leave Tag'
          : 'Leave race'
        : 'Garage'
    show('pauseBtns', game.mode !== 'garage')
    show('shade', true)
    settingsIcon.focus({ preventScroll: true })
    if (pane === 'tag') byId('startTag').focus({ preventScroll: true })
    if (pane === 'atlas') this.atlas.open()
    if (pane === 'tracks') byId('startRace').focus({ preventScroll: true })
    byId<HTMLSelectElement>('climate').selectedIndex = game.weather.preset
    byId<HTMLSelectElement>('lighting').selectedIndex = game.weather.lighting
    byId<HTMLSelectElement>('level').selectedIndex = game.difficulty
    byId<HTMLSelectElement>('camera').selectedIndex = this.chase.view
    byId<HTMLInputElement>('volume').value = String(this.sound.volume * 100)
    if (pane === 'results') {
      show('nextCircuit', false)
      byId('again').querySelector('span')!.textContent = 'Rematch'
      byId('again').classList.add('primary')
      byId('again').focus({ preventScroll: true })
      byId('resultsPane').classList.toggle('tagResults', !!game.tag)
      if (game.tag) return tagResults(game)
      const { rounds, passed } = game.lap
      const length = game.circuit.gates.length * rounds
      const detail = rounds > 1 ? rounds + ' laps' : game.player.spec.name
      if (game.online) {
        const { room } = game.online
        const winner = room.players[room.winner]
        byId('title').innerHTML = icon(game.wonGame ? 'trophy' : 'flag') + '<span></span>'
        byId('title').querySelector('span')!.textContent = game.wonGame
          ? 'You win!'
          : winner
            ? winner.name + ' wins'
            : 'No finishers'
        text('resultTime', room.noFinish ? 'DNF' : clock(room.time))
        byId('resultMeta').innerHTML = `
          <div class="resultCourse">${game.circuit.name} · ${detail}</div>
          <div class="record" id="duelTitle"></div>
          <div class="resultRow">${icon('flag')}Your gates<strong>${passed} / ${length}</strong></div>
          <div class="resultRow">${icon('next')}Top speed<strong>${Math.round(game.topSpeed * 3.6)} km/h</strong></div>
          <div class="resultRow">${icon('tire')}Longest drift<strong>${Math.round(game.driftBest)} m</strong></div>`
        text(
          'duelTitle',
          room.noFinish
            ? 'All drivers left the track'
            : room.offTrack !== undefined && room.players[room.offTrack]
              ? room.players[room.offTrack]!.name + ' left the track · DNF'
              : 'Winning time · You placed ' + game.place + ' of ' + occupied(room).length,
        )
        const standings = document.createElement('div')
        standings.id = 'standings'
        for (const [i, slot] of (room.order ?? occupied(room)).entries()) {
          const p = room.players[slot]
          if (!p) continue
          const row = document.createElement('div')
          row.classList.toggle('you', slot === game.online.slot)
          const name = document.createElement('span')
          name.textContent = i + 1 + '  ' + p.name
          const vehicle = document.createElement('small')
          vehicle.textContent = cars[p.car].name
          const gap = document.createElement('em')
          gap.title = gapHint
          gap.innerHTML = margin(
            room.time,
            slot === room.winner,
            !!room.retired?.includes(slot),
            room.gaps?.[slot],
          )
          row.append(name, vehicle, gap)
          standings.append(row)
        }
        byId('duelTitle').after(standings)
        return
      }
      if (game.out) {
        text('title', 'Off the track')
        text('resultTime', 'DNF')
        byId('resultMeta').innerHTML =
          `<div class="resultCourse">${game.circuit.name} · Pro</div><div class="record">Lap ${game.lap.round} of ${rounds}</div><p>Brake before a banked turn. Cross the edge on Pro and the race ends here.</p>`
        return
      }
      const time = game.lap.finish
      const splits = game.lap.bestSplits()
      const improved = this.records.finish(game.course, splits, game.wonGame ? game.racePace : -1)
      const record = this.records.list[game.course].time
      if (game.wonGame) this.offerCircuit()
      const order = game.soloOrder
      const first = order[0].lap
      text('resultTime', clock(first.finish || time))
      const summary = !game.wonGame && time ? 'Your time ' + clock(time) : detail
      const medal = game.wonGame ? icon('trophy') : icon('flag')
      const standings = order
        .map(({ slot, car, retired, topSpeed }, i) => {
          const gap = margin(first.finish, i === 0, !!retired, game.gaps?.[slot])
          return `<div class="${slot ? '' : 'you'}" style="--tag:${game.driverColor(slot)}">
        <b>${i + 1}</b>${slot ? faces[slot - 1] : icon('wheel')}
        <strong>${game.driverName(slot)}</strong><small>${car.spec.name}</small>
        <span class="peak" title="Top speed">${Math.round(topSpeed * 3.6)} km/h</span><em title="${gapHint}">${gap}</em></div>`
        })
        .join('')
      const lapTime = !splits.length
        ? 'Winning time · You placed ' + game.place + ' of ' + order.length
        : rounds > 1
          ? (improved ? 'New best lap' : 'Best lap') + ' · ' + clock(splits.at(-1)!)
          : improved
            ? 'New personal best'
            : 'Personal best · ' + clock(record)
      byId('title').innerHTML =
        medal + (game.wonGame ? ' You win!' : ' ' + game.driverName(order[0].slot) + ' wins')
      byId('resultMeta').innerHTML = `
        <div class="resultCourse">${game.circuit.name} · ${summary}</div>
        <div class="record">${lapTime}${game.wonGame ? ' · ' + difficulties[game.racePace] + ' trophy' : ''}</div>
        <div id="soloOrder" aria-label="Race standings">${standings}</div>
        <div class="resultRow">${icon('next')}Top speed<strong>${Math.round(game.topSpeed * 3.6)} km/h</strong></div>
        <div class="resultRow">${icon('tire')}Longest drift<strong>${Math.round(game.driftBest)} m</strong></div>
        <div class="resultRow">${icon('star')}Jelly bumps<strong>${game.playerBumps}</strong></div>`
    }
  }
  private offerCircuit() {
    const next = this.records.next(this.game.course)
    show('nextCircuit', true)
    byId('again').classList.remove('primary')
    const button = byId('nextCircuit')
    button.innerHTML = icon(next < 0 ? 'trophy' : 'arrow') + '<span></span>'
    button.querySelector('span')!.textContent =
      next < 0 ? 'View trophies' : 'Next · ' + this.picker.name(next)
    button.focus({ preventScroll: true })
  }
  private close(home = true) {
    if ((this.pane === 'results' || this.pane === 'friends') && home) {
      this.friends.leave()
      this.game.park()
      this.selector()
    }
    if (this.pane === 'atlas') this.atlas.close()
    this.pane = undefined
    this.game.paused = false
    show('shade', false)
    this.previousFocus?.blur()
    this.input.clear()
  }
  private saveTour() {
    let mask = 0
    for (const id of this.game.tour.found) mask |= 1 << id
    try {
      localStorage.setItem('jellyracer.v1.stars', String(mask))
    } catch {
      /* Progress remains in memory. */
    }
  }
  star(id: number) {
    this.saveTour()
    const tour = this.game.tour
    this.note(
      tour.complete
        ? 'All eight stars collected!'
        : stops[id].name + '  ·  ' + tour.found.size + ' / ' + stops.length,
    )
    this.noteUntil = this.game.time + 2.35
  }
  note(message: string) {
    text('note', message)
    this.noteUntil = this.game.time + 1.45
  }
  newLap() {
    const { lap } = this.game
    this.note((lap.finalLap ? 'Final lap' : 'Lap ' + lap.round) + ' · Last ' + clock(lap.previousLapTime))
    this.noteUntil = this.game.time + 2.5
  }
  gate(number: number) {
    const { course, lap } = this.game
    const existing = this.records.list[course].splits[number - 1]
    const prefix = 'Gate ' + number + ' · '
    if (this.game.online) {
      if (!this.game.opponents.length) return this.note('Gate ' + number)
      const next = this.game.opponents.reduce((a, b) => (a.lap.distance >= b.lap.distance ? a : b))
      const metres = Math.round(lap.distance - next.lap.distance)
      this.note(prefix + Math.abs(metres) + ' m ' + (metres >= 0 ? 'ahead' : 'behind'))
      return
    }
    const aiLap = this.game.bestRival?.lap
    if (existing) {
      const delta = lap.splits[lap.passed - 1] - lap.lapStart - existing
      this.note(prefix + (delta < 0 ? '−' : '+') + Math.abs(delta).toFixed(2) + ' s vs best')
    } else if (!aiLap) {
      this.note('Gate ' + number)
    } else if (aiLap.passed >= lap.passed) {
      this.note(prefix + (lap.splits[lap.passed - 1] - aiLap.splits[lap.passed - 1]).toFixed(2) + ' s behind')
    } else {
      const lead = Math.round(lap.distance - aiLap.distance)
      this.note(prefix + (lead > 0 ? lead + ' m ahead' : 'Side by side'))
    }
  }
  private tourRoute() {
    const { tour, player } = this.game
    const path = tour.path
    const selected = tour.target
    const target = tour.destination ?? stops[selected]
    if (!target || path.length < 2) return
    let node = path[1]
    let turn = angle(Math.atan2(node.x - player.x, player.z - node.z) - player.heading)
    let meters = distance(player, node)
    if (Math.abs(turn) < 0.53) {
      for (let i = 2; i < path.length; i++) {
        const next = path[i]
        const bend = angle(Math.atan2(next.x - node.x, node.z - next.z) - player.heading)
        if (Math.abs(bend) > 0.442) {
          turn = bend
          break
        }
        turn = 0
        meters += distance(node, next)
        node = next
      }
    }
    const sign: Icon =
      Math.abs(turn) > 2.411
        ? 'uturn'
        : Math.abs(turn) > 0.423
          ? 'turn'
          : node === target
            ? tour.destination
              ? 'flag'
              : 'star'
            : 'straight'
    this.direction(sign, turn < 0, target.name, meters, false)
  }
  private floorRoute() {
    const { player: p, lap, railTime } = this.game
    const { lift } = candyTrack.production!
    const vat = vats[0]
    const target = candyTrack.at(lift).pos
    const s = this.game.racing ? lap.s : lift - (p.x - target.x)
    const crossing = lift - (vat.x - target.x)
    const remaining = p.x - vat.x
    const speed = Math.max(0, -p.vx)
    if (!this.game.racing && (Math.abs(p.z - vat.z) > 14 || remaining < -vat.r)) {
      const via = this.game.liftPath[1] ?? target
      const turn = angle(Math.atan2(via.x - p.x, p.z - via.z) - p.heading)
      const ahead = Math.abs(turn) < 0.41
      return this.direction(
        ahead ? 'straight' : Math.abs(turn) > 2.42 ? 'uturn' : 'turn',
        turn < 0,
        'SUGAR LIFT',
        distance(p, via),
        false,
      )
    }
    if (p.lift > 0.26) return this.direction('straight', false, 'AIRBORNE', p.lift.toFixed(1) + ' m', false)
    if (s > crossing - 61 && remaining > -gapRadius) {
      const eta = Math.max(0, remaining - gapRadius) / Math.max(speed, 8)
      const aligned =
        docked(vat, railTime + eta) && docked(vat, railTime + eta + Math.min(1, 27 / Math.max(1, speed)))
      if (aligned)
        return this.direction(
          'straight',
          false,
          'BRIDGE OPEN',
          remaining <= gapRadius ? 'Cross now' : remaining - gapRadius,
          false,
        )
      return this.direction(
        'straight',
        false,
        'VAT JUMP',
        speed >= 18 ? 'Keep speed' : '70 km/h or wait',
        speed < 18,
      )
    }
    if (s > crossing - 6) {
      const brake = speed > 27 && lift - s < (speed ** 2 - 24 ** 2) / 22 + 20 && !p.glued
      return this.direction(
        'turn',
        false,
        brake ? 'Brake to 85 km/h' : 'SUGAR LIFT',
        Math.max(0, lift - s),
        brake,
      )
    }
    const bend = candyTrack.sections.find((q) => q.name === 'Cold storage')!
    const metres = Math.max(0, (s < bend.end ? bend.start : bend.end + 12) - s)
    const brake = p.groundSpeed > 34 && metres < (p.groundSpeed ** 2 - 30 ** 2) / 22 + 19 && !p.glued
    this.direction(
      'turn',
      true,
      brake ? 'Brake to 110 km/h' : s < bend.end ? 'STORAGE LEFT' : 'VATS LEFT',
      metres < 1 ? 'Turn now' : metres,
      brake,
    )
  }
  private skylineRoute() {
    const { player, lap } = this.game
    const r = player.ride
    const skyway = r?.track ?? lap.circuit.track!
    const s = r?.s ?? lap.s
    let goal = skyway.sections.find((p) => p.end > s && p.start < skyway.exit && p.kind !== 'road')
    if (r?.air) {
      if (r.air.cause === 'train') this.direction('reset', false, 'TRAIN HIT', 'Rejoining', true)
      else if (r.air.eliminated) this.direction('flag', false, 'OFF TRACK', 'DNF', true)
      else this.direction('reset', false, 'RECOVERING', 0, false)
      return
    }
    if (r?.jump) {
      if (r.crest) {
        this.direction('straight', false, 'AIRBORNE', Math.max(0, r.lift).toFixed(1) + ' m', false)
        return
      }
      if (skyway.dive) {
        const aim = r.intercept()
        const label = aim.inside
          ? 'ON TARGET'
          : Math.abs(aim.x) > 10
            ? aim.x < 0
              ? 'STEER RIGHT'
              : 'STEER LEFT'
            : aim.z < targetZ
              ? 'AIR BRAKE'
              : 'SHORT JUMP'
        this.direction(
          Math.abs(aim.x) > 10 ? 'turn' : 'straight',
          aim.x > 0,
          label,
          Math.max(0, r.height),
          label === 'AIR BRAKE',
        )
        return
      }
      this.direction('straight', false, 'AIRBORNE', Math.max(0, goal ? goal.end - s : 0), false)
      return
    }
    if (skyway.fork?.rail) {
      const { start, end } = skyway.fork
      const time = this.game.railTime
      if (s < skyway.entry + 35 && !skyway.closed) {
        this.direction('straight', false, 'SIGNAL BRIDGE', Math.max(0, skyway.entry - s), false)
        return
      }
      if (skyway.closed && s > end && !goal) {
        this.direction('straight', false, 'FIZZY JUNCTION', Math.max(0, skyway.exit - s), false)
        return
      }
      if (s > end && s < skyway.cityExit + 36 && !skyway.closed) {
        this.direction(
          'straight',
          false,
          lap.finalLap ? 'CITY FINISH' : 'BACK TO CITY',
          Math.max(0, skyway.cityExit - s),
          false,
        )
        return
      }
      if (s > skyway.cityExit && !skyway.closed && !goal) {
        this.direction('straight', false, 'SAKURA QUAY', Math.max(0, skyway.exit - s), false)
        return
      }
      if (r && ((s <= start && start - s < 510) || (r.outside && atRailTurn(skyway.fork, s)))) {
        const distance = yard.z - player.z
        const train = nextTrain(yard.east, time) < 3.5 && distance < 45
        const braking =
          player.groundSpeed > 15 &&
          distance - yard.turnRadius <=
            railBrakeDistance(player.groundSpeed, player.driveRatio, this.game.weather.water)
        const label = train
          ? 'TRAIN NEAR'
          : distance < 17
            ? 'SAVE 2 KM'
            : braking
              ? 'SLOW FOR RAILS'
              : 'SAVE 2 KM · ' + Math.round(distance) + ' m'
        this.direction('fork', false, label, '', braking || train, 'rail')
        return
      }
      if (s > start && s < end && r) {
        if (!r.outside) {
          const toTurn = end - turnLength - s
          const brake =
            player.groundSpeed > 15 &&
            toTurn > 0 &&
            toTurn < railBrakeDistance(player.groundSpeed, player.driveRatio, this.game.weather.water)
          const leaving = s > end - 140 || brake
          const entering = s < start + turnLength
          const eta = nextTrain(player.x, time)
          const danger = eta < 2.8
          if (danger && !leaving) {
            this.direction(
              entering ? 'turn' : 'straight',
              false,
              'TRAIN NEAR',
              'Watch tracks',
              true,
              'tracks',
            )
            return
          }
          this.direction(
            entering || leaving ? 'turn' : 'straight',
            false,
            danger
              ? 'TRAIN NEAR'
              : brake
                ? 'BRAKE FOR RIGHT'
                : leaving
                  ? 'REJOIN ROAD'
                  : entering
                    ? 'RAIL SHORTCUT'
                    : 'TWIN TRACKS',
            Math.max(0, toTurn),
            danger || brake,
          )
        } else {
          const east = player.x > (yard.west + yard.east) * 0.5
          const gap = east ? yard.z - player.z : player.z - yard.z
          if (gap > -8 && gap < 175) {
            const eta = nextTrain(east ? yard.east : yard.west, time)
            const danger = eta < 4
            this.direction('straight', false, danger ? 'TRAIN NEAR' : 'CROSSING', Math.max(0, gap), danger)
          } else {
            const part = r.point.section
            this.direction(
              part.turn ? 'turn' : 'straight',
              part.turn < 0,
              part.name.toUpperCase(),
              Math.max(0, (part.end - s) / skyway.fork.rail.ratio),
              false,
            )
          }
        }
        return
      }
    } else if (skyway.fork) {
      const { start, coast, end } = skyway.fork
      if (s < skyway.entry + 44) {
        this.direction('straight', false, 'CANDYWORKS', skyway.entry + 44 - s, false)
        return
      }
      if (skyway.production && s >= skyway.production.exit && s < start - 55) {
        const brake = !!r && r.v > 27 && !player.glued
        this.direction('turn', false, 'SUGAR LIFT', brake ? 'Brake to 85 km/h' : 'Hairpin right', brake)
        return
      }
      if (s > start - 55 && s < start) {
        this.direction('fork', false, 'CHOOSE A BELT', '', false, 'fork')
        return
      }
      if (s >= start && s < end) {
        if (s >= coast) this.direction('straight', false, 'MERGE', end - s, false)
        else {
          const velocity = (r?.outside ? belts.outside : belts.inside).velocity
          this.direction(
            'turn',
            false,
            r?.outside ? 'MINT · FAST' : 'PINK · SHORT',
            (velocity > 0 ? '+' : '−') + Math.abs(velocity) + ' m/s',
            false,
            r?.outside ? 'mint' : 'pink',
          )
        }
        return
      }
    }
    if (skyway.rural && s < skyway.entry + 106) {
      this.direction('straight', false, skyway.bridgeName.toUpperCase(), skyway.entry + 106 - s, false)
      return
    }
    if (!goal) {
      this.direction('straight', false, 'BACK TO SAKURA', Math.max(0, skyway.exit - s), false)
      return
    }
    if (goal.kind === 'ramp' && goal.name === 'Cloud climb')
      goal = skyway.sections.find((p) => p.kind === 'loop')!
    if (goal.kind === 'ramp' && goal.name === 'Daybreak')
      goal = skyway.sections.find((p) => p.name === 'Lantern bend')!
    if (goal.name === 'Pearl Bridge' && goal.end - s < 194)
      goal = skyway.sections.find((p) => p.kind === 'spiral')!
    const ahead = goal.start - s
    const held = player.glued && player.glue * player.groundSpeed > goal.end - s
    if (held && (goal.kind === 'turn' || (goal.kind === 'tunnel' && goal.turn))) {
      this.direction(
        'turn',
        goal.turn < 0,
        goal.turn < 0 ? 'TURN LEFT' : 'TURN RIGHT',
        ahead > 0 ? ahead : goal.end - s,
        false,
      )
      return
    }
    if (goal.kind === 'spiral') {
      const speed = player.groundSpeed * 3.6
      const brake = !held && speed > 146 && ahead < (speed ** 2 - 130 ** 2) / 220 + 36
      this.direction(
        'turn',
        false,
        brake ? 'Brake to 130 km/h' : 'SPIRAL RIGHT',
        ahead > 0 ? ahead : goal.end - s,
        brake,
      )
      return
    }
    if (skyway.dive && goal.kind === 'jump') {
      const kph = player.groundSpeed * 3.6
      this.direction(
        'straight',
        false,
        kph > 202 ? 'BRAKE TO 180' : kph < 150 ? 'SPEED UP · 155' : 'AIM FOR THE RING',
        ahead,
        kph > 202,
      )
      return
    }
    if (skyway.alpine) {
      const pin = hairpin(goal)
      const side = goal.turn < 0 ? 'LEFT' : 'RIGHT'
      const speed = player.groundSpeed * 3.6
      const limit = 5 * Math.round(0.72 * (pin ? driftSpeed(goal.radius) : Math.sqrt(9.3 * goal.radius)))
      const brake = speed > limit + 9 && ahead < (speed ** 2 - limit ** 2) / 203 + 39
      const warning = !player.glued && r && r.snow > 0.38 && ahead > 60
      const label = brake
        ? 'Brake to ' + limit + ' km/h'
        : warning
          ? 'SNOW · LOW GRIP'
          : pin && ahead < 64 && !player.glued
            ? 'DRIFT ' + side
            : pin
              ? 'HAIRPIN ' + side
              : side + ' · ' + limit + ' km/h'
      this.direction('turn', goal.turn < 0, label, ahead > 0 ? ahead : goal.end - s, brake || !!warning)
      return
    }
    const limit = skyway.country
      ? 5 * Math.round(valleySpeed(goal.radius) * 0.72)
      : goal.radius > 140
        ? 172
        : 154
    const arc = goal.kind === 'turn' || (goal.kind === 'tunnel' && !!goal.turn)
    const speed = player.groundSpeed * 3.6
    const brake = arc && speed > limit + 7 && ahead < (speed ** 2 - limit ** 2) / 238 + 40
    const min =
      (!held && (goal.kind === 'loop' || goal.kind === 'roll')) || goal.name === 'Harbour jump' ? goal.min : 0
    let label = goal.name.toUpperCase()
    let metres = ahead > 0 ? ahead : goal.end - s
    if (brake) label = 'Brake to ' + limit + ' km/h'
    else if (min && ahead > 0 && ahead < 250 && speed < min + 6) label = 'Speed up · ' + min + ' km/h'
    else if (goal.name === 'Harbour jump' && ahead < 0) label = 'JUMP · ' + min + ' KM/H'
    else if (arc && skyway.country) label = (goal.turn < 0 ? 'LEFT · ' : 'RIGHT · ') + limit + ' km/h'
    else if (arc) label = goal.turn < 0 ? 'BANK LEFT' : 'BANK RIGHT'
    if (!arc && goal.kind !== 'loop' && goal.kind !== 'roll' && goal.kind !== 'jump')
      metres = Math.min(metres, Math.max(0, lap.goal.s - s) || metres)
    this.direction(
      arc ? 'turn' : goal.kind === 'loop' || goal.kind === 'roll' ? 'loop' : 'straight',
      goal.turn < 0,
      label,
      metres,
      brake,
    )
  }
  private route() {
    const { game } = this
    const { lap, circuit, player } = game
    if (game.rejoin.cause) {
      const { sign, left, text } = game.rejoin.directions(player)
      const label = game.rejoin.ramp
        ? circuit.track?.rural
          ? 'FIND THE BRIDGE'
          : 'FIND THE RAMP'
        : game.rejoin.cause === 'wrong'
          ? 'WRONG WAY'
          : game.rejoin.cause === 'missed'
            ? 'MISSED GATE ' + (lap.next + 1)
            : 'OFF COURSE'
      this.direction(sign, left, label, text, false)
      return
    }
    if (player.ride && lap.detour) {
      this.direction(
        'straight',
        false,
        'OFF COURSE',
        game.online ? 'Follow road to city' : 'R · Back to track',
        false,
      )
      return
    }
    if (player.onFloor && circuit.track?.candy) return this.floorRoute()
    if (lap.detour && this.lastUI) return
    if (circuit.mall && !lap.next && lap.off < 12 && Math.cos(player.heading) > 0.6) {
      if (player.z > arcade.front) {
        this.direction('straight', false, 'MALL ENTRANCE', player.z - arcade.front, false)
        return
      }
      if (player.z > arcade.front - 65) {
        this.direction('straight', false, 'JELLY STACKS', 'Dodge them', false)
        return
      }
    }
    if (
      circuit.skyline &&
      (player.ride ||
        (lap.s < circuit.track!.entry &&
          !lap.missed &&
          lap.off < 14 &&
          Math.cos(player.heading - circuit.track!.approach.heading) > 0.37))
    ) {
      this.skylineRoute()
      return
    }
    const gate = lap.goal,
      corner = circuit.corners[lap.next]
    const error = angle(Math.atan2(gate.x - player.x, player.z - gate.z) - player.heading)
    let sign: Icon = 'straight',
      meters = distance(player, gate),
      label = 'CHECKPOINT',
      left = false
    if (Math.abs(error) > 2.28) {
      sign = 'uturn'
      label = 'TURN AROUND'
      left = error < 0
    } else if (corner && corner.s - lap.s > -4) {
      meters = distance(player, corner)
      sign = 'turn'
      left = corner.turn < 0
      label = left ? 'TURN LEFT' : 'TURN RIGHT'
      const plan = braking(lap, player, game.weather.water * (1 - game.roof(player)))
      if (plan.brake) label = 'Brake to ' + Math.round(plan.target * 3.6) + ' km/h'
      else if (meters < 22 + Math.max(0, player.speed) * 0.32) label = left ? 'LEFT NOW' : 'RIGHT NOW'
    } else if (!corner) {
      label = lap.finalLap ? 'FINISH' : 'NEXT LAP'
      sign = lap.finalLap ? 'flag' : 'straight'
    }
    this.direction(sign, left, label, meters, label.startsWith('Brake'))
  }
  private direction(
    sign: Icon,
    left: boolean,
    label: string,
    instruction: number | string,
    brake: boolean,
    belt?: 'fork' | 'mint' | 'pink' | 'rail' | 'tracks',
  ) {
    byId('navigation').classList.toggle('brake', brake)
    byId('navigation').classList.toggle('detour', typeof instruction === 'string' && !belt)
    byId('navigation').classList.toggle('now', label.endsWith(' NOW'))
    const detail = typeof instruction === 'string' ? instruction : Math.round(instruction) + ' m'
    const id = sign + Number(left) + label + detail
    if (id !== this.lastUI) {
      const caption = document.createElement('small')
      caption.textContent = label
      if (belt) byId('navigation').dataset.belt = belt
      else delete byId('navigation').dataset.belt
      if (belt === 'fork' || belt === 'rail') {
        const options = document.createElement('span')
        options.className = 'beltOptions'
        options.innerHTML =
          belt === 'rail' ? '<b>↑ Power-ups</b><b>Rails →</b>' : '<b>← Fast</b><b>Short →</b>'
        byId('nextTurn').replaceChildren(caption, options)
      } else byId('nextTurn').replaceChildren(caption, detail)
      this.lastUI = id
    }
    if (this.lastIcon !== sign + Number(left)) {
      byId('guidance').innerHTML = icon(sign, left ? 'flip' : '')
      this.lastIcon = sign + Number(left)
    }
  }
  resumeTimer(t: number) {
    this.updateAt = t
    this.frames = this.slow = this.fast = 0
  }
  // Resizing the WebGPU surface after rendering discards the frame waiting
  // to be presented. Adjust the resolution before the camera and draw pass.
  prepareFrame(t: number) {
    const { game, stage } = this
    this.frames++
    if (t - this.updateAt >= 600) {
      const fps = (1000 * this.frames) / (t - this.updateAt)
      text('fps', Math.round(fps) + ' FPS')
      this.frames = 0
      this.updateAt = t
      if (this.quality === 0 && !game.paused && t > 2700) {
        this.slow = fps < 53 ? this.slow + 1 : 0
        this.fast = fps > 58.6 ? this.fast + 1 : 0
        if ((fps < 43 || this.slow >= 2) && stage.scale > 0.663) {
          stage.resize(Math.max(0.66, stage.scale - 0.083))
          this.slow = 0
        } else if (this.fast >= 6 && stage.scale < 1) {
          stage.resize(Math.min(1, stage.scale + 0.037))
          this.fast = 0
        }
      }
    }
  }
  updateCursor(moved = false) {
    // Input can arrive between a mode change and the first rendered frame.
    // Always use the live driving state, including for the movement itself.
    const { game } = this
    const mode =
      (game.racing || game.mode === 'roam') && !this.pane && !this.photo.active && !game.paused
        ? game.mode
        : ''
    if (this.cursorMode !== mode) {
      this.cursorMode = mode
      this.cursorUntil = 0
    }
    const now = performance.now()
    if (moved && mode) this.cursorUntil = now + 1800
    const hidden = !!mode && now >= this.cursorUntil
    const classes = document.documentElement.classList
    if (classes.contains('drivingIdle') !== hidden) classes.toggle('drivingIdle', hidden)
  }
  draw(t: number) {
    const { game, stage } = this,
      { viewCar: player, mode } = game
    const driving = mode !== 'garage' && mode !== 'results'
    this.updateCursor()
    if (this.lastMode !== mode) {
      this.lastMode = mode
      if (mode === 'countdown' || mode === 'garage' || mode === 'roam') this.prompted = false
      show('garage', mode === 'garage')
      show('github', mode === 'garage')
      show('hud', driving)
      show('buttons', mode !== 'results')
      show('raceInfo', game.racing && !game.tag)
      show('tagInfo', !!game.tag)
      show('tagHUD', !!game.tag)
      show('guidance', !game.tag)
      show('nextTurn', !game.tag)
      byId('hud').classList.toggle('tagging', !!game.tag)
      if (game.tag) {
        byId('navigation').classList.remove('detour', 'brake', 'now')
        delete byId('navigation').dataset.belt
        show('regain', false)
      }
      show('roundInfo', game.racing && game.lap.rounds > 1)
      show('roamInfo', !game.racing)
      if (mode === 'roam')
        byId('challenge').innerHTML = game.online
          ? icon('share') + '<span id="driveInvite"></span>'
          : icon('flag') + ' Race rivals'
      show('reset', game.canRecover)
      show('navigation', game.racing)
      byId('settings').innerHTML = icon(driving && !game.online ? 'pause' : 'gear')
      byId('settings').title = game.online
        ? game.online.room.roam
          ? 'Settings · Drive stays live'
          : game.tag
            ? 'Settings · Tag stays live'
            : 'Settings · Race stays live'
        : driving
          ? 'Pause (Esc)'
          : 'Settings (Esc)'
      byId('settings').setAttribute('aria-label', byId('settings').title)
      if (mode === 'results') {
        if (this.pane) this.close(false)
        this.open('results')
      }
    }
    show('note', this.noteUntil > game.time && mode !== 'countdown' && mode !== 'results')
    if (!driving) return
    const { coated, view } = this.chase
    const cockpit = coated || view === 2
    show('wipe', cockpit)
    const toggle = byId('changeView')
    if (
      toggle.getAttribute('aria-pressed') !== String(cockpit) ||
      toggle.hasAttribute('disabled') !== coated
    ) {
      toggle.toggleAttribute('disabled', coated)
      byId('hud').classList.toggle('cockpit', cockpit)
      toggle.setAttribute('aria-pressed', String(cockpit))
      toggle.title = coated
        ? 'Camera locked while syrup clears'
        : cockpit
          ? 'Return to chase view (Tab)'
          : 'Driver view (Tab)'
      toggle.setAttribute('aria-label', toggle.title)
    }
    const wipe = byId('wipe')
    if (wipe.getAttribute('aria-pressed') !== String(game.wipers.active))
      wipe.setAttribute('aria-pressed', String(game.wipers.active))
    if (
      !this.prompted &&
      (coated || (game.difficulty === 2 && this.chase.inside && game.weather.rain > 0.23)) &&
      mode !== 'countdown' &&
      !game.wipers.active
    ) {
      this.prompted = true
      const prompt = coated ? 'Clear syrup' : 'Wipers'
      this.note(
        matchMedia('(any-pointer: coarse)').matches
          ? coated
            ? 'Tap wipers to clear syrup'
            : 'Tap the wiper button'
          : document.documentElement.classList.contains('usingPad')
            ? prompt + ' · click left stick'
            : prompt + ' · press E',
      )
      this.noteUntil = game.time + (coated ? 2.5 : 3.5)
    }
    const watching = game.watching
    byId('hud').classList.toggle('spectating', !!watching)
    const recover = mode === 'race' && game.canRecover && game.lap.offerRecovery
    show('regain', recover)
    if (recover) text('recoverKey', document.documentElement.classList.contains('usingPad') ? '↑' : 'R')
    const kph = Math.round(player.groundSpeed * 3.6)
    text('speed', String(kph))
    text('gear', player.gear === -1 ? 'R' : String(player.gear))
    text('revInfo', Math.round(player.rpm / 50) * 50 + ' RPM')
    const { nitro } = game
    this.updatePowers()
    const armed = mode === 'countdown' && !this.pane && (this.input.held('Space') || this.pad.nitroHeld)
    const state = armed ? 'armed' : nitro.remaining ? 'active' : nitro.cooldown ? 'refill' : 'ready'
    const button = byId('nitro')
    if (button.dataset.state !== state) {
      button.dataset.state = state
      button.setAttribute('aria-disabled', String(!nitro.ready))
      button.setAttribute(
        'aria-label',
        armed
          ? 'Nitro armed for race start'
          : nitro.ready
            ? 'Activate nitro (Space)'
            : nitro.remaining
              ? 'Nitro active'
              : 'Nitro recharging',
      )
      text('nitroLabel', nitro.remaining ? player.spec.nitro.multiplier + '×' : 'Nitro')
    }
    text(
      'nitroTime',
      armed
        ? 'Armed'
        : nitro.remaining
          ? (Math.ceil(nitro.remaining * 10) / 10).toFixed(1) + 's'
          : nitro.cooldown
            ? Math.ceil(nitro.cooldown) + 's'
            : document.documentElement.classList.contains('usingPad')
              ? 'A'
              : 'Space',
    )
    byId('charge').style.transform = 'scaleX(' + nitro.charge.toFixed(3) + ')'
    byId('rev').setAttribute(
      'stroke-dasharray',
      ((100 * player.rpm) / player.spec.redline).toFixed(2) + ' 100',
    )
    const atStart = mode === 'countdown'
    text(
      'count',
      atStart
        ? String(Math.min(3, Math.ceil(game.countdown)))
        : game.racing && game.countdown > -0.76
          ? 'GO!'
          : '',
    )
    text('drift', game.driftTimer > 0 && game.drift >= 1 ? 'Drift  ' + Math.round(game.drift) + ' m' : '')
    if (game.tag) tagHUD(game, this.chase.rear)
    else if (game.racing) {
      const lap = game.viewLap
      if (lap.rounds > 1) text('roundInfo', 'Lap ' + lap.round + ' / ' + lap.rounds)
      text(
        'gates',
        'Gate ' + Math.min(game.lap.next + 1, game.circuit.gates.length) + ' / ' + game.circuit.gates.length,
      )
      text('place', String(game.place))
      const fieldSize = game.online
        ? (game.online.room.order?.length ?? game.drivers.length)
        : game.soloRivals.length + 1
      text('fieldSize', '/ ' + fieldSize)
      text('time', clock(game.timer))
      if (game.online && watching) {
        text('gates', 'DNF')
        this.direction(
          'flag',
          false,
          'WATCHING',
          game.online.room.players[watching.slot]?.name ?? 'Leader',
          false,
        )
      } else this.route()
    } else {
      show('navigation', !!player.ride || player.onFloor || game.tour.path.length > 1)
      if (player.onFloor) this.floorRoute()
      else if (player.ride) this.skylineRoute()
      else this.tourRoute()
      if (game.online) text('driveInvite', game.drivers.length + '/4 · Invite')
      text('trip', (game.roamingDistance / 1000).toFixed(2) + ' km')
      text('starTotal', game.tour.found.size + ' / ' + stops.length)
    }
    if (t - this.mapAt >= 30) {
      this.map.draw(game)
      this.mapAt = t
      text(
        'district',
        player.ride?.track.alpine
          ? player.ride.point.section.name + ' · ' + Math.round(player.ride.height) + ' m'
          : (player.ride?.point.section.name ??
              (!player.onFloor && game.roof(player) > 0.4 ? 'Mochi Mall' : district(player.x, player.z))),
      )
    }
    const aim = byId('landingAim')
    const ride = game.viewCar.ride
    aim.hidden = true
    if (ride?.jump && !ride.crest && ride.track.dive && !this.chase.rear && ride.height > 8) {
      const hit = ride.intercept()
      const point = this.rivalPos.set(hit.x, 0.35, hit.z).project(stage.camera)
      if (point.z > 0 && point.z < 1 && Math.abs(point.y) < 0.95 && Math.abs(point.x) < 0.97) {
        aim.hidden = false
        aim.classList.toggle('clear', hit.inside)
        aim.style.left = (point.x + 1) * 50 + '%'
        aim.style.top = (1 - point.y) * 50 + '%'
      }
    }
    // Screen-space separation keeps labels readable when cars line up.
    const labels: { x: number; y: number; width: number }[] = []
    // Keep floating names clear of the compass and the tag-back timer.
    const portrait = innerWidth <= 690 && innerHeight >= innerWidth
    const clearY = (portrait ? 202 : 111) + (game.tag && !byId('tagBack').hidden ? 66 : 0)
    // Anchor IT above its roof first. Only move the smaller runner labels.
    const priority = game.tag
      ? game.tag.it === game.slot
        ? 3
        : game.opponents.findIndex((d) => d.slot === game.tag?.it)
      : -1
    for (let pass = 0; pass <= 3; pass++) {
      const i = priority < 0 || pass > priority ? pass : pass === 0 ? priority : pass - 1
      const local = i === 3
      const tag = byId(local ? 'ownTag' : i ? 'rival' + (i + 1) : 'rival')
      const peer =
        local &&
        game.drivers.length > 1 &&
        (game.tag ? game.tag.it === game.slot : game.countdown > 0.7) &&
        !this.chase.inside &&
        !this.chase.rear
          ? { car: player, slot: game.online?.slot ?? 0 }
          : (game.soloRivals[i] ?? game.opponents[i])
      if (!peer || game.soloRivals[i]?.retired || (!local && peer.car === game.viewCar)) {
        tag.hidden = true
        continue
      }
      const { car: rival, slot } = peer
      const it = game.tag?.it === slot
      const carPos = this.rivalPos.set(rival.x, rival.elevation + rival.height, rival.z)
      const rise = it ? 1.78 : 2.24
      if (rival.ride) carPos.addScaledVector(rival.ride.up, rise)
      else carPos.y += rise
      carPos.project(stage.camera)
      const dx = rival.x - stage.camera.position.x,
        dz = rival.z - stage.camera.position.z
      const range = Math.max(0.01, Math.hypot(dx, dz))
      const view = game.viewCar
      tag.hidden = !(
        (game.racing || (game.mode === 'roam' && (game.online || game.tour.target >= 0))) &&
        carPos.z < 1 &&
        carPos.z > 0 &&
        Math.abs(carPos.x) < 0.93 &&
        carPos.y < 0.82 &&
        carPos.y > -0.95 &&
        distance(rival, view) < (it ? 220 : 112) &&
        !game.powers.obscured(view, rival) &&
        (it ||
          (view.ride && rival.ride
            ? view.ride.track === rival.ride.track && Math.abs(view.ride.s - rival.ride.s) < 78
            : wallDistance(
                stage.camera.position.x,
                stage.camera.position.z,
                dx / range,
                dz / range,
                range,
                -0.36,
              ) >= range))
      )
      if (tag.hidden) continue
      const name = local ? 'You' : game.driverName(slot)
      const solo = !game.online && !local
      tag.classList.toggle('soloTag', solo)
      if (tag.classList.contains('isIt') !== it) {
        tag.classList.toggle('isIt', it)
        tag.lastElementChild!.outerHTML = icon(it ? 'tagArrow' : 'down')
      }
      text(
        local ? 'ownName' : i ? 'rivalName' + (i + 1) : 'rivalName',
        it ? (local ? 'IT' : name + ' · IT') : name,
      )
      tag.style.setProperty('--tag', it ? '#ffed49' : game.driverColor(slot))
      const width = Math.min(
        innerWidth * 0.34,
        (innerWidth <= 930 ? 20 + name.length * 8 : 30 + name.length * 10) + (solo ? 21 : 0) + (it ? 32 : 0),
      )
      const x = Math.round(
        Math.max(width / 2, Math.min(innerWidth - width / 2, (carPos.x + 1) * innerWidth * 0.5)),
      )
      let y = Math.round((1 - carPos.y) * innerHeight * 0.5)
      const spacing = game.tag ? (innerWidth <= 930 ? 45 : 56) : 36
      while (labels.some((t) => Math.abs(x - t.x) < (width + t.width) * 0.5 && Math.abs(y - t.y) < spacing))
        y -= spacing + 1
      if (
        game.tag &&
        !it &&
        (y < clearY ||
          (game.countdown > -0.76 && Math.abs(x - innerWidth * 0.5) < width / 2 + innerHeight * 0.09))
      ) {
        tag.hidden = true
        continue
      }
      labels.push({ x, y, width })
      tag.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-87%)'
    }
  }
}
