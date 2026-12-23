import { smooth } from './math.ts'
import { BLOCK, northPier } from './map.ts'

export const mallId = 4
const [west, middle, east] = northPier.lanes
const { north, south: cross } = northPier
// The front doors face Mint Station, one pavement back from Harbour Run.
// A single footprint locates the roof, shoppers, floor, entrances and maps.
export const arcade = {
  west,
  middle,
  east,
  north,
  cross,
  front: cross + BLOCK - 21,
  left: west - 17,
  right: east + 17,
  back: north - 17,
}
export const insideMall = (x: number, z: number) =>
  x >= arcade.left && x <= arcade.right && z >= arcade.back && z <= arcade.front

export const mall = {
  name: 'Mall Chase',
  key: 'mall',
  feature: 'Shopping arcades · Jelly stacks',
  grid: { x: west, z: cross + BLOCK + 72 },
  corners: [
    [west, north],
    [east, north],
    [east, cross],
    [middle, cross],
    [middle, -180],
    [east, -180],
    [east, 60],
    [0, 60],
    [0, 300],
    [west, 300],
  ],
}
export function mallRoof(x: number, z: number) {
  return smooth(Math.min(x - arcade.left, arcade.right - x, z - arcade.back, arcade.front - z) / 6)
}
