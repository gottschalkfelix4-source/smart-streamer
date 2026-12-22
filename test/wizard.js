import { chromium, webkit } from 'playwright-core'
import { createApp } from '../server/app.js'
import { Demo } from './fixture.js'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync } from 'node:fs'
import assert from 'node:assert/strict'
mkdirSync('.check', { recursive: true })
for (const width of [393, 1366, 320]) {
  const engine = new Demo()
  engine.list.forEach((p, i) =>
    Object.assign(p, {
      item: null,
      playing: false,
      model: 'Netzwerklautsprecher',
      available: i < 4,
      pairing: i === 4 ? 'pairing_required' : null,
    }),
  )
  engine.providers = async () => ['airplay']
  engine.call = async (command) => {
    if (command === 'config/players/setup')
      return {
        type: 'form',
        step_id: 'pair_pin',
        flow_id: 'private',
        entries: [{ key: 'pairing_pin' }],
      }
    if (command === 'config/flows/submit') {
      engine.list[4].available = true
      engine.list[4].pairing = null
    }
    return { type: 'finish' }
  }
  const server = createApp({ dir: mkdtempSync('.check/new-'), engine }).listen(
    0,
    '127.0.0.1',
  )
  await once(server, 'listening')
  let browser
  try {
    const mobile = width < 600
    browser = await (mobile ? webkit : chromium).launch(
      mobile ? {} : { channel: 'chrome' },
    )
    const page = await browser.newPage({
      isMobile: mobile,
      hasTouch: mobile,
      viewport: { width, height: mobile ? 844 : 870 },
    })
    page.setDefaultTimeout(4500)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const click = (name) =>
      page.getByRole('button', { name, exact: true }).click()
    const check = async () =>
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      )
    await page.goto('http://127.0.0.1:' + server.address().port)
    await page.getByText('Koppeln').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({
      path: '.check/wizard-' + width + '.png',
      fullPage: true,
    })
    await check()
    await click('Koppeln')
    await page.getByLabel('PIN von Schreibtisch').fill('0145')
    await click('PIN bestätigen')
    await page.getByText('Kopplung abgeschlossen.', { exact: false }).waitFor()
    await page.getByText('Stereo links', { exact: true }).click()
    await page.getByText('Stereo rechts', { exact: true }).click()
    await click('Weiter')
    await page.getByPlaceholder('Raumname').nth(0).fill('Küche')
    await page.getByPlaceholder('Raumname').nth(1).fill('Flur')
    await check()
    await click('Weiter')
    await page.getByPlaceholder('Gruppenname').fill('Haus')
    await click('Weiter')
    await check()
    await click('Einrichtung abschließen')
    await page.getByText('Jetzt läuft').waitFor()
    await page.reload()
    await page.getByText('Jetzt läuft').waitFor()
    await click('Einstellungen')
    await click('Einrichtung öffnen')
    await click('Schließen')
    await click('Räume')
    await page.getByText('Haus', { exact: true }).waitFor()
    assert.deepEqual(errors, [])
    console.log('Wizard OK', width)
  } finally {
    await browser?.close()
    server.close()
  }
}
