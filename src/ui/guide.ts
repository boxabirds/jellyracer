import { liftMouth } from '../game/works.ts'
import { factory } from '../game/candy.ts'
import { factoryMap } from './factory-map.ts'
import { tagLimits, tagRoster, tagStatus, tagTime } from './tag.ts'
import { arcade } from '../game/mall.ts'
import type { Game } from '../game/game.ts'
import { atlas, frame } from '../game/atlas.ts'
import { railroadId } from '../game/railroad.ts'
import { trackId } from '../game/skyway.ts'
import { landscape } from './landscape.ts'
import { stops } from '../game/tour.ts'
import { distance, type XZ } from '../game/math.ts'
import { profiles, roster } from './rivals.ts'
import { icon } from './icons.ts'

// The in-race map uses exactly the same shoreline and centrelines as the
// full browser. Only the city star markers are interactive in this view.
function diagram(game: Game) {
  const { tour } = game
  const numbered =
    game.mode === 'roam' && !game.viewCar.ride && !game.viewCar.onFloor
      ? stops
          .map(({ name, x, z }, i) => {
            const found = tour.found.has(i)
            return `<button class="poi" style="left:${(x + 432) / 8.64}%;top:${(z + 492) / 9.84}%" data-target="${i}"
       aria-label="${name}" title="${name}" aria-pressed="${tour.target === i}" ${found ? 'disabled' : ''}>${found ? icon('check') : i + 1}</button>`
          })
          .join('')
      : ''
  return `<div id="cityPlot">
    <canvas width="864" height="984" id="guideMap" aria-label="${game.tag ? 'Live Tag map' : game.racing ? game.circuit.name : 'Your location in the city'}"></canvas>
    ${numbered}
  </div>`
}
export function paintGuide(game: Game) {
  const { viewCar: player, viewLap: lap, tour } = game
  const routes = atlas().routes
  const { ride } = player
  const current = ride ? routes[ride.track.railroad ? railroadId : trackId(ride.track)] : undefined
  const chosen = game.tag ? undefined : game.racing ? routes[game.course] : current
  const expanded = !game.tag && (!!ride || (game.racing && game.circuit.skyline))
  const canvas = document.getElementById('guideMap') as HTMLCanvasElement
  const g = canvas.getContext('2d')!
  const bounds = { left: -432, top: -492, right: 432, bottom: 492 }
  // A wrong turn onto another district road can lead well beyond both
  // the current car and the race. Keep the whole way home on screen.
  if (player.onFloor) {
    bounds.left = factory.west - 20
    bounds.top = factory.north - 20
    bounds.right = factory.east + 20
    bounds.bottom = factory.south + 20
  } else if (game.mallOnly) {
    bounds.left = arcade.left - 24
    bounds.top = arcade.back - 24
    bounds.right = arcade.right + 24
    bounds.bottom = arcade.front + 24
  } else if (game.tag) {
    bounds.top = -558
    for (const car of game.drivers) {
      bounds.left = Math.min(bounds.left, car.x - 116)
      bounds.right = Math.max(bounds.right, car.x + 116)
      bounds.top = Math.min(bounds.top, car.z - 132)
      bounds.bottom = Math.max(bounds.bottom, car.z + 116)
    }
  } else if (expanded && chosen) {
    const a = chosen.bounds,
      b = current?.bounds ?? a
    bounds.left = Math.min(a.left, b.left, player.x, -394)
    bounds.top = Math.min(a.top, b.top, player.z, -454)
    bounds.right = Math.max(a.right, b.right, player.x, 394)
    bounds.bottom = Math.max(a.bottom, b.bottom, player.z, 454)
  }
  const view = frame(bounds, 864, 984, expanded ? 40 : 0)
  const k = view.scale
  g.translate(432 - view.x * k, 492 - view.z * k)
  g.scale(k, k)
  g.lineCap = g.lineJoin = 'round'
  if (player.onFloor) factoryMap(g, game, true)
  else landscape(g, k)
  const stroke = (points: XZ[], width: number, ink: string) => {
    if (!points.length) return
    g.beginPath()
    for (const point of points) g.lineTo(point.x, point.z)
    g.strokeStyle = ink
    g.lineWidth = width / k
    g.stroke()
  }
  const dot = (point: XZ, r: number, c: string) => {
    g.beginPath()
    g.arc(point.x, point.z, r / k, 0, Math.PI * 2)
    g.fillStyle = c
    g.fill()
    g.strokeStyle = 'white'
    g.lineWidth = 3 / k
    g.stroke()
  }
  if (!game.tag && !player.onFloor)
    for (const route of routes) {
      if (route.district !== 'City') stroke(route.points, 5, '#bacfff69')
      if (route.belts) stroke(route.belts.outside, 5, '#bacfff69')
    }
  const line =
    game.tag || player.onFloor
      ? []
      : (chosen?.points ?? (tour.destination || tour.target >= 0 ? tour.path : []))
  stroke(line, 16, '#171033')
  stroke(line, 9, '#f6ff5b')
  if (chosen?.belts && !player.onFloor) {
    stroke(chosen.belts.outside, 16, '#171033')
    stroke(chosen.belts.outside, 9, '#48ffe9')
    stroke(chosen.belts.inside, 9, typeof chosen.extra === 'number' ? '#ff9e2e' : '#ff549d')
  }
  if (!game.tag && ride && current && game.racing && lap.detour) {
    const spur = current.points.filter((p) => p.s >= ride.s && p.s <= ride.track.exit)
    stroke(spur, 9, '#56faff')
  }
  if (game.rejoin.cause) {
    stroke(game.rejoin.path, 19, '#14112e')
    stroke(game.rejoin.path, 10, '#56faff')
  }
  if (game.tag) {
    if (!game.factoryOnly) tagLimits(g, game.mallOnly)
    const status = document.getElementById('tagMapStatus')!
    status.textContent = tagStatus(game) + ' · ' + tagTime(game)
    tagRoster(game, document.getElementById('tagMapRoster')!, false)
  } else if (game.racing) {
    const onChart = (s: number) => !player.onFloor || lap.circuit.track?.onFloor(s)
    lap.circuit.gates.forEach((p, i) => {
      if (onChart(p.s)) dot(p, expanded ? 9 : 13, i < lap.next ? '#7affee' : '#361f54')
    })
    if (onChart(lap.goal.s)) dot(lap.goal, 17, '#ff3087')
    else if (player.onFloor) dot(liftMouth, 15, '#ff3087')
  } else if (player.onFloor) {
    stroke(game.liftPath, 16, '#14112e')
    stroke(game.liftPath, 9, '#56faff')
    dot(liftMouth, 15, '#ff3087')
  } else if (tour.destination) dot(tour.destination, 13, '#56faff')
  for (const { car, slot } of game.tag ? game.opponents : [...game.soloRivals, ...game.opponents]) {
    if (car === player || (player.onFloor && !car.onFloor)) continue
    const d = distance(car, player)
    if (game.tag && d * k < 56 && car !== game.tagCar) {
      const a = Math.atan2(car.x - player.x, player.z - car.z)
      dot(
        { x: player.x + (56 * Math.sin(a)) / k, z: player.z - (56 * Math.cos(a)) / k },
        14,
        game.driverColor(slot),
      )
    } else dot(car, 11, game.driverColor(slot))
  }
  g.save()
  g.translate(player.x, player.z)
  g.rotate(player.heading)
  g.scale(1 / k, 1 / k)
  const marker = new Path2D('M0 -28L-21 21L0 12L21 21Z')
  g.strokeStyle = '#171033'
  g.lineWidth = 8
  g.stroke(marker)
  g.fillStyle = '#7affee'
  g.fill(marker)
  g.restore()
  const chaser = game.tagCar
  if (chaser) {
    g.save()
    g.translate(chaser.x, chaser.z)
    g.scale(1 / k, 1 / k)
    g.strokeStyle = '#ff6829'
    g.lineWidth = 10
    g.beginPath()
    g.arc(0, 0, 32, 0, Math.PI * 2)
    g.stroke()
    g.fillStyle = '#fff249'
    g.beginPath()
    const labelY = (chaser.z - view.z) * k + 492 < 101 ? 42 : -92
    g.roundRect(-35, labelY, 70, 50, 18)
    g.fill()
    g.fillStyle = '#201330'
    g.font = '1000 35px system-ui'
    g.textAlign = 'center'
    g.fillText('IT', 0, labelY + 38)
    g.restore()
  }
  g.resetTransform()
  g.fillStyle = '#fff'
  g.font = '900 31px system-ui'
  g.fillText('N', 811, 52)
}

