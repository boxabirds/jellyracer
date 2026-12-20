import menu from '../../music/menu.mp3?url'
import startingLine from '../../music/starting-line.mp3?url'
import endOfGame from '../../music/end-of-game.mp3?url'
import type { Mode } from '../game/game.ts'
import { clamp } from '../game/math.ts'
import { Rotation } from './rotation.ts'

// Keep the originals as separate media files. The glob imports their URLs,
// so opening the garage does not download an entire album.
const files = import.meta.glob<string>('/music/in-game/*.{mp3,m4a,MP3,M4A}', {
  eager: true,
  query: '?url',
  import: 'default',
})

// Integrated loudness of the original recordings in LUFS. Apply gain at
// playback only. Unknown songs start at unity gain and are always playable.
const loudness: Record<string, number> = {
  'Haphazard Happiness': -17.3,
  'Hippity Happity Hop': -12.3,
  'Light it up': -15,
  Limelight: -16.7,
  Lounge: -15.3,
  'Solaar Power': -11.2,
  Spaghetti: -18,
}
function song(url: string, title: string, lufs = loudness[title] ?? -17) {
  return { url, title, trim: Math.min(1.45, 10 ** ((-17 - lufs) / 20)) }
}
type Song = ReturnType<typeof song>
const cues = {
  garage: song(menu, 'Garage', -18.5),
  countdown: song(startingLine, 'Starting line', -13.1),
  results: song(endOfGame, 'Finish line', -22.9),
}
const playlist = Object.entries(files).map(([path, url]) =>
  song(url, path.slice(path.lastIndexOf('/') + 1, path.lastIndexOf('.'))),
)

type Deck = {
  audio: HTMLAudioElement
  gain?: GainNode
  loaded?: Song
  release?: number
}

export class Radio {
  private decks: Deck[] = [{ audio: new Audio() }, { audio: new Audio() }]
  private active = this.decks[0]
  private rotation = new Rotation(playlist)
  private output?: GainNode
  private mode: Mode = 'garage'
  private paused = false
  private muted = false
  private failures = 0
  private sequence = 0
  private blocked = false
  private running = false
  enabled = true
  volume = 0.64
  current: Song | undefined = cues.garage
  fadeSeconds = 0.22
  onChange = () => {}

