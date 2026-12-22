import { chromium, webkit } from 'playwright-core'
import { seed } from './fixture.js'
import { createApp } from '../server/app.js'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync } from 'node:fs'
import assert from 'node:assert/strict'
mkdirSync('.check', { recursive: true })
const dir = mkdtempSync('.check/run-')
const server = createApp({ dir, engine: seed(dir) }).listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
let browser
try {
  const safari = process.env.BROWSER_CHANNEL === 'webkit'
  browser = safari
    ? await webkit.launch({ headless: true })
    : await chromium.launch({
        channel: process.env.BROWSER_CHANNEL || 'chrome',
        headless: true,
      })
  for (const [width, height] of [
    [1440, 970],
    [393, 852],
    [320, 680],
    [914, 810],
  ]) {
    const mobile = width < 620
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: mobile,
      hasTouch: mobile,
    })
    const errors = []
    page.setDefaultTimeout(5000)
    page.on('pageerror', (err) => errors.push(err.message))
    let offline = false
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return
      if (
        offline &&
        msg.location().url === url + '/api/state' &&
        msg.text().startsWith('Failed to load resource')
      )
        return
      errors.push(msg.location().url + ' ' + msg.text())
    })
    const button = (name) => page.getByRole('button', { name, exact: true })
    const click = (name) => button(name).click()
    const check = async () =>
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
        'overflow at ' + width,
      )
    await page.goto(url)
    await page.getByText('Higher Ground', { exact: true }).first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.waitForLoadState('networkidle')
    await page.screenshot({
      path: '.check/' + (safari ? 'webkit-' : 'home-') + width + '.png',
      fullPage: !mobile,
    })
    await check()
    if (width !== 320 && width !== 914) {
      await click('Lautsprecher einzeln regeln')
      const level = page.getByRole('slider', { name: 'Stereo links' })
      await level.press('ArrowDown')
      await page.waitForFunction(
        async () =>
          (await (await fetch('/api/state')).json()).players[0].volume === 41,
        null,
        { polling: 250 },
      )
      await level.press('ArrowUp')
      await page.waitForFunction(
        async () =>
          (await (await fetch('/api/state')).json()).players[0].volume === 42,
        null,
        { polling: 250 },
      )
      await click('Schließen')
      await click('Pause')
      await click('Abspielen')
      if (!(await button('Aus Favoriten entfernen').count()))
        await click('Als Favorit speichern')
      await button('Aus Favoriten entfernen').waitFor()
      await click('Räume')
      await click('Raum anlegen')
      await page.getByLabel('Name', { exact: true }).fill('Terrasse ' + width)
      await click('Speichern')
      await page
        .getByText('Terrasse ' + width, { exact: true })
        .first()
        .waitFor()
      await click('Gruppe anlegen')
      await page.getByLabel('Name', { exact: true }).fill('Party ' + width)
      await page.getByLabel('Küche', { exact: true }).check()
      await page.getByLabel('Büro', { exact: true }).check()
      await click('Speichern')
      await page.getByText('Party ' + width, { exact: true }).click()
      await click('Spotify')
      await page.getByRole('searchbox').fill('coast')
      await page.getByText('Coastal Drive', { exact: true }).first().click()
      await page.locator('.metadata h1').getByText('Coastal Drive').waitFor()
      await page.reload()
      await page
        .locator('.route')
        .getByText('Party ' + width)
        .waitFor()
      await click('Favoriten')
      await page.getByText('Higher Ground').first().waitFor()
      await check()
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.waitForFunction(
        () =>
          getComputedStyle(document.querySelector('.track button')).color ===
          'rgb(247, 245, 242)',
      )
      await page.screenshot({
        path: '.check/' + (safari ? 'webkit-dark-' : 'dark-') + width + '.png',
      })
      await page.waitForFunction(() => !!navigator.serviceWorker?.controller)
      offline = true
      await page.context().setOffline(true)
      await page.reload()
      await page.getByText('Erneut versuchen').waitFor()
    }
    assert.deepEqual(
      errors
        .filter(
          (e) =>
            !e.includes('ERR_INTERNET_DISCONNECTED') &&
            !e.includes('Internet connection appears to be offline'),
        )
        .map((e) => e.slice(-170)),
      [],
    )
    await page.close()
    console.log('OK ' + width + 'x' + height)
  }
} finally {
  await browser?.close()
  server.close()
}
