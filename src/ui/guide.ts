import type { Game } from '../game/game.ts'
import { lanesX, lanesZ } from '../game/map.ts'
import { plazas } from '../game/places.ts'
import { stops } from '../game/tour.ts'
import { distance, type XZ } from '../game/math.ts'
import { profiles, roster } from './rivals.ts'
import { icon } from './icons.ts'
import { bankZ } from '../game/valley.ts'

const bank = Array.from({ length: 65 }, (_, i) => {
  const x = -966 + i * 29
  return x + ',' + Math.round(bankZ(x) - 18)
}).join(' ')
const valleyMap = `<rect x="-968" y="-1610" width="1850" height="2107" fill="#203478"/>
  <rect x="-968" y="-1610" width="1850" height="2107" fill="url(#bayWaves)"/>
  <polygon points="-968,-1610 ${bank} 890,-1610" fill="#164440" stroke="#6fcbb5" stroke-width="4"/>
  <path d="M-930 -895Q-630 -924 -520 -1320T23 -1550M-923 -823Q-507 -898 -440 -1280T286 -1540M558 -714Q736 -1119 493 -1469M604 -671Q804 -1110 559 -1513" fill="none" stroke="#7eeda620" stroke-width="15"/>
  <g font-weight="800" fill="#91efd4" font-size="41">
  <text x="-870" y="-921">ORCHARD</text>
  <text x="-58" y="-1332" text-anchor="middle">WINDMILL RIDGE</text>
  <text x="506" y="-996">VILLAGE</text>
  <text x="363" y="-513" fill="#93d7ff">JELLY RIVER</text>
  </g>`
const alpineMap = `<rect x="-1490" y="-2870" width="3220" height="3380" fill="#203478"/>
  <rect x="-1490" y="-2870" width="3220" height="3380" fill="url(#bayWaves)"/>
  <path d="M-1490 -590V-2870H1730V-590Z" fill="#265786"/>
  <path d="M-1490 -1130V-2870H1730V-1130L1200 -1250 540 -1780 -455 -1780 -780 -1265Z" fill="#96c2ff48"/>
  <path d="M-562 -590V-1270Q110 -1854 674 -1270V-590Z" fill="#116451"/>
  <g font-weight="900" font-size="62" text-anchor="middle" fill="#cffaff">
    <text x="204" y="-2712">448 M</text><text x="120" y="-1200">MEADOW RUN</text>
    <text x="-935" y="-2190">CLIMB</text><text x="1020" y="-2190">DESCENT</text>
  </g>`

function path(points: XZ[], color: string, width: number) {
  return (
    '<polyline fill="none" stroke-linejoin="round" stroke-linecap="round" stroke="' +
    color +
    '" stroke-width="' +
    width +
    '" points="' +
    points.map((p) => p.x + ',' + p.z).join(' ') +
    '"/>'
  )
}
const streets =
  lanesZ.map((z) => 'M-360 ' + z + 'H360').join(' ') + lanesX.map((x) => 'M' + x + ' -420V420').join(' ')
const land = plazas
  .map(
    (p) => `<rect x="${p.x - 51}" y="${p.z - 51}" width="102" height="102" fill="#645ba6"/>
  <circle cx="${p.x}" cy="${p.z}" r="31" fill="none" stroke="#eae4ff" stroke-width="2" stroke-dasharray="5 6"/>
  <circle cx="${p.x}" cy="${p.z}" r="${p.radius + 3}" fill="#221739" stroke="#${p.color.toString(16)}" stroke-width="5"/>`,
  )
  .join('')