  constructor() {
    for (const deck of this.decks) {
      const { audio } = deck
      audio.preload = 'none'
      audio.onended = () => {
        if (deck === this.active && this.driving && audio.ended) this.next()
      }
      audio.ontimeupdate = () => {
        if (deck !== this.active || !this.driving || !this.audible || audio.paused) return
        const left = audio.duration - audio.currentTime
        if (left < 7) this.prime(this.rotation.peek())
        if (left > 0 && left < 0.42 && this.spare.audio.readyState >= 3) this.next()
      }
    }
  }
  get driving() {
    return this.mode === 'race' || this.mode === 'roam'
  }
  get playing() {
    return this.running && this.audible
  }
  get level() {
    return this.volume * (this.driving && this.paused ? 0.58 : 1)
  }
  private get audible() {
    return (
      this.enabled &&
      !this.muted &&
      this.volume > 0 &&
      !document.hidden &&
      !(this.paused && this.mode === 'countdown')
    )
  }
  private get spare() {
    return this.active === this.decks[0] ? this.decks[1] : this.decks[0]
  }
  // Load the short opening cue so the first click can play it immediately.
  // The audio graph is connected during user activation.
  start(muted: boolean) {
    this.muted = muted
    if (this.audible) this.load(this.active, cues.garage)
  }
  connect(ctx: AudioContext, mix: AudioNode) {
    const output = (this.output = ctx.createGain())
    output.gain.value = this.level
    output.connect(mix)
    for (const deck of this.decks) {
      const gain = (deck.gain = ctx.createGain())
      gain.gain.value = deck === this.active ? (this.current?.trim ?? 0) : 0
      ctx.createMediaElementSource(deck.audio).connect(gain).connect(output)
      deck.audio.volume = 1
    }
    this.unlock()
  }
  unlock() {
    if (this.audible && (this.blocked || this.active.audio.paused)) this.refresh()
  }
  setMuted(muted: boolean) {
    this.muted = muted
    this.refresh()
  }
  setEnabled(enabled: boolean) {
    this.enabled = enabled
    if (enabled && this.volume === 0) this.volume = 0.64
    this.refresh()
  }
  setVolume(volume: number) {
    this.volume = clamp(volume)
    this.refresh()
  }
  sync(mode: Mode, paused: boolean, restart = false) {
    if (!restart && this.mode === mode && this.paused === paused) return
    const changed = restart || this.mode !== mode
    this.mode = mode
    this.paused = paused
    if (changed) {
      this.failures = 0
      this.select(mode === 'race' || mode === 'roam' ? this.rotation.next() : cues[mode])
    } else this.refresh()
  }
  next() {
    if (this.driving && this.audible) this.select(this.rotation.next())
  }
  private load(deck: Deck, track: Song) {
    if (deck.loaded === track && !deck.audio.error) return
    deck.loaded = track
    deck.audio.preload = 'auto'
    deck.audio.src = track.url
  }
  private prime(track?: Song) {
    if (track && this.audible && !this.spare.release) this.load(this.spare, track)
  }
  private prepare() {
    if (this.mode === 'garage') this.prime(cues.countdown)
    if (this.mode === 'countdown') this.prime(this.rotation.peek())
  }
  private ramp(deck: Deck, level: number, seconds: number) {
    if (!deck.gain) {
      deck.audio.volume = clamp(level * this.level)
      return
    }
    const param = deck.gain.gain
    const now = deck.gain.context.currentTime
    const value = param.value
    param.cancelScheduledValues(now)
    param.setValueAtTime(value, now)
    param.linearRampToValueAtTime(level, now + seconds)
  }
  private select(track?: Song) {
    const old = this.active
    const incoming = this.spare
    window.clearTimeout(incoming.release)
    incoming.release = undefined
    incoming.audio.pause()
    if (incoming.loaded === track && incoming.audio.readyState) incoming.audio.currentTime = 0
    this.active = incoming
    this.current = track
    this.running = false
    this.blocked = false
    this.sequence++
    this.fadeSeconds = this.driving ? 0.38 : 0.18
    this.ramp(old, 0, this.fadeSeconds)
    old.release = window.setTimeout(
      () => {
        old.release = undefined
        old.audio.pause()
        this.prepare()
      },
      this.fadeSeconds * 1000 + 25,
    )
    if (incoming.gain) {
      incoming.gain.gain.cancelScheduledValues(0)
      incoming.gain.gain.value = 0
    }
    this.refresh()
  }
  private refresh() {
    const track = this.current
    if (!this.output) {
      this.onChange()
      return
    }
    if (!this.audible || !track) {
      this.sequence++
      for (const deck of this.decks) deck.audio.pause()
      this.running = false
      this.onChange()
      return
    }
    const { audio } = this.active
    if (this.output) this.output.gain.setTargetAtTime(this.level, this.output.context.currentTime, 0.018)
    else audio.volume = clamp(this.level * track.trim)
    this.load(this.active, track)
    audio.loop = !this.driving
    this.prepare()
    this.onChange()
    if (!audio.paused && !this.blocked) return
    this.blocked = false
    const request = ++this.sequence
    void audio
      .play()
      .then(() => {
        if (request !== this.sequence) return
        this.running = true
        this.failures = 0
        this.ramp(this.active, track.trim, this.fadeSeconds)
        this.onChange()
      })
      .catch((error: DOMException) => {
        if (request !== this.sequence) return
        this.running = false
        this.blocked = error.name === 'NotAllowedError'
        if (!this.blocked && this.driving && ++this.failures < playlist.length) this.next()
        else this.onChange()
      })
  }
}
