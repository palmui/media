import { test, expect } from './coverage-fixture.mjs'
import { capture, contrastingPixels } from './paint.mjs'

test.afterEach(async ({ page }) => { await page.evaluate(() => window.api?.destroy()) })

for (const width of [320, 840]) {
  for (const playing of [false, true]) {
    test('late waveform keeps stationary ' + (playing ? 'playing' : 'paused') + ' scrub at ' + width, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/tests/browser/audio.html?peaks')
      await expect(page.locator('body')).toHaveAttribute('data-ready', 'true')
      await expect.poll(() => page.evaluate(() => api.player.state.duration)).toBe(12)
      await page.evaluate(() => api.deferPeaks())
      if (playing) {
        await page.locator('#first .audio-player__button--primary').click()
        await expect.poll(() => page.evaluate(() => api.player.state.currentTime)).toBeGreaterThan(0.1)
      }
      await page.evaluate(() => {
        const prototype = HTMLMediaElement.prototype
        const original = Object.getOwnPropertyDescriptor(prototype, 'currentTime')
        window.writes = []
        Object.defineProperty(prototype, 'currentTime', { ...original, set(time) {
          window.writes.push({ time, paused: this.paused })
          original.set.call(this, time)
        } })
      })
      const area = page.locator('#first .audio-player__seek-area')
      await expect(area).toHaveAttribute('data-timeline', 'progress')
      const box = await area.boundingBox()
      await page.mouse.move(box.x + 0.17 * box.width, box.y + box.height / 2)
      await page.mouse.down()
      const preview = await page.evaluate(() => api.player.state.scrubTime)
      expect(preview).toBeGreaterThan(0)
      await page.evaluate(() => api.publish())
      await expect(area).toHaveAttribute('data-timeline', 'waveform')
      expect(await page.evaluate(() => [api.player.state.scrubTime, window.writes])).toEqual([preview, []])
      await page.mouse.up()
      const writes = await page.evaluate(() => window.writes)
      expect(writes).toHaveLength(1)
      expect(writes[0].paused).toBe(true)
      expect(writes[0].time).toBeCloseTo(preview, 3)
      await expect.poll(() => page.evaluate(() => api.player.state.status)).toBe(playing ? 'playing' : 'paused')
    })
  }
}

for (const dir of ['ltr', 'rtl']) {
  test('localized playlist heading wraps within the audio card ' + dir, async ({ page }) => {
    const label = 'Wiedergabelistenübersicht'
    await page.goto('/tests/browser/audio.html?list=' + encodeURIComponent(label))
    await expect(page.locator('#first ol')).toHaveAccessibleName(label)
    const heading = page.locator('#first .audio-player__list-heading')
    await expect(heading).toHaveText(label)
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 })
      for (const size of [16, 32]) {
        expect(await heading.evaluate((el, { dir, size }) => {
          document.documentElement.dir = dir
          document.documentElement.style.fontSize = size + 'px'
          document.body.style.margin = '18px'
          const range = document.createRange()
          range.selectNodeContents(el)
          const box = el.getBoundingClientRect()
          return document.documentElement.scrollWidth <= innerWidth && [...range.getClientRects()]
            .every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1)
        }, { dir, size }), width + 'px at ' + size).toBe(true)
      }
    }
  })
}

test('forced-color keyboard focus contrasts with Play and both track states', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Chromium forced-color emulation')
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 840, height: 900 })
  await page.goto('/tests/browser/audio.html?list=Playlist')
  const controls = page.locator('#first .audio-player__button--primary, #first .audio-player__track')
  await expect(controls).toHaveCount(3)
  await expect(controls.nth(1)).toHaveAttribute('aria-current', 'true')
  await expect.poll(() => page.evaluate(() => api.player.state.duration)).toBe(12)
  for (const control of await controls.all()) {
    const before = await capture(page, control, 3)
    for (let i = 0; i < 20 && !await control.evaluate(el => el.matches(':focus-visible')); i++) {
      await page.keyboard.press('Tab')
    }
    await expect(control).toBeFocused()
    const after = await capture(page, control, 3)
    expect.soft(await contrastingPixels(page, before, after, 3)).toBeGreaterThan(80)
  }
})
