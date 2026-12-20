import * as T from 'three/webgpu'
import type { Game } from '../game/game.ts'
import type { Vehicle } from './car.ts'
import type { Sound } from '../audio/sound.ts'
import { clamp, damp } from '../game/math.ts'
import { ACTORS } from './gpu.ts'

// Keep the city camera still and rotate the selected car on its contact
// patches. Tapping the body applies a local impulse to the same gel lattice
// that reacts to bumps while driving.
export class Showroom {
  private pointer = -1
  private x = 0
  private drag = 0
  private speed = 0
  private stamp = 0
  private press = 0
  private lastCar = -1
  private game: Game
  private canvas: HTMLCanvasElement
  get rev() {
    return this.pointer !== -1 && this.drag < 6 && this.game.time - this.press > 0.34
  }
  constructor(
    canvas: HTMLCanvasElement,
    camera: T.PerspectiveCamera,
    cars: Vehicle[],
    game: Game,
    sound: Sound,
  ) {
    this.game = game
    this.canvas = canvas
    const pick = new T.Raycaster()
    pick.layers.set(ACTORS)
    canvas.addEventListener('pointerdown', (event) => {
      if (game.mode !== 'garage' || game.paused || event.button !== 0 || this.pointer !== -1) return
      const point = new T.Vector2(
        (2 * event.clientX) / canvas.clientWidth - 1,
        1 - (2 * event.clientY) / canvas.clientHeight,
      )
      pick.setFromCamera(point, camera)
      const root = cars[game.selected].root
      const contact = pick.intersectObject(root, true)[0]
      if (!contact) return
      const hit = root.worldToLocal(contact.point)
      this.pointer = event.pointerId
      canvas.setPointerCapture(event.pointerId)
      this.x = event.clientX
      this.drag = 0
      this.speed = 0
      this.stamp = event.timeStamp
      this.press = game.time
      game.player.gel.press(hit.x, hit.z)
      sound.pop(0.47)
    })
    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.pointer || game.mode !== 'garage') return
      const dx = event.clientX - this.x
      const turn = (dx * 6.4) / Math.min(canvas.clientWidth, 960)
      const dt = Math.max(1, event.timeStamp - this.stamp) * 0.001
      game.player.heading -= turn
      this.speed = clamp(damp(this.speed, -turn / dt, 39, dt), -4.2, 4.2)
      this.drag += Math.abs(dx)
      this.x = event.clientX
      this.stamp = event.timeStamp
    })
    canvas.addEventListener('lostpointercapture', (e) => {
      if (e.pointerId !== this.pointer) return
      this.pointer = -1
      if (e.timeStamp - this.stamp > 140) this.speed = 0
    })
  }
  step(dt: number) {
    const { game, canvas } = this
    const active = game.mode === 'garage' && !game.paused
    if (!active || game.selected !== this.lastCar) {
      this.speed = 0
      this.lastCar = game.selected
      if (this.pointer >= 0 && canvas.hasPointerCapture(this.pointer))
        canvas.releasePointerCapture(this.pointer)
      this.pointer = -1
    }
    const cursor = active ? (this.pointer === -1 ? 'grab' : 'grabbing') : 'default'
    if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor
    if (active && this.pointer === -1) {
      game.player.heading += this.speed * dt
      this.speed = damp(this.speed, 0, 6, dt)
    }
  }
}