export function guide(game: Game) {
  if (game.tag)
    return `${diagram(game)}<div id="places">
    <h3 id="tagMapStatus"></h3><div id="tagMapRoster"></div>
    <p>${game.factoryOnly ? 'Tip a crate to cut off pursuit. Green bridges are aligned. Hit a striped ramp at 70 km/h to jump.' : 'Bump another driver to pass IT. Whoever is IT at zero loses.'}</p>
    <button class="action primary" data-target="-1">${icon('play')}${game.online ? 'Back to Tag' : 'Resume'}</button></div>`
  const { tour, player } = game
  if (!game.racing && player.onFloor)
    return `${diagram(game)}<div id="places"><h3>Candyworks</h3>
    <p>Explore the loading bays and scrap yard. Follow the cyan line to the Sugar Lift to drive back to the city.</p>
    <p>Green means the arm is aligned. Jump an open vat by hitting the stripes at 70 km/h or more.</p>
    <button class="action primary" data-target="-1">${icon('play')}Back to driving</button></div>`
  const title = game.racing ? game.circuit.name : 'Jelly stars'
  const lines = game.racing
    ? `<p>${
        game.watching
          ? 'Your race ended at the edge. You’re watching the leader.'
          : player.ride && game.lap.detour
            ? 'You’re on another course. Follow the cyan route back to the city, then rejoin the yellow line.'
            : game.rejoin.cause
              ? game.rejoin.path.length > 1
                ? 'Follow the cyan line to ' +
                  (game.rejoin.ramp
                    ? game.circuit.track?.rural
                      ? game.circuit.track.bridgeName + '.'
                      : 'the ramp by the river.'
                    : 'gate ' + (game.lap.next + 1) + '.') +
                  ' Rejoin the yellow route and cross each gate in order.'
                : 'Drive back to the yellow route and cross the pink gate.'
              : game.circuit.track?.railroad
                ? 'Each lap starts and finishes at Sakura Quay. Go straight for power-ups or slow down and turn right at the crossing to save 2 km on the rails. Watch for trains. After the second crossing, continue straight back to the city.'
                : game.circuit.track?.candy
                  ? 'Dodge forklifts and crates. At the vat, cross on green or hit the stripes at 70 km/h to jump. Climb the lift. Mint adds 9 m/s. Pink takes off 6 m/s but saves 80 m. ' +
                    [
                      'Cruise rails keep you on the track.',
                      'Sport kerbs catch glancing hits. Go over and you’ll rejoin a little further back.',
                      'Pro has open edges. Brake early and steer with the bank. A fall ends your race.',
                    ][game.difficulty]
                  : game.circuit.track?.alpine
                    ? 'Climb to 448 m and drift through ten hairpins. Brake before the bend, steer in and hold either Shift key or Drift. Release as the road opens up. White snow patches cut grip.'
                    : game.circuit.track?.country
                      ? 'Brake before the orchard. Grass drags the car down, so keep your wheels on the asphalt. Save nitro for the windmills on the ridge.'
                      : game.circuit.track?.dive
                        ? 'Spiral up Pearl Spire at 130 km/h, accelerate on the roof and aim for the glowing hole. Steer in flight. Braking shortens your jump.'
                        : game.circuit.mall
                          ? 'Go straight through the mall entrance. Dodge the moving stacks to keep your speed through the shops.'
                          : 'Follow the yellow route through every gate. Your next gate is pink.'
      }</p>
    <div class="eyebrow">${game.viewLap.rounds > 1 ? 'Lap ' + game.viewLap.round + ' / ' + game.viewLap.rounds + ' · ' : ''}Gate ${game.viewLap.next + 1} / ${game.circuit.gates.length}</div>
    <p>${game.viewLap.remainingKm(game.viewCar.ride?.outside)} to the finish</p>
    ${
      game.online
        ? ''
        : `<details class="scouting"><summary class="roster" aria-label="Meet your rivals">${roster}${icon('down')}</summary>
      ${profiles}
    </details>`
    }
    <button class="action primary" data-target="-1">${icon('play')}${game.online ? 'Back to race' : 'Resume'}</button>
    ${game.canRecover && (game.rejoin.cause || game.lap.offerRecovery) ? '<button class="action" id="mapRecover" data-target="-3">' + icon('reset') + 'Back to track</button>' : ''}`
    : `<p>${tour.destination ? 'Following directions to ' + tour.destination.name + '. Open City map to change course.' : tour.complete ? 'All eight stars collected.' : tour.target >= 0 ? 'Select the highlighted stop to clear your route.' : game.online ? 'Pick a star to plan a route. Coloured arrows on the minimap point to your friends.' : 'Pick a star to plan a route. Mochi will meet you there.'}</p>
    <div class="locations">${stops
      .map(({ name, x, z }, i) => {
        const found = tour.found.has(i)
        return `<button class="location" data-target="${i}" aria-pressed="${tour.target === i}" ${found ? 'disabled' : ''}>
        <b>${found ? icon('check') : i + 1}</b>${name}<small>${found ? '' : tour.target === i ? icon('close') : Math.round(distance(player, { x, z })) + ' m'}</small>
      </button>`
      })
      .join('')}</div>
    ${tour.complete ? '<button class="action primary" data-target="-2">Collect again</button>' : ''}`
  return `${diagram(game)}<div id="places"><h3>${title}${game.racing ? '' : '<small>' + tour.found.size + ' / ' + stops.length + '</small>'}</h3>${lines}</div>`
}
