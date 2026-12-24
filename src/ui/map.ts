import { liftMouth } from '../game/works.ts'
import { factoryMap, floorArea } from './factory-map.ts'
import { footprint } from '../game/candy.ts'
import { tagLimits } from './tag.ts'
import { plazaAt, plazas } from '../game/places.ts'
import { stops } from '../game/tour.ts'
import { lanesX, lanesZ, northPier } from '../game/map.ts'
import { arcade } from '../game/mall.ts'
import type { Game } from '../game/game.ts'
import { distance, TAU } from '../game/math.ts'
import { services, trainAt, yard } from '../game/railroad.ts'
import { roads, railroadTrack } from '../game/skyway.ts'
import { bankZ } from '../game/valley.ts'

export function district(x: number, z: number) {
  if (footprint({ x, z })) return floorArea(x, z)
  const place = plazaAt(x, z)
  if (place && Math.abs(x - place.x) < 49.5 && Math.abs(z - place.z) < 49.5) return place.name
  // The two Candyworks ramps and grid extend Sugar Pier to the seawall.
  if (x >= 205 && z >= 270) return 'Sugar Pier'
  if (Math.abs(x) > 327 || Math.abs(z) > 385) return 'Jelly Bay'
  if (z < -208) return 'Mint Station'
  if (z > 208) return 'Sugar Pier'
  if (x < -146) return 'Lantern Market'
  if (x > 146) return 'Peach Heights'
  return 'Sakura Central'
}
export class Minimap {
  g: CanvasRenderingContext2D
  roads = new Path2D()
  route = new Path2D()
  decks = roads
    .filter((road) => road.spur !== 'race')
    .map((track) => {
      const path = new Path2D()
      const bounds = new DOMRect()
      let left = Infinity,
        top = Infinity,
        right = -Infinity,
        bottom = -Infinity
      for (const { s, pos } of track.points) {
        if (s < track.entry || s > track.exit) continue
        left = Math.min(left, pos.x)
        top = Math.min(top, pos.z)
        right = Math.max(right, pos.x)
        bottom = Math.max(bottom, pos.z)
        path.lineTo(pos.x, pos.z)
      }
      let split
      if (track.fork) {
        const inside = new Path2D(),
          outside = new Path2D()
        const start = track.at(track.fork.start).pos
        inside.moveTo(start.x, start.z)
        outside.moveTo(start.x, start.z)
        for (const [i, q] of track.fork.outside) {
          const p = track.points[i].pos
          inside.lineTo(p.x, p.z)
          outside.lineTo(q.pos.x, q.pos.z)
          left = Math.min(left, q.pos.x)
          bottom = Math.max(bottom, q.pos.z)
          right = Math.max(right, q.pos.x)
          top = Math.min(top, q.pos.z)
        }
        path.addPath(outside)
        split = { inside, outside }
      }
      bounds.x = left - 280
      bounds.y = top - 280
      bounds.width = right - left + 560
      bounds.height = bottom - top + 560
      return { track, path, bounds, split }
    })
  river = new Path2D()
  course = -1
  constructor(canvas: HTMLCanvasElement) {
    canvas.width = 420
    canvas.height = 420
    this.g = canvas.getContext('2d')!
    this.river.moveTo(-950, -433)
    for (let x = -950; x <= 950; x += 10) this.river.lineTo(x, bankZ(x) - 18)
    this.river.lineTo(950, -433)
    this.river.closePath()
    this.roads.moveTo(arcade.west, northPier.north)
    this.roads.lineTo(northPier.east, northPier.north)
    for (const x of lanesX) {
      this.roads.moveTo(x, northPier.lanes.includes(x) ? northPier.north : northPier.south)
      this.roads.lineTo(x, 420)
    }
    for (const z of lanesZ) {
      this.roads.moveTo(-360, z)
      this.roads.lineTo(360, z)
    }
  }
  draw(game: Game) {
    if (this.course !== game.course) {
      this.course = game.course
      this.route = new Path2D()
      for (const p of game.circuit.points) this.route.lineTo(p.x, p.z)
      const track = game.circuit.track
      const deck = this.decks.find((d) => d.track === (track?.railroad ? railroadTrack : track))
      if (deck?.split) this.route.addPath(deck.split.outside)
    }
    const p = game.viewCar
    const g = this.g
    g.clearRect(0, 0, 420, 420)
    g.save()
    g.translate(210, 210)
    const radius = 196
    g.beginPath()
    g.arc(0, 0, radius, 0, TAU)
    g.fillStyle = '#100d2ad9'
    g.fill()
    g.strokeStyle = '#ffffff75'
    g.lineWidth = 4
    g.stroke()
    g.clip()
    const factory = p.onFloor || (p.ride?.track.candy && footprint(p) && p.ride.height < 18.6)
    const scale = factory
      ? 1.65
      : game.mallOnly
        ? 1.12
        : game.tag
          ? 0.79
          : p.ride
            ? 0.79
            : game.racing
              ? 1.175
              : 1.018
    g.save()
    g.rotate(-p.heading)
    g.scale(scale, scale)
    g.translate(-p.x, -p.z)
    g.lineCap = 'round'
    g.lineJoin = 'round'
    if (!game.tag)
      for (const { track, bounds: b } of this.decks) {
        if (!track.rural || p.x < b.left || p.x > b.right || p.z < b.top || p.z > b.bottom) continue
        const { x, z, heading } = track.approach
        g.save()
        g.translate(x, z)
        g.rotate(heading)
        g.fillStyle = track.alpine ? '#6f9cdc51' : '#177d6863'
        g.fillRect(-1770, -2960, 3540, 2420)
        g.fillStyle = '#2d8cdb94'
        g.fill(this.river)
        g.restore()
      }
    {
      const { left, right, back, front } = arcade
      g.fillStyle = '#ac47bc57'
      g.fillRect(left, back, right - left, front - back)
      g.lineWidth = 2
      g.strokeStyle = '#ff8ddd99'
      g.strokeRect(left, back, right - left, front - back)
    }
    g.lineWidth = 25
    g.strokeStyle = '#8882c2'
    g.stroke(this.roads)
    g.lineWidth = 20
    g.strokeStyle = '#524b86'
    g.stroke(this.roads)
    g.setLineDash([6, 5])
    g.strokeStyle = '#ffffff4d'
    g.lineWidth = 2
    g.stroke(this.roads)
    g.setLineDash([])
    if (game.tag && !factory) tagLimits(g, game.mallOnly)
    for (const place of plazas) {
      const { x, z, radius } = place
      if (Math.abs(x - p.x) > 261 || Math.abs(z - p.z) > 261) continue
      g.fillStyle = '#524b86'
      g.fillRect(x - 52, z - 52, 104, 104)
      g.beginPath()
      g.arc(x, z, 26.6, 0, TAU)
      g.strokeStyle = '#ffffff55'
      g.lineWidth = 2
      g.setLineDash([5, 4])
      g.stroke()
      g.setLineDash([])
      g.beginPath()
      g.arc(x, z, radius, 0, TAU)
      g.fillStyle = '#241746'
      g.fill()
      g.strokeStyle = '#' + place.color.toString(16).padStart(6, '0')
      g.lineWidth = 3
      g.stroke()
    }
    if (!game.tag)
      for (const { track, path, bounds: b } of this.decks) {
        if (p.x < b.left || p.x > b.right || p.z < b.top || p.z > b.bottom) continue
        const riding = p.ride?.track === track
        g.lineWidth = riding ? 14 : 18
        g.strokeStyle = '#29244e'
        g.stroke(path)
        g.lineWidth = riding ? 8 : 12
        g.strokeStyle = riding
          ? game.racing && !game.tag && game.circuit.track !== track
            ? '#5cf7ff'
            : '#fff662'
          : '#847db7'
        g.stroke(path)
      }
    if (factory) factoryMap(g, game)
    const routeVisible =
      (game.racing && !game.tag) || (game.mode === 'roam' && (p.onFloor || game.tour.course >= 0))
    if (routeVisible && !factory) {
      g.lineWidth = 12
      g.strokeStyle = '#1e123b'
      g.stroke(this.route)
      g.lineWidth = 8
      g.strokeStyle = '#fff662'
      g.stroke(this.route)
    }
    for (const { track, split } of this.decks) {
      if (factory || !split || (p.ride?.track !== track && !(track.closed && p.ride?.track.railroad)))
        continue
      g.lineWidth = 9
      g.strokeStyle = track.railroad ? '#ff9e2e' : '#ff67ad'
      g.stroke(split.inside)
      g.strokeStyle = '#47ffe0'
      g.stroke(split.outside)
    }
    if (p.ride?.track.railroad && Math.abs(p.z - yard.z) < 265) {
      g.fillStyle = '#d6bdff9c'
      for (const k of [-1, 1]) g.fillRect(yard.mouthW, yard.z + k * 5 - 1, yard.mouthE - yard.mouthW, 2)
      for (let x = yard.mouthW; x < yard.mouthE; x += 12) g.fillRect(x, yard.z - 7, 1.7, 14)
      // The nose is yellow, the trailing carriages red. A driver can
      // see both the direction and how long the crossing is occupied.
      for (let i = 0; i < services.length; i++) {
        const t = trainAt(i, game.railTime)
        const side = Math.sign(t.speed),
          z = t.z + side * 4
        g.fillStyle = '#211234'
        g.fillRect(t.x - t.half - 2, z - 6, t.half * 2 + 4, 12)
        g.fillStyle = '#ff4a6f'
        g.fillRect(t.x - t.half, z - 4, t.half * 2, 8)
        g.fillStyle = '#fff883'
        g.fillRect(t.x + side * t.half, z - 4, -11 * side, 8)
      }
    }
    if (routeVisible) {
      const path = p.onFloor && !game.racing ? game.liftPath : game.rejoin.path
      if (path.length > 1) {
        g.beginPath()
        g.moveTo(p.x, p.z)
        for (let i = 1; i < path.length; i++) g.lineTo(path[i].x, path[i].z)
        g.strokeStyle = '#161133'
        g.lineWidth = 14
        g.stroke()
        g.strokeStyle = '#56faff'
        g.lineWidth = 8
        g.stroke()
        g.setLineDash([3, 15])
        g.lineDashOffset = -game.time * 16
        g.strokeStyle = 'white'
        g.lineWidth = 4
        g.stroke()
        g.setLineDash([])
        g.lineDashOffset = 0
      }
      const gate =
        p.onFloor && (!game.racing || !game.circuit.track?.onFloor(game.viewLap.goal.s))
          ? liftMouth
          : game.tour.destination && !game.racing
            ? game.tour.destination
            : game.viewLap.goal
      g.beginPath()
      g.arc(gate.x, gate.z, 12, 0, TAU)
      g.fillStyle = '#fcfeff'
      g.fill()
      g.strokeStyle = '#f84684'
      g.lineWidth = 6
      g.stroke()
    }
    if (p.x > -291 && p.x < 531 && p.z > -587 && p.z < 191) {
      g.fillStyle = '#ff7496'
      g.strokeStyle = '#341545'
      g.lineWidth = 2
      for (const walker of game.crowd.active) {
        if (!walker.tower || walker.bouncing) continue
        g.beginPath()
        g.arc(walker.x, walker.z, 4, 0, TAU)
        g.stroke()
        g.fill()
      }
    }
    if (game.mode === 'roam') {
      const { path, target, found } = game.tour
      if (path.length > 1 && !p.ride && !p.onFloor) {
        g.beginPath()
        g.moveTo(p.x, p.z)
        for (let i = 1; i < path.length; i++) g.lineTo(path[i].x, path[i].z)
        g.strokeStyle = game.tour.destination ? '#5cf7ff' : '#f6ff5b'
        g.lineWidth = 7
        g.stroke()
      }
      for (let id = 0; id < stops.length; id++) {
        const stop = stops[id]
        if (found.has(id) || distance(stop, p) > 218) continue
        g.save()
        g.translate(stop.x, stop.z)
        g.rotate(p.heading)
        g.beginPath()
        for (let j = 0; j < 10; j++) {
          const radius = (j % 2 ? 8 : 16) * (target === id ? 1.42 : 1)
          g.lineTo(radius * Math.sin((j * TAU) / 10), -radius * Math.cos((j * TAU) / 10))
        }
        g.closePath()
        g.lineWidth = 5
        g.strokeStyle = '#201235'
        g.stroke()
        g.fillStyle = '#fff35a'
        g.fill()
        g.restore()
      }
    }
    for (const { car: r, slot } of game.opponents) {
      if (r === p || game.tag?.it === slot) continue
      const d = distance(r, p)
      const distant = d >= 182 / scale
      if (distant && !game.tag && !game.online?.room.roam) continue
      g.save()
      g.beginPath()
      if (distant) {
        // Show the bearing to friends even when they leave the neighbourhood.
        g.translate(p.x, p.z)
        g.rotate(Math.atan2(r.x - p.x, p.z - r.z))
        g.scale(1 / scale, 1 / scale)
        g.moveTo(0, -192)
        g.lineTo(12, -166)
        g.lineTo(0, -171)
        g.lineTo(-12, -166)
        g.closePath()
      } else {
        if ((game.tag || game.online?.room.roam) && d * scale < (game.tag ? 62 : 42)) {
          // Separate bumper-to-bumper cars from the local arrow.
          g.translate(p.x, p.z)
          g.rotate(Math.atan2(r.x - p.x, p.z - r.z))
          g.translate(0, -(game.tag ? 62 : 42) / scale)
        } else g.translate(r.x, r.z)
        g.arc(0, 0, game.tag ? 16 : 11, 0, TAU)
      }
      g.fillStyle = game.driverColor(slot)
      g.fill()
      g.lineWidth = 4
      g.strokeStyle = '#fff'
      g.stroke()
      g.restore()
    }
    g.restore()
    const it = game.tag?.it === game.slot
    if (it) {
      g.beginPath()
      g.arc(0, 0, 36 + Math.sin(game.time * 5) * 3, 0, TAU)
      g.lineWidth = 8
      g.strokeStyle = '#ff5739'
      g.stroke()
    }
    g.fillStyle = it ? '#ffef49' : '#adfff7'
    g.strokeStyle = '#1e1646'
    g.lineJoin = 'round'
    g.lineWidth = 6
    g.beginPath()
    g.moveTo(0, -27)
    g.lineTo(-21, 21)
    g.lineTo(0, 12)
    g.lineTo(21, 21)
    g.closePath()
    g.stroke()
    g.fill()
    g.fillStyle = '#fff'
    g.font = '900 26px Arial'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const x = -167 * Math.sin(p.heading),
      y = -167 * Math.cos(p.heading)
    g.strokeText('N', x, y)
    g.fillText('N', x, y)
    const chaser = game.tagCar
    if (chaser && chaser !== p) {
      // Keep the IT marker visible at both bumper range and the map rim.
      const bearing = Math.atan2(chaser.x - p.x, p.z - chaser.z) - p.heading
      const d = distance(p, chaser) * scale
      g.save()
      g.rotate(bearing)
      g.translate(0, -Math.min(149, Math.max(68, d)))
      g.fillStyle = '#ffed49'
      g.strokeStyle = '#ff542a'
      g.lineWidth = 7
      g.shadowColor = '#ff541f'
      g.shadowBlur = 14
      g.beginPath()
      g.arc(0, 0, 26, 0, TAU)
      if (d > 149) {
        g.moveTo(-13, -21)
        g.lineTo(0, -40)
        g.lineTo(13, -21)
      }
      g.stroke()
      g.fill()
      g.shadowBlur = 0
      g.rotate(-bearing)
      g.fillStyle = '#271036'
      g.font = '1000 32px system-ui'
      g.fillText('IT', 0, -1)
      g.restore()
    }
    g.restore()
  }
}

