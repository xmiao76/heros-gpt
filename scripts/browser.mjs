import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:4173/')
const { id } = JSON.parse(readFileSync('dist/build.json', 'utf8'))
const capture = process.env.CAPTURE === '1'

async function play(browser, channel, width, blocked) {
  const height = width * 9 / 16
  const record = capture && channel === 'chrome' && width === 1280
  const context = await browser.newContext({ viewport: { width, height },
    recordVideo: record ? { dir: 'evidence', size: { width, height } } : undefined })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('requestfailed', req => errors.push(req.url()))
  page.on('response', res => {
    if (res.status() >= 400 || new URL(res.url()).origin !== url.origin) errors.push(res.url())
  })
  if (blocked) await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('Storage denied', 'SecurityError') },
  }))
  const key = code => page.keyboard.press(code)
  const mode = async value => page.locator(`#hud[data-mode=${value}]`).waitFor({ timeout: 35000 })
  const text = selector => page.locator(selector).textContent()
  const picture = async name => {
    if (capture) await page.screenshot({ path: `evidence/${channel}-${width}-${name}.jpg`, quality: 94 })
  }
  try {
    const response = await page.goto(url.href)
    assert.equal(response.url(), url.href)
    const build = await page.request.get(new URL('build.json', url).href)
    assert.equal((await build.json()).id, id)
    await mode('ready')
    await page.evaluate(() => document.fonts.ready)
    assert.deepEqual(await page.locator('canvas').boundingBox(), { x: 0, y: 0, width, height })
    assert.equal(await text('#prompt'), 'Press Enter to fight')
    await picture('opening')
    await key('Enter')
    await mode('fight')
    await page.keyboard.down('ArrowRight')
    await page.waitForTimeout(350)
    await page.keyboard.up('ArrowRight')
    await key('j')
    await page.waitForFunction(() => document.querySelector('#red .hp').textContent.startsWith('954 /'), null, { timeout: 3000 })
    await picture('strike')
    await page.keyboard.down('w')
    await page.waitForTimeout(650)
    await page.keyboard.up('w')
    await page.waitForTimeout(520)
    assert.equal(await text('#jade .hp'), '100 / 100')
    await picture('dodge')
    await key('p')
    await mode('pause')
    await key('m')
    assert.equal(await text('#sound'), 'Muted')
    assert.match(await text('#records'), /Longest combo 1$/)
    await picture('pause')
    await key('Escape')
    await mode('fight')
    await page.keyboard.down('a')
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await mode('pause')
    const time = await text('#clock')
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await page.waitForTimeout(1100)
    assert.equal(await text('#clock'), time)
    await mode('pause')
    await page.keyboard.up('a')
    await key('Enter')
    await mode('fight')
    await key('Escape')
    await key('r')
    await mode('fight')
    assert.equal(await text('#red .hp'), '960 / 960')
    assert.equal(await text('#clock'), '00:00')
    if (!blocked) {
      await page.reload()
      await mode('ready')
      assert.equal(await text('#sound'), 'Muted')
      assert.match(await text('#records'), /Longest combo 1$/)
      await key('m')
      await key('Enter')
    }
    await mode('result')
    assert.equal(await text('#title'), 'Defeat')
    assert.equal(await text('#prompt'), 'Enter to retry')
    assert.match(await text('#summary'), /Time 00:\d\d\.\d\d.*Best combo 0/)
    await page.waitForTimeout(480)
    await picture('defeat')
    await key('Enter')
    await mode('fight')
    assert.equal(await text('#jade .hp'), '100 / 100')
    assert.equal(await text('#clock'), '00:00')
    assert.equal(await text('#phase'), 'Phase I')
    await key('d')
    await page.waitForTimeout(80)
    await key('d')
    await page.waitForTimeout(100)
    await key('j')
    await page.waitForFunction(() => document.querySelector('#red .hp').textContent.startsWith('949 /'), null, { timeout: 2500 })
    assert.deepEqual(errors, [])
    console.log(`${channel} ${browser.version()} ${width}x${height} storage=${!blocked}: exchange, dodge, pause, blur, mute, restart, loss, retry and shoulder passed`)
  } finally {
    await context.close()
    if (record) console.log('Capture:', await page.video().path())
  }
}

for (const channel of ['chrome', 'msedge']) {
  const browser = await chromium.launch({ channel })
  try {
    for (const width of [1280, 1920]) await play(browser, channel, width, width === 1920)
  } finally { await browser.close() }
}
console.log(`${url.href} build ${id} passed`)
