import { rivals, type Profile } from '../game/rivals.ts'

// Self-contained SVG badges can be reused in the picker, the floating
// nameplates and the finish order without sharing SVG gradient IDs.
function badge({ shape, color }: Profile) {
  const bunny = shape === 'bunny',
    tiger = shape === 'tiger'
  const shade = bunny ? '#008cbd' : tiger ? '#e54720' : '#792fd4'
  const ink = '#271337'
  const ears = bunny
    ? '<ellipse cx="21" cy="18" rx="8" ry="16" transform="rotate(-13 21 18)"/><path d="M20 24Q13 8 18 7T25 23" fill="#ffb1d7" stroke="none"/>'
    : tiger
      ? '<circle cx="15" cy="19" r="11"/><circle cx="15" cy="19" r="6" stroke="none" fill="#a83339"/>'
      : '<path d="M7 30Q3 1 10 4Q22 7 30 19Z"/><path d="M11 22L10 10L22 18Z" stroke="none" fill="#ffabdb"/>'
  const marks = tiger
    ? '<path fill="#9b3424" d="M16 20Q24 14 28 15L25 24ZM30 14H34L32 26ZM48 20Q40 14 36 15L39 24ZM4 33L15 37L4 39ZM60 33L49 37L60 39Z"/><ellipse cx="32" cy="48" rx="14" ry="9" fill="#ffefa9"/>'
    : bunny
      ? ''
      : '<path fill="#fff395" d="M47 12L49 19L56 21L49 23L47 30L45 23L38 21L45 19Z"/>'
  const eye = '<ellipse rx="3.7" ry="5.5" fill="' + ink + '"/><circle cx="-1" cy="-2" r="1.6" fill="white"/>'
  const smile = bunny ? 'M27 46Q32 54 37 46' : 'M24 45Q27 52 32 45Q37 52 40 45'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <defs><radialGradient id="gel" cx=".42" cy=".26" r=".8">
    <stop stop-color="white"/><stop offset=".42" stop-color="${color}"/><stop offset=".9" stop-color="${shade}"/><stop offset="1" stop-color="${color}"/>
  </radialGradient></defs>
  <g stroke="#fff" stroke-width="2" fill="url(#gel)">
    <g>${ears}</g><g transform="translate(64) scale(-1 1)">${ears}</g>
    <path d="M3 41C3 23 15 ${bunny ? 20 : 13} 32 ${bunny ? 20 : 13}S61 23 61 41Q61 61 32 61T3 41Z"/>
  </g>
  ${marks}
  <path d="M11 32Q15 24 24 23" stroke="white" stroke-width="4" stroke-linecap="round" opacity=".65" fill="none"/>
  <g fill="#ff6fa4"><ellipse cx="13" cy="45" rx="5" ry="3"/><ellipse cx="51" cy="45" rx="5" ry="3"/></g>
  <g transform="translate(20 37)">${eye}</g><g transform="translate(44 37)">${bunny || tiger ? eye : '<path d="M-4 0Q0 -5 5 0" stroke="#271337" fill="none" stroke-width="3.5" stroke-linecap="round"/>'}</g>
  <path d="${smile}${tiger ? 'M16 28L24 31M48 28L40 31' : ''}" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>
  </svg>`
  return `<img class="rivalFace" alt="" width="32" height="32" src="data:image/svg+xml,${encodeURIComponent(svg)}">`
}

export const faces = rivals.map(badge)

export const roster = rivals
  .map((p, i) => `<b title="${p.name} · ${p.trait}">${faces[i]}${p.name}</b>`)
  .join('')

export const profiles = rivals
  .map(
    (p, i) =>
      `<div class="rivalBio">${faces[i]}<div><b style="color:${p.color}">${p.name}</b> · ${p.trait}<small>${p.description}</small></div></div>`,
  )
  .join('')
