import type { Game } from '../game/game.ts'
import { powers, type Power } from '../game/pickups.ts'
import { powerArt } from './power-art.ts'
import './power-bar.css'

export const powerBar = () => `<div id="powers" role="group" aria-label="Power-ups">
  ${powerArt
    .map(
      ({ color, path, help, label }, i) => `
    <button type="button" style="--power:${color}" id="power${i}" title="${powers[i]} (${i + 1}) · ${help}" aria-keyshortcuts="${i + 1}">
      <kbd>${i + 1}</kbd>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>
      <span>${label}</span><b aria-hidden="true"></b>
    </button>`,
    )
    .join('')}
  </div>`

export function bindPowers(game: Game) {
  const buttons = powerArt.map((art, i) => {
    const button = document.getElementById('power' + i) as HTMLButtonElement
    const text = button.querySelector('span')!
    const key = button.querySelector('kbd')!
    button.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      e.preventDefault()
      game.usePower(i as Power)
    })
    button.addEventListener('click', (e) => {
      if (!e.detail) game.usePower(i as Power)
      button.blur()
    })
    return { art, button, text, key, hint: '', state: '' }
  })
  const bar = document.getElementById('powers')!
  return () => {
    const car = game.player
    if (!!car.frozen !== bar.classList.contains('frozen')) bar.classList.toggle('frozen', !!car.frozen)
    const slick = game.powers.slicks.findLast((s) => s.owner === car)
    const pad = document.documentElement.classList.contains('usingPad')
    const blocked = game.mode === 'countdown' || game.out || !!game.lap.finish
    for (const [i, item] of buttons.entries()) {
      const count = game.powers.kit.stock[i]
      const active =
        i === 3
          ? car.frozen || car.iceCooldown
          : i === 0
            ? car.glue
            : i === 2
              ? car.smoke
              : (slick?.left ?? 0)
      const disabled = blocked || !game.powers.canUse(car, i as Power)
      const status = i === 0 && car.oil ? 'oiled' : active ? 'active' : count ? 'ready' : 'empty'
      const state = status + count + disabled + pad
      if (state !== item.state) {
        item.button.dataset.stock = String(count)
        item.button.dataset.status = status
        item.button.setAttribute('aria-disabled', String(disabled))
        item.button.setAttribute(
          'aria-label',
          powers[i] + ', ' + count + (count === 1 ? ' charge' : ' charges') + (active ? ', active' : ''),
        )
        item.key.textContent = pad ? 'LB ' + ['←', '↓', '→', '↑'][i] : String(i + 1)
        item.state = state
      }
      const hint =
        status === 'oiled'
          ? 'Slip!'
          : active
            ? (Math.ceil(active * 10) / 10).toFixed(1) + 's'
            : item.art.label
      if (hint !== item.hint) item.text.textContent = item.hint = hint
    }
  }
}
