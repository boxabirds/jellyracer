import type { Pad } from './pad.ts'
import { Tilt } from './tilt.ts'
import type { Controls } from '../game/physics.ts'

export class Input {
  readonly tilt = new Tilt()
  private keys = new Set<string>()
  private pointers = new Map<number, string>()
  constructor(command: (code: string) => void) {
    window.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.key === 'Tab') return
      if (e.target instanceof HTMLAnchorElement && e.key === 'Enter') return
      if (
        (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) &&
        e.key !== 'Escape'
      )
        return
      if (e.target instanceof HTMLButtonElement && (e.key === 'Enter' || e.key === ' ')) {
        if (e.repeat) e.preventDefault()
        return
      }
      // Commands can focus a control in the same event. Don't type J into
      // the code field or let Enter also press the newly focused button.
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyJ' || e.code.startsWith('Arrow'))
        e.preventDefault()
      this.keys.add(e.code)
      if (!e.repeat) command(e.code)
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    window.addEventListener('blur', () => this.clear())
    const reset = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId)
      if (e.target instanceof HTMLElement) e.target.classList.remove('pressed')
    }
    for (const btn of document.querySelectorAll<HTMLElement>('[data-hold]')) {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        btn.setPointerCapture(e.pointerId)
        this.pointers.set(e.pointerId, btn.dataset.hold!)
        btn.classList.add('pressed')
      })
      btn.addEventListener('lostpointercapture', reset)
      btn.addEventListener('pointercancel', reset)
      btn.addEventListener('pointerup', reset)
    }
  }
  clear() {
    this.keys.clear()
    this.pointers.clear()
    document.querySelectorAll('[data-hold].pressed').forEach((el) => el.classList.remove('pressed'))
  }
  held(code: string) {
    if (this.keys.has(code)) return true
    for (const value of this.pointers.values()) if (value === code) return true
    return false
  }
  drive(pad: Pad): Controls {
    const key = (a: string, b: string) => +(this.held(a) || this.held(b))
    const gas = Math.max(key('KeyW', 'ArrowUp'), pad.throttle)
    const brake = Math.max(key('KeyS', 'ArrowDown'), pad.brake)
    const turn = pad.steer || key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft') || this.tilt.turn
    const drift = this.held('ShiftLeft') || this.held('ShiftRight') || pad.drift
    const nitroHeld = this.held('Space') || pad.nitroHeld
    return { gas, brake, turn, drift, nitroHeld }
  }
}
