import { execFileSync } from 'node:child_process'
import { mkdtempSync, copyFileSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fps, frames, shots, quickFrames, quick } from './cuts.mjs'

const social = (file) => readFileSync('scripts/reel/social/' + file, 'utf8')
const titles = {
  flight: 'Jump',
  sakura: 'Garage',
  drift: 'Drift',
  downpour: 'Rain & wipers',
  versus: 'Two players',
  squash: 'Impact',
  hotel: 'Tunnels',
  barrel: 'Roll',
  drop: 'Bounce',
  loop: 'Sky loop',
  rush: 'Sunrise',
}
const chapters = (timeline) =>
  timeline
    .map(({ start, id }) => [
      start / fps,
      timeline === quick
        ? { ...titles, wipers: 'Rain & wipers', duel: 'Two players', end: 'Garage' }[id]
        : titles[id],
    ])
    .filter(([, title]) => title)
const seconds = (t) =>
  t
    .replace(',', '.')
    .split(':')
    .reduce((a, b) => a * 60 + Number(b), 0)
const captions = (filename) =>
  social(filename)
    .trim()
    .split(/\r?\n\r?\n/)
    .map((block) => {
      const [, times, ...text] = block.split(/\r?\n/)
      return [...times.split(' --> ').map(seconds), text.join(' ')]
    })
const edits = {
  full: { chapters: chapters(shots), captions: captions('Jellyracer.srt'), duration: frames / fps },
  short: {
    chapters: chapters(quick),
    captions: captions('Jellyracer-short.srt'),
    duration: quickFrames / fps,
  },
}
for (const { captions, duration } of Object.values(edits)) {
  let last = 0
  for (const [start, end, text] of captions) {
    if (!(start >= last && start < end && end <= duration && text)) throw Error('Check caption at ' + start)
    last = end
  }
}
const html = social('Preview.html')
  .replace('BRAND_SVG', 'data:image/svg+xml;base64,' + readFileSync('src/ui/brand.svg').toString('base64'))
  .replace('EDIT_TIMING', () => JSON.stringify(edits))
  .replace('PREVIEW_SCRIPT', () => social('player.js'))
const root = process.env.ROOT || 'captures/showreel'
const dest = resolve(root, 'Jellyracer-social.zip')
const temp = mkdtempSync(join(tmpdir(), 'jellyracer-share-'))
try {
  const files = ['Jellyracer.srt', 'Jellyracer-short.srt', 'Post.txt', 'Preview.html']
  writeFileSync(join(temp, 'Preview.html'), html)
  for (const name of files) {
    if (name !== 'Preview.html') copyFileSync('scripts/reel/social/' + name, join(temp, name))
    copyFileSync(join(temp, name), join(root, name))
  }
  for (const kind of ['landscape', 'portrait'])
    for (const ext of ['.mp4', '-short.mp4', '-cover.jpg']) {
      const name = 'Jellyracer-' + kind + ext
      files.push(name)
      copyFileSync(join(root, name), join(temp, name))
    }
  execFileSync('zip', ['-X', '-0', '-q', 'kit.zip', ...files], { cwd: temp })
  execFileSync('unzip', ['-tq', join(temp, 'kit.zip')])
  copyFileSync(join(temp, 'kit.zip'), dest)
  console.log('Wrote', dest)
} finally {
  rmSync(temp, { recursive: true, force: true })
}
