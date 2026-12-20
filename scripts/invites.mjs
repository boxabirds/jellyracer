// Check the full recipient path, including a code collision, a host
// handoff and the guest returning to the empty room after a reload.
import { launchBrowser } from './browser.mjs'
import assert from 'node:assert/strict'
import { newCode, displayCode } from '../src/net/protocol.ts'
const origin = new URL(process.env.URL || 'http://127.0.0.1:8787').origin
const local = ['127.0.0.1', 'localhost'].includes(new URL(origin).hostname)
const browser = await launchBrowser(['--disable-renderer-backgrounding'])
const errors = []
async function open(url = origin) {
  const page = await browser.newPage({ viewport: { width: 970, height: 640 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(17000)
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  return page
}
const attempt = async (page, code) => {
  await page.evaluate((value) => {
    const random = crypto.getRandomValues.bind(crypto)
    // Supply a single candidate. Only the invite allocator uses this shape.
    crypto.getRandomValues = (array) => {
      if (array instanceof Uint32Array && array.length === 1) {
        crypto.getRandomValues = random
        array[0] = Number(value)
        return array
      }
      return random(array)
    }
  }, code)
  await page.click('#createRoom')
  await page.locator('#ready').filter({ hasText: 'Ready' }).waitFor()
  return new URL(page.url()).pathname.slice(1)
}
try {
  const a = await open()
  await a.keyboard.press('j')
  const field = a.locator('#inviteCode')
  await field.waitFor()
  assert.equal(await a.locator('#previousRooms').isVisible(), false)
  const initial = '0' + newCode().slice(1)
  await field.pressSequentially('001-999')
  assert.equal(await field.inputValue(), '001-999')
  for (let i = 0; i < 3; i++) await field.press('Backspace')
  assert.equal(await field.inputValue(), '001')
  await field.pressSequentially('008')
  assert.equal(await field.inputValue(), '001-008')
  await field.fill('abc123')
  await field.press('Enter')
  await a.locator('#codeError').filter({ hasText: 'six digits' }).waitFor()
  if (local) {
    // Use only the local Worker to test an unassigned test room.
    await field.fill(initial)
    await field.press('Enter')
    await a.locator('#codeError').filter({ hasText: 'Game not found' }).waitFor()
    assert.equal(await field.inputValue(), displayCode(initial))
    assert.equal(await a.locator('.rejoinRoom').count(), 0)
    assert.equal(new URL(a.url()).pathname, '/')
  }
  const first = await attempt(a, initial)
  if (local) assert.equal(first, initial)
  assert.equal(await a.textContent('#roomKey'), displayCode(first))
  const url = a.url()
  await a.fill('#driverName', 'Aster')
  await a.press('#driverName', 'Enter')
  await a.locator('#ready').filter({ hasText: 'Change selection' }).waitFor()
  const b = await open()
  await b.click('#friends')
  const second = await attempt(b, first)
  assert.notEqual(second, first)
  assert.equal(await b.textContent('#roomKey'), displayCode(second))
  await b.click('#close')
  await b.click('#recentGames')
  assert.equal(await b.locator('.rejoinRoom').count(), 1)
  await b.click('.forgetRoom')
  assert.equal(await b.locator('#previousRooms').isVisible(), false)
  await b.fill('#inviteCode', url)
  assert.equal(await b.inputValue('#inviteCode'), displayCode(first))
  await b.press('#inviteCode', 'Enter')
  await b.locator('#otherDriver').filter({ hasText: 'Aster' }).waitFor()
  assert.equal(b.url(), url)
  await b.fill('#driverName', 'Aster')
  await b.click('#ready')
  await b.locator('#roomMessage').filter({ hasText: 'already' }).waitFor()
  assert.equal(await b.evaluate(() => localStorage.getItem('jellyracer.driver')), null)
  await a.close()
  await b.locator('#waitFor button:enabled').first().waitFor()
  await b.click('#close')
  await b.reload({ waitUntil: 'domcontentloaded' })
  await b.click('#recentGames')
  assert.equal(await b.locator('.rejoinRoom').count(), 1)
  await b.click('.rejoinRoom')
  await b.locator('#ready').filter({ hasText: 'Ready' }).waitFor()
  assert.equal(b.url(), url)
  assert.deepEqual(errors, [])
  console.log(
    'Leading zero, editing, invalid input, collision retry, link paste, Enter, host handoff, history and removal passed',
    local ? 'including unknown local code' : '',
  )
} finally {
  await browser.close()
}
