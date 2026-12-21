import type { Skyway } from '../game/skyway.ts'
export { mountain } from '../game/terrain.ts'

// Span three neighbouring runs so each pylon stands in the forest between roads.
export function liftRoutes(track: Skyway) {
  return [
    { s: track.sections.find((a) => a.name === 'Chairlift Run')!.start + 273, side: 1 },
    { s: track.sections.find((a) => a.name === 'Meadow Vista')!.start + 214, side: -1 },
  ]
}
export const liftPitch = 246
