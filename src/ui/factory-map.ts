import { factory, footprint, inScrap, scrap } from '../game/candy.ts'
import type { Game } from '../game/game.ts'
import { TAU, type XZ } from '../game/math.ts'
import { candyTrack } from '../game/skyway.ts'
import {
  arm,
  armWidth,
  dispatch,
  docked,
  gapRadius,
  islands,
  liftBases,
  shuttles,
  stacks,
  tippedAt,
  vats,
} from '../game/works.ts'

export function floorArea(x: number, z: number) {
  if (inScrap({ x, z })) return 'Scrap yard'
  if (x > 954 && x < 1030 && z > 1348) return 'Storage'
  if (x > 1030 && z > 1349) return 'Dispatch'
  if (x > 947 && z < 1354) return 'Cold storage'
  if (z > 1440) return 'Packing line'
  if (x > 794 && x < 932) return 'Syrup vats'
  return 'Candyworks'
}
const { west, east, north, south } = factory
const machines = [...islands, ...liftBases]
const route: XZ[] = []
for (let s = candyTrack.covers[0][0]; s < candyTrack.production!.lift; s += 4)
  route.push(candyTrack.at(s).pos)
route.push(candyTrack.at(candyTrack.production!.lift).pos)
export function factoryMap(g: CanvasRenderingContext2D, game: Game, large = false) {
  const time = game.railTime
  g.save()
  g.fillStyle = '#312951'
  g.fillRect(west, north, east - west, south - north)
  g.strokeStyle = '#ff9ccc'
  g.lineWidth = 4
  g.strokeRect(west, north, east - west, south - north)
  g.fillStyle = '#6e4a4a'
  g.fillRect(scrap.west, scrap.north, scrap.east - scrap.west, scrap.south - scrap.north)
  g.beginPath()
  for (const { x, z } of route) g.lineTo(x, z)
  g.lineWidth = 15
  g.strokeStyle = game.racing && !game.tag ? '#fff666' : '#564577'
  g.stroke()
  for (const p of machines) {
    g.beginPath()
    g.roundRect(p.x - p.hw, p.z - p.hd, p.hw * 2, p.hd * 2, p.r)
    g.fillStyle = '#170f32'
    g.fill()
    g.strokeStyle = '#917fbc'
    g.lineWidth = 1.55
    g.stroke()
  }
  for (const v of vats) {
    g.save()
    g.translate(v.x, v.z)
    g.beginPath()
    g.arc(0, 0, v.r, 0, TAU)
    g.fillStyle = ['#e44587', '#0ebdab', '#ed8136'][v.dye]
    g.fill()
    g.strokeStyle = '#ffe7c4'
    g.stroke()
    g.rotate(v.axis)
    g.fillStyle = '#352b54'
    for (const s of [-1, 1]) g.fillRect(s * gapRadius, -9, s * (v.r - gapRadius), 18)
    g.rotate(arm(v, time) - v.axis)
    g.fillStyle = docked(v, time) ? '#65fff1' : '#fffcbb'
    g.fillRect(-gapRadius, -armWidth, gapRadius * 2, armWidth * 2)
    g.restore()
  }
  for (const p of stacks) {
    const age = tippedAt(game.plant.topples, p.id, time)
    if (age < 0) continue
    g.beginPath()
    g.moveTo(p.x, p.z)
    g.lineTo(p.x + p.dx * 7, p.z + p.dz * 7)
    g.strokeStyle = '#ff5931'
    g.lineWidth = 5
    g.stroke()
  }
  for (const [i, line] of shuttles.entries()) {
    const truck = dispatch(line, i, time)
    g.save()
    g.translate(truck.x, truck.z)
    g.rotate(-truck.yaw)
    g.fillStyle = '#ffb12c'
    g.fillRect(-2.1, -4, 4.2, 8)
    g.restore()
  }
  if (!game.viewCar.ride)
    for (const item of game.powers.items) {
      if (item.road !== undefined || !footprint(item) || !game.powers.available(item.id)) continue
      g.beginPath()
      g.arc(item.x, item.z, 2.65, 0, TAU)
      g.fillStyle = ['#8affc0', '#ffc356', '#e5abff', '#70d7ff'][item.kind]
      g.fill()
    }
  if (large) {
    g.textAlign = 'center'
    g.font = '900 13px system-ui'
    g.lineWidth = 4
    g.strokeStyle = '#171232'
    g.fillStyle = '#fffaec'
    for (const [x, z, label] of [
      [826, 1509, 'PACKING'],
      [905, 1365, 'VATS'],
      [1116, 1190, 'SCRAP YARD'],
      [1104, 1459, 'DISPATCH'],
      [962, 1263, 'COLD STORE'],
    ] as const) {
      g.strokeText(label, x, z)
      g.fillText(label, x, z)
    }
  }
  g.restore()
}
