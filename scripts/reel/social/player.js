const get = (selector) => document.querySelector(selector)
const editions = JSON.parse(get('#timing').textContent)
let { chapters, captions, duration } = editions.full
const wide = get('#landscape')
const tall = get('#portrait')
const play = get('#play')
const mute = get('#mute')
const cc = get('#cc')
const slider = get('#position')
const time = get('#now')
const caption = get('#subtitle')
const narrow = matchMedia('(max-width: 560px)')
const clock = (t) => '0:' + String(Math.floor(t)).padStart(2, '0')
const buttons = []
let master = wide
let pair = false
let playing = false
let started = false
let soundOff = false
let showCaptions = false
let highlight = -1
let animation
let batch = 0

function menu() {
  buttons.length = 0
  highlight = -1
  get('nav').replaceChildren()
  get('#total').textContent = ' / ' + clock(Math.round(duration))
  slider.max = duration
  chapters.forEach(([t, title]) => {
    const button = document.createElement('button')
    const stamp = document.createElement('span')
    stamp.textContent = clock(t)
    button.append(title, stamp)
    button.onclick = () => {
      seek(t)
      start()
    }
    get('nav').append(button)
    buttons.push(button)
  })
}
function swap(edition) {
  if (chapters === editions[edition].chapters) return
  const resume = playing
  pause()
  started = false
  const cut = editions[edition]
  chapters = cut.chapters
  captions = cut.captions
  duration = cut.duration
  for (const button of document.querySelectorAll('[data-edition]'))
    button.setAttribute('aria-pressed', String(button.dataset.edition === edition))
  const suffix = edition === 'full' ? '' : '-short'
  for (const [video, link] of [
    [wide, '#save-wide'],
    [tall, '#save-tall'],
  ]) {
    const name = 'Jellyracer-' + video.id + suffix + '.mp4'
    get(link).href = name
    video.src = name
    video.load()
  }
  get('#save-cc').href = 'Jellyracer' + suffix + '.srt'
  get('#alert').textContent = ''
  menu()
  paint()
  if (resume) start()
}
function paint() {
  const t = master.ended ? duration : master.currentTime
  const label = clock(master.ended ? Math.round(duration) : t)
  if (slider.getAttribute('aria-valuetext') !== label) {
    time.textContent = label
    slider.setAttribute('aria-valuetext', label)
  }
  slider.value = t
  slider.style.setProperty('--progress', (t / duration) * 100 + '%')
  const current = chapters.findLastIndex(([at]) => t >= at - 0.001)
  if (current !== highlight) {
    buttons[highlight]?.removeAttribute('aria-current')
    highlight = current
    buttons[highlight].setAttribute('aria-current', 'true')
  }
  const text = showCaptions && started ? captions.find(([from, to]) => t >= from && t < to)?.[2] || '' : ''
  if (caption.textContent !== text) caption.textContent = text
}
function progress() {
  if (!playing) return
  if (pair && !wide.seeking && !tall.seeking && !tall.ended) {
    const delta = wide.currentTime - tall.currentTime
    if (Math.abs(delta) > 0.12) tall.currentTime = wide.currentTime
    const rate = Math.abs(delta) < 0.02 || Math.abs(delta) > 0.12 ? 1 : delta > 0 ? 1.05 : 0.95
    if (tall.playbackRate !== rate) tall.playbackRate = rate
  }
  paint()
  animation = requestAnimationFrame(progress)
}
function state(active) {
  playing = active
  play.dataset.playing = String(active)
  play.setAttribute('aria-label', active ? 'Pause' : 'Play')
  cancelAnimationFrame(animation)
}
function pause() {
  batch++
  wide.pause()
  tall.pause()
  tall.playbackRate = 1
  state(false)
  if (pair && Math.abs(tall.currentTime - wide.currentTime) > 0.008) tall.currentTime = wide.currentTime
  paint()
}
function seek(t) {
  started = true
  master.currentTime = Math.max(0, Math.min(duration, t))
  if (pair) tall.currentTime = master.currentTime
  paint()
}
function start() {
  const attempt = ++batch
  started = true
  if (master.ended || master.currentTime >= duration - 0.001) seek(0)
  get('#alert').textContent = ''
  state(true)
  const plays = [master.play()]
  if (pair) plays.push(tall.play())
  Promise.all(plays).catch(() => {
    if (attempt !== batch) return
    pause()
    get('#alert').textContent =
      'Keep the MP4s next to Preview.html in the extracted folder, or play an MP4 directly.'
  })
  progress()
}
function toggle() {
  if (playing) pause()
  else start()
}
function audio() {
  wide.muted = soundOff || master !== wide
  tall.muted = soundOff || master !== tall
  mute.setAttribute('aria-pressed', String(soundOff))
}
function choose(mode) {
  const resume = playing
  const t = master.currentTime
  pause()
  get('main').dataset.mode = mode
  for (const view of document.querySelectorAll('[data-view]'))
    view.setAttribute('aria-pressed', String(view.dataset.view === mode))
  pair = mode === 'both'
  master = mode === 'portrait' ? tall : wide
  audio()
  if (started) seek(t)
  if (resume) start()
}
for (const video of [wide, tall]) {
  video.onclick = toggle
  video.onended = () => {
    if (master === video) pause()
  }
}
for (const view of document.querySelectorAll('[data-view]')) view.onclick = () => choose(view.dataset.view)
for (const cut of document.querySelectorAll('[data-edition]')) cut.onclick = () => swap(cut.dataset.edition)
play.onclick = toggle
slider.oninput = () => seek(Number(slider.value))
mute.onclick = () => {
  soundOff = !soundOff
  audio()
}
cc.onclick = () => {
  showCaptions = !showCaptions
  cc.setAttribute('aria-pressed', String(showCaptions))
  paint()
}
document.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return
  if (e.code === 'Space' && !e.target.matches('button, a')) toggle()
  else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight')
    seek(master.currentTime + (e.code === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 1 / 60 : 3))
  else if (e.code === 'KeyM') mute.click()
  else return
  e.preventDefault()
})
narrow.addEventListener('change', () => {
  if (narrow.matches && pair) choose('portrait')
})
menu()
choose(narrow.matches || innerHeight > innerWidth ? 'portrait' : 'both')
