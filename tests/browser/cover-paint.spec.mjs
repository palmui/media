import { test, expect } from './coverage-fixture.mjs'
import { capture, contrastingPixels } from './paint.mjs'

const image = color => 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="' + color + '"/></svg>',
)

async function images(page, color, theme = 'midnight') {
  await page.goto('/tests/browser/images.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true')
  await page.evaluate(({ src, theme }) => {
    document.documentElement.dataset.palmTheme = theme
    document.getElementById('host').classList.add('palm-ui')
    document.getElementById('image').style.width = '100%'
    window.revealOptions = { src, title: 'Color', subtitle: 'A readable caption', aspectRatio: '16 / 9', animate: false }
    api.reveal.update(revealOptions)
    const items = api.items.slice(0, 2).map(item => ({ ...item, image: src }))
    api.gallery.update({ items, animate: false })
  }, { src: color ? image(color) : '', theme })
  if (color) {
    const images = page.locator('img')
    await expect(images).toHaveCount(4)
    await images.evaluateAll(nodes => nodes.forEach(el => { el.loading = 'eager' }))
    await expect.poll(() => images.evaluateAll(nodes => nodes.every(el => el.complete && el.naturalWidth === 640))).toBe(true)
    await images.evaluateAll(nodes => Promise.all(nodes.map(el => el.decode())))
  }
}

for (const dir of ['ltr', 'rtl']) {
  test('landscape reveal retains complete enlarged copy ' + dir, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 320, height: 1100 })
    for (const color of ['white', null]) {
      await images(page, color)
      await page.evaluate(dir => {
        document.documentElement.dir = dir
        document.documentElement.style.fontSize = '32px'
        document.getElementById('host').style.width = '288px'
      }, dir)
      const reveal = page.locator('.palm-ui-image-color-reveal')
      await page.keyboard.press('Tab')
      await expect(reveal).toBeFocused()
      await page.keyboard.press('Space')
      await expect(reveal).toHaveAttribute('aria-pressed', 'true')
      const original = await reveal.boundingBox()
      const subtitle = 'This photo shows a hidden trail beside the river that winds through the valley and climbs into the tall trees above the town near the old stone bridge.'
      await page.evaluate(subtitle => api.reveal.update({ ...revealOptions, subtitle }), subtitle)
      await expect(page.locator('.palm-ui-image-color-reveal__subtitle')).toHaveText(subtitle)
      expect(await reveal.evaluate(el => {
        const frame = el.getBoundingClientRect()
        const text = el.querySelector('.palm-ui-image-color-reveal__caption')
        const range = document.createRange()
        range.selectNodeContents(text)
        return [...range.getClientRects()].every(r => r.top >= frame.top - 1 && r.bottom <= frame.bottom + 1
          && r.left >= frame.left - 1 && r.right <= frame.right + 1)
      })).toBe(true)
      await page.evaluate(() => api.reveal.update(revealOptions))
      await expect(reveal).toBeFocused()
      await expect.poll(async () => (await reveal.boundingBox()).height).toBe(original.height)
      await page.keyboard.press('Tab')
      await expect(page.locator('.palm-ui-expanding-gallery__panel').first()).toBeFocused()
    }
  })
}

async function focusPaint(page, action, padding = 0) {
  const box = await action.boundingBox()
  const before = await capture(page, action, padding)
  await page.keyboard.press('Tab')
  await expect(action).toBeFocused()
  expect(await action.evaluate(el => el.matches(':focus-visible'))).toBe(true)
  const after = await capture(page, action, padding)
  const pixels = await contrastingPixels(page, before, after, 3)
  expect.soft(pixels).toBeGreaterThan(box.width + box.height)
}

for (const forcedColors of ['none', 'active']) {
  for (const color of ['white', 'black']) {
    test('keyboard focus above ' + color + ' covers, forced colors ' + forcedColors, async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'Chromium paint comparison')
      test.setTimeout(30000)
      await page.emulateMedia({ forcedColors, reducedMotion: 'reduce' })
      await page.setViewportSize({ width: 900, height: 1100 })
      await images(page, color)
      await page.keyboard.press('Tab')
      const selected = page.locator('.palm-ui-expanding-gallery__panel').first()
      await focusPaint(page, selected)
      await expect(selected).toHaveAttribute('aria-pressed', 'true')
      await page.goto('/')
      for (const variant of ['poster', 'overlay', 'filled', 'publication', 'embed']) {
        await page.evaluate(({ variant, thumbnail }) => {
          window.card?.destroy()
          document.documentElement.dataset.palmTheme = 'midnight'
          host.classList.add('palm-ui')
          host.style.width = '420px'
          window.card = media.mountVideoCard(host, { variant, thumbnail, title: 'Alpha', src: '/local.mp4' })
          document.getElementById('unrelated').tabIndex = -1
          document.getElementById('unrelated').focus()
        }, { variant, thumbnail: image(color) })
        const thumbnail = page.locator('#host img')
        await thumbnail.evaluate(el => { el.loading = 'eager' })
        await expect.poll(() => thumbnail.evaluate(el => el.naturalWidth)).toBe(640)
        await thumbnail.evaluate(el => el.decode())
        await test.step(variant, () => focusPaint(page, page.locator('#host button'), variant === 'embed' ? 8 : 0))
        await expect(page.locator('video, iframe')).toHaveCount(0)
      }
    })
  }
}

for (const theme of ['midnight', 'porcelain', 'paper']) {
  test('gallery title and reveal subtitle contrast in ' + theme, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Chromium paint comparison')
    await page.setViewportSize({ width: 900, height: 1000 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const color of ['white', null]) {
      await images(page, color, theme)
      await page.keyboard.press('Tab')
      await page.keyboard.press('Space')
      for (const selector of ['.palm-ui-image-color-reveal__subtitle', '.palm-ui-expanding-gallery__title']) {
        const text = page.locator(selector).first()
        const shown = await capture(page, text)
        await text.evaluate(el => { el.style.visibility = 'hidden' })
        const background = await capture(page, text)
        expect.soft(await contrastingPixels(page, shown, background, 4.5), selector + ' on ' + color).toBeGreaterThan(10)
      }
    }
  })
}
