// Coordinates are shared with the pavement shader, minimap, collision field
// and the walking loops around each central island.
export const plazas = [
  { x: -60, z: -120, name: 'Sakura Garden', radius: 11.8, color: 0xff5a96 },
  { x: -300, z: 0, name: 'Lantern Square', radius: 13.6, color: 0xff753a },
  { x: 180, z: 120, name: 'Peach Circuit', radius: 8.4, color: 0xffcc45 },
  { x: 60, z: 360, name: 'Sugar Plaza', radius: 11.2, color: 0x42fff2 },
] as const

export function plazaAt(x: number, z: number) {
  for (const place of plazas) {
    if (Math.abs(x - place.x) < 60 && Math.abs(z - place.z) < 60) return place
  }
}
