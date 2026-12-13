// Replay a complete, legal keyboard sequence against the actual production site.
// No access to Phaser internals, cheats or writable test state in the game.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { Duel } from '../src/duel.ts'
import { practiced } from '../tests/policy.ts'

const duel = new Duel()
const keys = []
let lastX = 0
while (!duel.result && duel.ticks < 10800) {
  const input = practiced(duel, lastX)
  lastX = input.x
  duel.step(input)
  keys.push([input.x < 0 ? 'KeyA' : input.x > 0 ? 'KeyD' : '',
    input.y < 0 ? 'KeyW' : input.y > 0 ? 'KeyS' : '', input.j ? 'KeyJ' : ''].filter(Boolean))
}
assert.equal(duel.result, 'win')
const record = process.env.CAPTURE === '1'
const browser = await chromium.launch({ channel: 'chrome' })
const context = await browser.newContext({ recordVideo: record ? { dir: 'evidence', size: { width: 1280, height: 720 } } : undefined })
const page = await context.newPage()
const errors = []
page.on('pageerror', e => errors.push(e.message))
try {
  // One 60 Hz frame per browser refresh keeps key edges deterministic even
  // when the host drops a frame while recording. The app still renders every tick.
  await page.addInitScript(sequence => {
    const request = window.requestAnimationFrame.bind(window)
    let last = -1, time = 0, index = 0, held = []
    const send = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code }))
    window.requestAnimationFrame = callback => request(now => {
      if (last !== now) {
        time = last < 0 ? now : time + 16.6667
        last = now
        if (document.querySelector('#hud')?.dataset.mode === 'fight') {
          const current = sequence[index++] ?? []
          for (const code of held) if (!current.includes(code)) send('keyup', code)
          for (const code of current) if (!held.includes(code)) send('keydown', code)
          held = current
        }
      }
      callback(time)
    })
  }, keys)
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:4173/')
  await page.locator('#hud[data-mode=ready]').waitFor()
  await page.keyboard.press('Enter')
  for (const phase of ['Phase II', 'Phase III']) {
    await page.waitForFunction(expected => document.querySelector('#phase').textContent === expected || document.querySelector('#hud').dataset.mode === 'result', phase, { timeout: 160000 })
    assert.equal(await page.locator('#phase').textContent(), phase)
    if (record) await page.screenshot({ path: `evidence/${phase.replace(' ', '-')}.jpg`, quality: 94 })
    console.log(phase, await page.locator('#clock').textContent())
  }
  await page.locator('#hud[data-mode=result]').waitFor({ timeout: 150000 })
  await page.waitForTimeout(700)
  if (record) await page.screenshot({ path: 'evidence/victory.jpg', quality: 94 })
  assert.equal(await page.locator('#title').textContent(), 'Victory')
  assert.equal(await page.evaluate(() => Number(localStorage.getItem('huarong.fastest'))), duel.ticks)
  assert.equal(await page.evaluate(() => Number(localStorage.getItem('huarong.best'))), duel.bestCombo)
  const records = await page.locator('#records').textContent()
  console.log(records, duel.ticks, 'ticks')
  await page.keyboard.press('Enter')
  await page.locator('#hud[data-mode=fight]').waitFor()
  assert.equal(await page.locator('#red .hp').textContent(), '960 / 960')
  await page.reload()
  await page.locator('#hud[data-mode=ready]').waitFor()
  assert.equal(await page.locator('#records').textContent(), records)
  assert.deepEqual(errors, [])
} finally {
  await context.close()
  if (record) console.log('Capture:', await page.video().path())
  await browser.close()
}
