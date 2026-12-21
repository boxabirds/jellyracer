// Generate the original meshes locally with the Sculta Rust kernel (WASM).
import { valley } from '../models/valley.mjs'
import { alpine } from '../models/alpine.mjs'
import { candyworks } from '../models/candyworks.mjs'
import { refills } from '../models/refill.mjs'
import { loadSculta } from 'sculta-3d'
import { mkdirSync, writeFileSync } from 'node:fs'
import { vehicles } from '../models/vehicles.mjs'
import { cityModels } from '../models/city.mjs'
import { festival } from '../models/festival.mjs'
import { transit } from '../models/transit.mjs'
import { cabin } from '../models/cabin.mjs'

const engine = await loadSculta()
mkdirSync('public/models', { recursive: true })
mkdirSync('captures/sculta', { recursive: true })
for (const [id, make] of Object.entries({
  ...vehicles,
  ...cityModels,
  ...transit,
  ...festival,
  ...cabin,
  ...valley,
  ...alpine,
  ...refills,
  ...candyworks,
})) {
  if (process.argv.length > 2 && !process.argv.includes(id)) continue
  const script = make()
  writeFileSync('captures/sculta/' + id + '.sculta', script + '\n')
  const session = engine.createSession()
  const result = session.eval(script, { strict: true })
  if (!result.ok || result.boolean_approximate) throw new Error(result.text)
  const glb = session.exportSceneBytes('glb')
  writeFileSync('public/models/' + id + '.glb', glb)
  writeFileSync('captures/sculta/' + id + '.png', session.exportScenePngBytes(1024, 'quad'))
  const parts = Object.values(result.parts)
  console.log(
    id,
    parts.length,
    'parts',
    parts.reduce((a, p) => a + p.tris, 0),
    'tris',
    Math.round(glb.length / 1024),
    'KB',
  )
  session.free?.()
}