function diagram(game: Game) {
  const skyline = game.circuit.skyline && (game.racing || !!game.viewCar.ride)
  const { tour, viewCar: player, viewLap: lap } = game
  const line = game.racing || skyline ? game.circuit.points : tour.target >= 0 ? tour.path : []
  const gates = game.racing
    ? game.circuit.gates
        .map(
          ({ x, z }, i) =>
            `<circle cx="${x}" cy="${z}" r="16" fill="${i === lap.next ? '#ff3087' : i < lap.next ? '#7affee' : '#361f54'}" stroke="white" stroke-width="4"/>`,
        )
        .join('')
    : ''
  const numbered =
    game.mode === 'roam' && !skyline
      ? stops
          .map(({ name, x, z }, i) => {
            const found = tour.found.has(i)
            return `<button class="poi" style="left:${(x + 432) / 8.64}%;top:${(z + 492) / 9.84}%" data-target="${i}"
      aria-label="${name}" title="${name}" aria-pressed="${tour.target === i}" ${found ? 'disabled' : ''}>${found ? icon('check') : i + 1}</button>`
          })
          .join('')
      : ''
  return `<div id="cityPlot">
    <svg viewBox="${skyline ? (game.circuit.track?.alpine ? '-1490 -2870 3220 3380' : '-968 -1610 1850 2107') : '-432 -492 864 984'}" aria-hidden="true">
    <defs>
      <pattern id="bayWaves" width="54" height="36" patternUnits="userSpaceOnUse">
        <path d="M0 12q13 12 27 0t27 0" stroke="#94c3ff49" stroke-width="2" fill="none"/>
      </pattern>
    </defs>
    ${skyline ? (game.circuit.track?.alpine ? alpineMap : game.circuit.track?.country ? valleyMap : '<rect x="-968" y="-1610" width="1850" height="2107" fill="#171232"/><rect x="-650" y="-1580" width="1140" height="1040" rx="130" fill="#37205b"/><text x="-580" y="-770" font-size="52" fill="#aefbff" font-weight="800">NOVA CITY</text>') : ''}
    <rect x="-432" y="-492" width="864" height="984" fill="#203478"/>
    <rect x="-432" y="-492" width="864" height="984" fill="url(#bayWaves)"/>
    <rect x="-373" y="-433" width="746" height="866" rx="17" fill="#2c204a" stroke="#b0bcff" stroke-width="3"/>
    <path d="${streets}" fill="none" stroke-linecap="round" stroke="#645ba6" stroke-width="22"/>
    <path d="${streets}" fill="none" stroke-linecap="round" stroke="#cabfff" opacity=".57" stroke-dasharray="10 13" stroke-width="2"/>
    ${land}
    ${path(line, '#271544', 14)}${path(line, '#f6ff5b', 8)}
    ${game.rejoin.cause ? path(game.rejoin.path, '#14112e', 19) + path(game.rejoin.path, '#56faff', 10) : ''}
    ${gates}
    ${game.opponents
      .filter((o) => o.car !== player)
      .map(
        ({ car, slot }) =>
          `<circle cx="${car.x}" cy="${car.z}" r="12" stroke="white" stroke-width="4" fill="${game.driverColor(slot)}"/>`,
      )
      .join('')}
    <path d="M0 -28L-21 21L0 12L21 21Z" transform="translate(${player.x} ${player.z}) rotate(${(player.heading * 180) / Math.PI})" fill="#7affee" stroke="#171033" stroke-width="6" stroke-linejoin="round"/>
    <text x="393" y="-449" fill="white" font-size="33" font-weight="900">N</text>
    </svg>
    ${numbered}
  </div>`
}

export function guide(game: Game) {
  const { tour, player } = game
  const title = game.racing ? game.circuit.name : 'Jelly stars'
  const lines = game.racing
    ? `<p>${
        game.watching
          ? 'Your race ended at the edge. You’re watching the leader.'
          : game.rejoin.cause
            ? game.rejoin.path.length > 1
              ? 'Follow the cyan line to ' +
                (game.rejoin.ramp
                  ? game.circuit.track?.rural
                    ? 'Sundew Bridge.'
                    : 'the ramp by the river.'
                  : 'gate ' + (game.lap.next + 1) + '.') +
                ' Rejoin the yellow route and cross each gate in order.'
              : 'Drive back to the yellow route and cross the pink gate.'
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
    <p>${((game.circuit.length * game.viewLap.rounds - game.viewLap.distance) / 1000).toFixed(2)} km to the finish</p>
    ${
      game.online
        ? ''
        : `<details class="scouting"><summary class="roster" aria-label="Meet your rivals">${roster}${icon('down')}</summary>
      ${profiles}
    </details>`
    }
    <button class="action primary" data-target="-1">${icon('play')}Resume</button>
    ${game.canRecover && game.rejoin.cause ? '<button class="action" id="mapRecover" data-target="-3">' + icon('reset') + 'Back to track</button>' : ''}`
    : `<p>${tour.complete ? 'All eight stars collected.' : tour.target >= 0 ? 'Select the highlighted stop to clear your route.' : 'Pick a star to plan a route. Mochi will meet you there.'}</p>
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