export function gauge() {
  const band: string[] = []
  for (let i = 0; i < 42; i++) {
    const a = ((-128 + (256 * i) / 41) * Math.PI) / 180
    const x = Math.sin(a),
      y = -Math.cos(a)
    band.push(
      '<path d="M' +
        (110 + x * 94) +
        ' ' +
        (110 + y * 94) +
        'L' +
        (110 + x * 104) +
        ' ' +
        (110 + y * 104) +
        '" stroke-width="4.6" stroke="currentColor"/>',
    )
  }
  return `<svg class="dial" viewBox="0 0 220 220">
  <defs>
    <linearGradient id="revTint"><stop stop-color="#49fff0"/><stop offset=".68" stop-color="#aefff3"/><stop offset=".825" stop-color="#fff664"/><stop offset="1" stop-color="#ff417b"/></linearGradient>
    <g id="bars">${band.join('')}</g>
  </defs>
  <use href="#bars" color="#ece7ff66"/>
  <path d="M42.234 162.947 A86 86 0 1 1 177.766 162.947" stroke="#ffffff55" stroke-width="1.5" fill="none"/>
  <path id="rev" d="M42.234 162.947 A86 86 0 1 1 177.766 162.947" pathLength="100" fill="none" stroke="url(#revTint)" stroke-width="6" stroke-linecap="round" stroke-dasharray="12 100"/>
  </svg>`
}
