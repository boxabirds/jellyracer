// Playwright forces active focus on its own pages. Use Chrome's pipe to
// exercise a real background tab, followed by full JS suspension.
import assert from 'node:assert/strict'
const origin = new URL(process.env.URL || 'http://127.0.0.1:8787').origin
let peer, pulse
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { once } from 'node:events'
const profile = mkdtempSync(join(tmpdir(), 'jelly-tabs-'))
const b = spawn(
  process.env.CHROME_PATH ||
    (process.platform === 'darwin'
      ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
      : 'google-chrome'),
  [
    '--user-data-dir=' + profile,
    '--remote-debugging-pipe',
    '--headless',
    '--no-first-run',
    '--no-default-browser-check',
    '--use-angle=metal',
    '--window-size=1040,780',
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
)
let id = 0,
  buf = ''
const pending = new Map()
const call = (method, params = {}, sessionId) =>
  new Promise((resolve, reject) => {
    const seq = ++id
    const deadline = setTimeout(() => {
      pending.delete(seq)
      reject(new Error('Timeout ' + method))
    }, 20000)
    pending.set(seq, (packet) => {
      clearTimeout(deadline)
      if (packet.error) reject(new Error(packet.error.message))
      else resolve(packet.result)
    })
    b.stdio[3].write(JSON.stringify({ id: seq, method, params, sessionId }) + '\0')
  })
b.stdio[4].setEncoding('utf8')
b.stdio[4].on('data', (chunk) => {
  const packets = (buf + chunk).split('\0')
  buf = packets.pop()
  for (const part of packets) {
    const packet = JSON.parse(part)
    pending.get(packet.id)?.(packet)
    pending.delete(packet.id)
  }
})
try {
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true })
  const page = (method, params) => call(method, params, sessionId)
  const run = async (expression) => {
    const { result, exceptionDetails } = await page('Runtime.evaluate', {
      expression,
      userGesture: true,
      returnByValue: true,
      awaitPromise: true,
    })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text)
    return result.value
  }
  await page('Page.enable')

  const until = async (check) => {
    const deadline = Date.now() + 15000
    while (!(await run(check))) {
      if (Date.now() > deadline)
        throw new Error('Timed out on ' + check + ' ' + (await run('document.body.innerText.slice(-390)')))
      await wait(45)
    }
  }
  const key = async (code, key, press = 'both') => {
    if (press !== 'up') await page('Input.dispatchKeyEvent', { type: 'keyDown', key, code })
    if (press !== 'down') await page('Input.dispatchKeyEvent', { type: 'keyUp', key, code })
  }
  await page('Page.navigate', { url: origin + '/?map=neon&car=ramune&rounds=2' })
  await until("!!window.game && document.querySelector('#boot').hidden")
  await run(`window.events=[];window.socketEvents=[];window.WebSocket=class extends WebSocket {
    constructor(...args){super(...args);this.addEventListener("close",e=>socketEvents.push([e.code,e.wasClean,e.reason]))}
  };for(const s of ['visibilitychange','resume','freeze'])document.addEventListener(s,()=>window.events.push([s,document.hidden]))
  document.querySelector('#friends').click()
  document.querySelector('#createRoom').click()`)
  await until("!document.querySelector('#share').disabled && location.pathname.length===7")
  const code = await run('location.pathname.slice(1)')
  await run(`const nameEl=document.querySelector('#driverName')
    nameEl.value='Nova'
    nameEl.dispatchEvent(new Event('input'))
    document.getElementById('ready').click()`)
  const packets = []
  peer = new WebSocket(origin.replace(/^http/, 'ws') + '/api/rooms/' + code, { headers: { Origin: origin } })
  let confirmed = false
  peer.onmessage = (e) => {
    const packet = JSON.parse(e.data)
    if (packet.type === 'state' && !confirmed) {
      confirmed = true
      peer.send(
        JSON.stringify({ type: 'ready', name: 'Mira', car: 2, rounds: 2, continuous: true, ready: true }),
      )
    }
    if (packet.type === 'pose') packets.push(packet)
  }
  await until("game.mode==='countdown'")
  const start = await run('game.online.room.start')
  pulse = setInterval(() => {
    if (peer.readyState === 1)
      peer.send(
        JSON.stringify({ type: 'pose', start, pose: [2.18, 12, 0, 0, 0, 0, 1550, 1, 0, 0, 0, 0, 0, 0] }),
      )
  }, 66)
  await until("document.getElementById('settings').title.includes('live')")
  assert.deepEqual(await run('[game.lap.rounds,...game.powers.kit.stock]'), [2, 0, 0, 0])
  await key('Escape', 'Escape')
  await key('KeyP', 'p')
  await key('KeyH', 'h')
  assert.ok(await run("!game.paused && document.querySelector('#shade').hidden"))
  await run("document.getElementById('settings').click()")
  assert.ok(
    await run(
      "!game.paused && !document.getElementById('liveNotice').hidden && document.getElementById('restart').hidden",
    ),
  )
  await until("game.mode==='race'&&game.timer>0.15")
  await key('Escape', 'Escape')
  await key('Digit1', '1')
  assert.ok(await run("!car.glue && document.getElementById('shade').hidden"))
  console.log('Multiplayer keyboard, settings and start-empty checks passed')
  await key('KeyW', 'w', 'down')
  await until('game.powers.kit.stock[0]===1')
  await key('Digit1', '1')
  await key('Space', ' ')
  await until('car.glued && game.nitro.remaining>4 && car.speed>15')
  const sample = () =>
    run(
      '({hidden:document.hidden, mode:game.mode,paused:game.paused,timer:game.timer,elapsed:game.online.elapsed,glue:car.glue,boost:game.nitro.remaining,speed:car.speed,z:car.z,events:window.events})',
    )
  const before = await sample()
  const mark = packets.length
  const other = await call('Target.createTarget', { url: 'about:blank' })
  await call('Target.activateTarget', other)
  await until('document.hidden')
  await wait(1750)
  const away = await sample()
  const reported = packets.slice(mark).filter((p) => p.kind === undefined)
  console.log('Hidden tab', away, 'packets received by friend', reported.length)
  assert.ok(away.hidden && !away.paused && away.timer > before.timer + 1.4 && away.z < before.z - 4)
  assert.ok(away.glue < before.glue - 1.4 && away.boost < before.boost - 1.4)
  assert.ok(reported.length > 4 && reported.at(-1).pose[1] < before.z - 4 && !reported.at(-1).pose[8])
  assert.equal(packets.filter((p) => p.kind === 0).length, 1)
  await page('Page.setWebLifecycleState', { state: 'frozen' })
  await wait(4300)
  const cutoff = packets.length
  const denied = await new Promise((resolve, reject) => {
    const ws = new WebSocket(origin.replace(/^http/, 'ws') + '/api/rooms/' + code, {
      protocols: ['resume.' + crypto.randomUUID()],
      headers: { Origin: origin },
    })
    const stop = setTimeout(() => {
      ws.close()
      reject(new Error('Unrecognised ticket accepted'))
    }, 4000)
    ws.onclose = (e) => {
      clearTimeout(stop)
      resolve(e.code)
    }
  })
  assert.equal(denied, 4008)
  await page('Page.setWebLifecycleState', { state: 'active' })
  await call('Target.activateTarget', { targetId })
  await wait(350)
  console.log('After wake', await run('[document.hidden,events,socketEvents,game.mode,game.timer]'))
  await until('!document.hidden && game.timer > ' + (away.timer + 3.8))
  const back = await sample()
  console.log('Resumed tab', back)
  assert.deepEqual(back.events, [
    ['visibilitychange', true],
    ['freeze', true],
    ['resume', true],
    ['visibilitychange', false],
  ])
  assert.ok(!back.paused && back.mode === 'race' && Math.abs(back.timer - back.elapsed) < 0.2)
  assert.ok(!back.glue && !back.boost && (await run('game.nitro.cooldown>0')))
  assert.ok(await run("document.getElementById('shade').hidden && car.throttle<0.01"))
  await key('KeyW', 'w', 'up')
  await key('KeyW', 'w', 'down')
  await until('car.throttle>0.5')
  const deadline = Date.now() + 5000
  while (!packets.slice(cutoff).some((p) => p.pose[8] > 0 && p.slot === 0 && p.start === start)) {
    if (Date.now() > deadline) throw new Error('Peer did not receive resumed input')
    await wait(100)
  }
  assert.equal(await run('game.online.room.start'), start)
  assert.equal(await run('game.online.self.name'), 'Nova')
  console.log(
    'The hidden car kept moving. Returning from a full freeze caught up on the room clock and accepted new controls.',
  )
} finally {
  clearInterval(pulse)
  peer?.close()
  if (b.exitCode === null) {
    const closed = once(b, 'exit')
    await call('Browser.close').catch(() => b.kill())
    await closed
  }
  rmSync(profile, { recursive: true, force: true, maxRetries: 4 })
}
