// 16 bars at 90 BPM. A beat is 40 frames at 60 Hz, so no edit needs a
// fractional frame. The first hit is four bars into the original recording.
export const fps = 60
export const beat = 40
export const music = 'music/in-game/Solaar Power.m4a'
export const raceDirectory = process.env.RACE || 'replay'
export const offset = (16 * beat) / fps
const fallStart = 1.5
export const shots = [
  { id: 'flight', beats: 2, car: 0, course: 3, s: 523.35, rate: 0.5, light: 1, pace: 0.93 },
  { id: 'neon', beats: 2, car: 2, course: 3, s: 1276, light: 1 },
  { id: 'sakura', beats: 1, car: 0, display: true, light: 3 },
  { id: 'ramune', beats: 1, car: 1, display: true, light: 1 },
  { id: 'yuzu', beats: 2, car: 2, display: true, light: 0 },
  { id: 'drift', beats: 4, car: 0, light: 3, roam: true, from: 2.69, hud: 'drift' },
  { id: 'walkers', beats: 3, car: 1, light: 0, roam: true, rate: 0.5, from: 0.103 },
  // Run south for an uninterrupted view down the boulevard in the rain.
  { id: 'downpour', beats: 2, car: 1, course: 3, light: 1, rain: true, from: 3.27, hud: 'race' },
  { id: 'wipers', beats: 6, car: 1, course: 3, light: 1, rain: true, from: 4.6, inside: true },
  { id: 'versus', beats: 2, car: 1, course: 3, trace: true, light: 0, from: 0.26 },
  { id: 'duel', beats: 6, car: 1, course: 3, trace: true, split: true, light: 0, from: 4.84 },
  { id: 'squash', beats: 3, car: 0, roam: true, light: 1, rate: 0.5 },
  { id: 'hotel', beats: 3, car: 2, course: 3, light: 1, s: 1009 },
  { id: 'metro', beats: 3, car: 2, inside: true, course: 3, light: 3, s: 1931 },
  { id: 'barrel', beats: 4, car: 1, course: 3, light: 3, s: 3662 },
  { id: 'drop', beats: 2, car: 0, course: 3, light: 1, fall: fallStart },
  { id: 'bounce', beats: 2, car: 0, course: 3, light: 1, fall: fallStart + (2 * beat) / fps },
  { id: 'loop', beats: 8, car: 0, course: 3, light: 1, s: 706 },
  { id: 'rush', beats: 4, car: 2, light: 3, from: 2.92, hud: 'race' },
  { id: 'end', beats: 4, car: 0, display: true, light: 0 },
]
let at = 0
for (const shot of shots) {
  if (!Number.isInteger((120 * (shot.rate ?? 1)) / fps) || (shot.rate ?? 1) <= 0)
    throw Error('Use whole physics steps for ' + shot.id)
  shot.start = at
  shot.frames = shot.beats * beat
  at += shot.frames
}
export const frames = at
if (frames !== 2560) throw Error('The reel must remain on its 64-beat grid')

// Keep the complete flight, inversion and end card in a sub-15-second edit.
const quickBeats = { flight: 2, wipers: 4, duel: 4, loop: 8, end: 4 }
export const quick = []
for (const shot of shots) {
  const beats = quickBeats[shot.id]
  if (!beats) continue
  if (beats > shot.beats) throw Error('Shot too short for the quick edit')
  const start = quick.reduce((total, s) => total + s.frames, 0)
  quick.push({ ...shot, start, beats, frames: beats * beat, sourceFrames: shot.frames })
}
export const quickFrames = quick.reduce((total, s) => total + s.frames, 0)
if (quickFrames !== 880) throw Error('The quick edit needs 22 beats')

export const size = (vertical, scale = 1, split = false) => ({
  width: Math.round(((vertical ? 1080 : 1920) * scale) / (split && !vertical ? 2 : 1)),
  height: Math.round(((vertical ? 1920 : 1080) * scale) / (split && vertical ? 2 : 1)),
})
