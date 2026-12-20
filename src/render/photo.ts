import { Vector3 } from 'three/webgpu'
import { wallDistance } from '../game/collision.ts'
import type { Car } from '../game/physics.ts'
import { clamp } from '../game/math.ts'
import type { Stage } from './stage.ts'
import type { Input } from '../ui/controls.ts'

type Pointer = { x: number; y: number }
// Freeze time and orbit the actual scene. Depth, reflections, contact
// deformations and raindrops are rendered from the new camera position.
export class Photo {
  active = false
  exposure = 0
  private stage: Stage
  private pending = false
  private focus = new Vector3()
  private right = new Vector3(1, 0, 0)
  private normal = new Vector3(0, 1, 0)
  private back = new Vector3(0, 0, 1)
  private elevated = false
  private tunnel = false
  private yaw = 0
  private pitch = 0
  private radius = 7.34
  private pointers = new Map<number, Pointer>()
  private finish?: (ok: boolean) => void
  constructor(stage: Stage) {
    this.stage = stage
    const canvas = stage.renderer.domElement
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || e.button !== 0) return
      canvas.setPointerCapture(e.pointerId)
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    })
    canvas.addEventListener('pointermove', (e) => {
      const last = this.pointers.get(e.pointerId)
      if (!this.active || !last) return
      if (this.pointers.size === 1) {
        const gain = 5.48 / Math.min(1180, canvas.clientWidth)
        this.move((e.clientX - last.x) * gain, (e.clientY - last.y) * gain * 0.514, 0)
      } else {
        for (const [id, other] of this.pointers) {
          if (id === e.pointerId) continue
          const old = Math.max(8, Math.hypot(other.x - last.x, other.y - last.y))
          const size = Math.max(8, Math.hypot(other.x - e.clientX, other.y - e.clientY))
          this.move(0, 0, Math.log(old / size))
          break
        }
      }
      last.x = e.clientX
      last.y = e.clientY
    })
    canvas.addEventListener('lostpointercapture', (e) => this.pointers.delete(e.pointerId))
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.active) return
        e.preventDefault()
        const factor = e.deltaMode === 0 ? 0.00113 : 0.048
        this.move(0, 0, clamp(e.deltaY * factor, -0.38, 0.38))
      },
      { passive: false },
    )
  }
  open(car: Car) {
    this.active = true
    const eye = this.stage.camera.position
    this.elevated = !!car.ride
    this.tunnel = (car.ride?.tube ?? 0) > 0.3
    if (car.ride) {
      this.normal.copy(car.ride.up)
      this.right.copy(car.ride.right)
      this.back.copy(car.ride.forward).negate()
    } else {
      this.normal.set(0, 1, 0)
      this.right.set(1, 0, 0)
      this.back.set(0, 0, 1)
    }
    this.focus.set(car.x, car.elevation, car.z).addScaledVector(this.normal, 0.826 + car.height)
    const offset = eye.clone().sub(this.focus)
    const x = offset.dot(this.right),
      z = offset.dot(this.back)
    this.yaw = Math.atan2(x, z)
    this.pitch = clamp(Math.atan2(offset.dot(this.normal), Math.hypot(x, z)), 0.083, 0.569)
    this.radius = this.stage.camera.aspect < 0.91 ? Math.max(8.7, 5.9 / this.stage.camera.aspect) : 7.64
    this.exposure = 0
    this.stage.dirty = true
  }
  close() {
    this.active = false
    this.pointers.clear()
    this.pending = false
    this.finish = undefined
    this.stage.dirty = true
  }
  move(angle: number, tilt: number, zoom: number) {
    this.yaw += angle
    this.pitch = clamp(this.pitch + tilt, -0.135, 1.42)
    this.radius = clamp(this.radius * Math.exp(zoom), 2.95, 22)
    this.stage.dirty = true
  }
  keys(input: Input, dt: number) {
    const x = +input.held('ArrowRight') - +input.held('ArrowLeft')
    const y = +input.held('ArrowUp') - +input.held('ArrowDown')
    const zoom = +input.held('Minus') - +input.held('Equal')
    if (x || y || zoom) this.move(dt * x * 1.71, dt * y * 1.14, dt * zoom)
  }
  pose() {
    const { camera } = this.stage
    const dirX = Math.sin(this.yaw),
      dirZ = Math.cos(this.yaw)
    const { x, y, z } = this.focus
    const arm = this.radius * Math.cos(this.pitch)
    const length = this.elevated
      ? Math.min(this.tunnel ? 7.45 : 22, arm)
      : Math.max(0.43, wallDistance(x, z, dirX, dirZ, arm + 0.28, 0.82) - 0.28)
    const height = clamp(
      this.radius * Math.sin(this.pitch) + (arm - length) * 0.718,
      this.elevated ? -0.52 : 0.264 - y,
      this.tunnel ? 6.88 : 25,
    )
    camera.up.copy(this.normal)
    camera.position
      .copy(this.focus)
      .addScaledVector(this.right, dirX * length)
      .addScaledVector(this.back, dirZ * length)
      .addScaledVector(this.normal, height)
    camera.lookAt(x, y, z)
    camera.fov = 42 + clamp(1 - camera.aspect) * 23
    camera.updateProjectionMatrix()
  }
  request(onDone: (ok: boolean) => void) {
    this.finish = onDone
    this.pending = true
    this.stage.dirty = true
  }
  // Read during the draw callback, before WebGPU presents the swap chain.
  // No DOM or interface elements are part of the exported frame.
  afterFrame(car: Car) {
    if (!this.pending) return
    this.pending = false
    const finish = this.finish
    const name = 'Jellyracer-' + car.spec.id + '-' + new Date().toISOString().replace(/[:.]/g, '-') + '.png'
    this.stage.renderer.domElement.toBlob((blob) => {
      if (!blob) {
        finish?.(false)
        return
      }
      const link = document.createElement('a')
      const url = URL.createObjectURL(blob)
      link.download = name
      link.href = url
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 30000)
      finish?.(true)
    }, 'image/png')
  }
}
