import { smooth } from './math.ts'

export const mallId = 4
// The arcades occupy two city blocks and the promenade in front of
// them. Keep the cut-throughs at every junction open to free roam.
export const mall = {
  name: 'Mall Chase',
  key: 'mall',
  feature: 'Shopping arcades · Jelly stacks',
  corners: [
    [0, -300],
    [240, -300],
    [240, -180],
    [120, -180],
    [120, 60],
    [360, 60],
    [360, 300],
    [-120, 300],
    [-120, 180],
    [0, 180],
  ],
}
export function mallRoof(x: number, z: number) {
  return smooth(Math.min(x + 17, 257 - x, z + 317, -81 - z) / 6)
}
