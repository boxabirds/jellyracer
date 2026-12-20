import { Soundscape } from '../src/audio/motor.js'
import { cars } from '../src/game/cars.ts'
import { Car } from '../src/game/physics.ts'
import { mkdirSync, writeFileSync } from 'node:fs'
const sr = 48000
mkdirSync('captures/audio', { recursive: true })
// Export the real powertrain and audio graph for repeatable listening
// tests. These WAVs are outputs and are never loaded by the game.
function wav(data) {
  const out = Buffer.alloc(44 + data.byteLength)
  out.write('RIFF', 0)
  out.writeUInt32LE(36 + data.byteLength, 4)
  out.write('WAVEfmt ', 8)
  out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20)
  out.writeUInt16LE(2, 22)
  out.writeUInt32LE(sr, 24)
  out.writeUInt32LE(sr * 4, 28)
  out.writeUInt16LE(4, 32)
  out.writeUInt16LE(16, 34)
  out.write('data', 36)
  out.writeUInt32LE(data.byteLength, 40)
  for (let j = 0; j < data.length; j++) out.writeInt16LE(data[j], 44 + j * 2)
  return out
}
for (const spec of cars) {
  const scene = new Soundscape(sr),
    car = new Car(spec)
  const buffer = new Int16Array(sr * 2 * 10)
  let pos = 0,
    squares = 0,
    peak = 0
  for (let i = 0; i < 1200; i++) {
    const t = i / 120
    car.step(
      {
        gas: +((t > 0.79 && t < 5.56) || (t > 7.67 && t < 9.5)),
        brake: +(t > 5.81 && t < 7.39),
        turn: 0,
        drift: false,
      },
      0.81,
    )
    if (i % 2 === 0)
      scene.update({
        gain: 0.69,
        wet: 0.91,
        rain: 0.04,
        player: {
          rpm: car.rpm,
          gear: car.gear,
          load: car.engine.load,
          boost: car.engine.boost,
          cut: car.engine.cut,
          volume: 1,
          speed: car.speed,
          slip: car.slip,
          spin: car.tyres.spin,
          leftWater: (car.film[0] + car.film[2]) * 0.5,
          rightWater: (car.film[1] + car.film[3]) * 0.5,
          cylinders: spec.cylinders,
          outlets: spec.outlets.x.length,
        },
      })
    const l = new Float32Array(400),
      r = new Float32Array(400)
    scene.render(l, r)
    for (let j = 0; j < l.length; j++) {
      buffer[pos++] = l[j] * 32767
      buffer[pos++] = r[j] * 32767
      squares += l[j] * l[j]
      peak = Math.max(peak, Math.abs(l[j]))
    }
    if (i % 120 === 119) {
      console.log(
        spec.name,
        Math.floor(t),
        Math.round(car.rpm),
        car.gear,
        'dB RMS',
        Math.round(10 * Math.log10(squares / sr)),
        'peak',
        peak.toFixed(2),
      )
      peak = 0
      squares = 0
    }
  }
  writeFileSync('captures/audio/' + spec.id + '.wav', wav(buffer))
}
