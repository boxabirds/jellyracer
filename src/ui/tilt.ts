import { clamp, damp } from '../game/math.ts'

type PermissionEvent = { requestPermission?: () => Promise<string> }
const rad = Math.PI / 180
// Convert the Earth's vertical into the screen's lateral axis. The two
// mobile sensor conventions report opposite signs for a stationary phone.
export function bankFromGravity(x: number, y: number, z: number, rotation: number) {
  const length = Math.hypot(x, y, z)
  if (!(length > 3 && length < 18)) return
  const s = Math.sin(rotation * rad)
  const c = Math.cos(rotation * rad)
  const top = x * s + y * c
  const polarity = Math.sign(Math.abs(top) > Math.abs(z) ? top : z)
  return Math.asin(clamp(((-x * c + y * s) * polarity) / length, -1, 1)) / rad
}
export function bankFromAngles(beta: number, gamma: number, rotation: number) {
  const side =
    Math.cos(beta * rad) * Math.sin(gamma * rad) * Math.cos(rotation * rad) +
    Math.sin(beta * rad) * Math.sin(rotation * rad)
  return Math.asin(clamp(side, -1, 1)) / rad
}
export function steeringFromBank(degrees: number) {
  const amount = clamp((Math.abs(degrees) - 2.4) / 22)
  return Math.sign(degrees) * amount * (0.78 + 0.22 * amount)
}
export class Tilt {
  private source = ''
  private center = 0
  private rotation = 0
  private bank = 0
  private sampleTime = -Infinity
  private enabled = false
  private timeout = 0
  private change = 0
  private checkbox = document.getElementById('tilt') as HTMLInputElement
  private help = document.getElementById('tiltHelp')!
  private recenter = document.getElementById('recenter')!
  constructor() {
    const touch = navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches
    document.getElementById('tiltSettings')!.hidden = !touch
    this.checkbox.onchange = () => {
      if (this.checkbox.checked) void this.enable()
      else this.stop()
    }
    this.recenter.onclick = () => {
      this.source = ''
      this.sampleTime = -Infinity
      this.help.textContent = 'Hold the phone in your driving position.'
    }
  }
  private async enable() {
    const motion = window.DeviceMotionEvent as PermissionEvent | undefined
    const orientation = window.DeviceOrientationEvent as PermissionEvent | undefined
    const permission = motion?.requestPermission ? motion : orientation
    if (!isSecureContext) return this.stop('Motion controls need HTTPS.')
    if (!motion && !orientation) return this.stop('Motion sensors are unavailable. Use the arrows to steer.')
    const id = ++this.change
    try {
      // Must be requested directly from the switch gesture in Safari.
      const granted = !permission?.requestPermission || (await permission.requestPermission()) === 'granted'
      if (id !== this.change) return
      if (!granted) return this.stop('Motion access denied. You can still steer with the arrows.')
    } catch {
      if (id === this.change) this.stop('Motion access is blocked. You can still steer with the arrows.')
      return
    }
    this.enabled = true
    this.help.textContent = 'Hold the phone in your driving position.'
    window.addEventListener('devicemotion', this.motion)
    window.addEventListener('deviceorientation', this.orientation)
    this.timeout = window.setTimeout(() => {
      if (!this.source) this.stop('No motion readings. Use the arrows to steer.')
    }, 4000)
  }
  private stop(message = 'Turn your phone like a steering wheel.') {
    ++this.change
    window.clearTimeout(this.timeout)
    window.removeEventListener('devicemotion', this.motion)
    window.removeEventListener('deviceorientation', this.orientation)
    this.checkbox.checked = this.enabled = false
    this.source = ''
    this.sampleTime = -Infinity
    this.recenter.hidden = true
    this.help.textContent = message
  }
  private angle() {
    return screen.orientation?.angle ?? window.orientation ?? 0
  }
  private motion = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity
    if (!a || a.x === null || a.y === null || a.z === null) return
    this.sample('gravity', bankFromGravity(a.x, a.y, a.z, this.angle()))
  }
  private orientation = (e: DeviceOrientationEvent) => {
    if (
      e.beta === null ||
      e.gamma === null ||
      (this.source === 'gravity' && performance.now() - this.sampleTime < 350)
    )
      return
    this.sample('orientation', bankFromAngles(e.beta, e.gamma, this.angle()))
  }
  private sample(source: string, degrees: number | undefined) {
    if (!this.enabled || degrees === undefined || !Number.isFinite(degrees)) return
    const time = performance.now()
    const dt = (time - this.sampleTime) * 0.001
    if (this.source !== source || this.rotation !== this.angle() || dt > 0.9) {
      this.center = this.bank = degrees
      this.rotation = this.angle()
      this.source = source
      this.recenter.hidden = false
      this.help.textContent = 'Tilt left or right to turn. The arrows override tilt.'
    } else this.bank = damp(this.bank, degrees, 20, dt)
    this.sampleTime = time
  }
  get turn() {
    return this.enabled && performance.now() - this.sampleTime < 600
      ? steeringFromBank(this.bank - this.center)
      : 0
  }
}
