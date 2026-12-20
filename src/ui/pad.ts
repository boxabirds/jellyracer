import { clamp } from '../game/math.ts'

type Controls =
  'A' | 'B' | 'X' | 'Y' | 'LB' | 'RB' | 'View' | 'Menu' | 'Up' | 'Down' | 'Left' | 'Right' | 'L3' | 'R3'
const buttons: (Controls | null)[] = [
  'A',
  'B',
  'X',
  'Y',
  'LB',
  'RB',
  null,
  null,
  'View',
  'Menu',
  'L3',
  'R3',
  'Up',
  'Down',
  'Left',
  'Right',
]
const axis = (v = 0) => Math.sign(v) * clamp((Math.abs(v) - 0.115) / 0.885)

/** Standard layout. Poll during pauses as well, allowing the whole game to be
 * played from a controller after the browser has granted input access. */
export class Pad {
  private device?: Gamepad
  private blocked = false
  private previous = 0
  private navigation = 0
  private repeatAt = 0
  private pulseUntil = 0
  private preferred = false
  private press: (button: Controls) => void
  vibration = true
  steer = 0
  lift = 0
  throttle = 0
  brake = 0
  drift = false
  get nitroHeld() {
    return !!this.device?.buttons[0]?.pressed
  }
  rear = false
  constructor(press: (button: Controls) => void) {
    this.press = press
    window.addEventListener('pointerdown', () => this.prefer(false), { passive: true })
    window.addEventListener('keydown', () => this.prefer(false))
  }
  private prefer(on: boolean) {
    if (on === this.preferred) return
    this.preferred = on
    document.documentElement.classList.toggle('usingPad', on)
  }
  read(navigate: boolean) {
    this.steer = this.lift = this.throttle = this.brake = 0
    this.drift = this.rear = false
    let pads: (Gamepad | null)[] | undefined
    // Embedded browsers can expose this API while denying the permission.
    // In that case keep keyboard, pointer and touch input available.
    if (!this.blocked && document.hasFocus()) {
      try {
        pads = navigator.getGamepads?.()
      } catch {
        this.blocked = true
      }
    }
    let pad: Gamepad | undefined
    if (pads) {
      for (const p of pads) {
        if (p?.mapping === 'standard' && p.connected !== false) {
          pad = p
          break
        }
      }
    }
    if (!pad) {
      if (this.device) document.documentElement.classList.remove('hasPad')
      this.device = undefined
      this.previous = this.navigation = 0
      this.prefer(false)
      return
    }
    if (!this.device) document.documentElement.classList.add('hasPad')
    this.device = pad
    this.steer = axis(pad.axes[0])
    this.lift = -axis(pad.axes[1])
    this.throttle = pad.buttons[7]?.value || 0
    this.brake = pad.buttons[6]?.value || 0
    this.drift = !!pad.buttons[2]?.pressed
    this.rear = !!pad.buttons[4]?.pressed
    let held = 0
    for (let i = 0; i < buttons.length; i++) if (pad.buttons[i]?.pressed) held |= 1 << i
    const now = performance.now()
    const x = Math.abs(this.steer),
      y = Math.abs(this.lift)
    if (held || x + y > 0.18 || this.throttle + this.brake > 0.1) this.prefer(true)
    if (navigate && Math.max(x, y) > 0.61) {
      const i = x > y ? (this.steer < 0 ? 14 : 15) : this.lift > 0 ? 12 : 13
      held |= 1 << i
    }
    const direction = held & 0xf000
    let fresh = held & ~this.previous
    if (navigate && direction && direction === this.navigation && now > this.repeatAt) {
      fresh |= direction
      this.repeatAt = now + 117
    } else if (direction !== this.navigation) this.repeatAt = now + 391
    this.navigation = direction
    this.previous = held
    for (let i = 0; i < buttons.length; i++) {
      const key = buttons[i]
      if (key && fresh & (1 << i)) this.press(key)
    }
  }
  // Respect the active input device and let a strong impact finish before
  // a sequence of small contacts can overwrite it.
  pulse(heavy: number, light: number, ms: number) {
    const rumble = this.device?.vibrationActuator
    if (!this.preferred || !this.vibration || !rumble?.playEffect) return
    const now = performance.now()
    if (now < this.pulseUntil && heavy < 0.4) return
    this.pulseUntil = now + ms * 0.74
    void rumble
      .playEffect('dual-rumble', { duration: ms, strongMagnitude: clamp(heavy), weakMagnitude: clamp(light) })
      .catch(() => {})
  }
}
export type PadButton = Controls

/** Move through visible controls in DOM order. The plot pins duplicate
 * the same actions as the list and are left to pointer navigation. */
export function navigatePanel(root: HTMLElement, button: PadButton) {
  const items = Array.from(
    root.querySelectorAll<HTMLElement>('button:not(.poi):enabled,input:enabled,select:enabled'),
  ).filter((node) => node.offsetParent !== null)
  if (!items.length) return
  const index = items.indexOf(document.activeElement as HTMLElement)
  const current = items[index]
  if (button === 'A' && current instanceof HTMLButtonElement) {
    current.click()
    return
  }
  const across = button === 'Left' || button === 'Right'
  if (button !== 'A' && button !== 'Up' && button !== 'Down' && !across) return
  const delta = button === 'Left' || button === 'Up' ? -1 : 1
  if (across || button === 'A') {
    if (current instanceof HTMLSelectElement) {
      current.selectedIndex = (current.selectedIndex + delta + current.length) % current.length
      current.dispatchEvent(new Event('change', { bubbles: true }))
      return
    }
    if (current instanceof HTMLInputElement) {
      if (current.type === 'range') {
        current.stepUp(delta * 5)
        current.dispatchEvent(new Event('input', { bubbles: true }))
        current.dispatchEvent(new Event('change', { bubbles: true }))
      } else current.click()
      return
    }
  }
  const target = items[(index + delta + items.length) % items.length]
  target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'nearest' })
}
