import { test, expect } from './coverage-fixture.mjs'

const row = '.palm-ui-video-playlist__row'

async function visible(button) {
  return button.evaluate(el => {
    const list = el.closest('ul').getBoundingClientRect()
    const bounds = el.getBoundingClientRect()
    return Math.min(list.right, bounds.right) > Math.max(list.left, bounds.left)
      && Math.min(list.bottom, bounds.bottom) > Math.max(list.top, bounds.top)
  })
}

for (const layout of ['side', 'bottom']) {
  for (const dir of ['ltr', 'rtl']) {
    test('playlist keeps keyboard browsing visible in ' + layout + ' ' + dir, async ({ page }) => {
      await page.goto('/')
      await page.evaluate(({ layout, dir }) => {
        const host = document.getElementById('host')
        host.dir = dir
        host.style.width = '840px'
        const items = Array.from({ length: 12 }, (_, i) => ({ id: String(i), src: '/' + i + '.mp4', title: 'Video ' + i }))
        const options = { items, layout }
        const events = []
        const playlist = media.mountVideoPlaylist(host, { ...options, onChange: id => events.push(['selection', id]) })
        window.api = { events }
        window.patch = patch => playlist.update(Object.assign(options, patch, { onChange: id => events.push(['selection', id]) }))
        window.copy = () => patch({ items: items.map(item => ({ ...item })) })
      }, { layout, dir })
      const rows = page.locator(row)
      const target = rows.nth(10)
      await page.locator('.palm-ui-video-embed__play').focus()
      // Some engines include the scrolling list itself in the Tab order.
      for (let i = 0; i < 12 && !await target.evaluate(el => el.matches(':focus')); i++) {
        await page.keyboard.press('Tab')
      }
      await expect(target).toBeFocused()
      await expect.poll(() => visible(target)).toBe(true)
      await target.evaluate(el => { window.browsed = el })
      for (const change of ['copy', 'heading', 'resize', 'switch']) {
        await page.evaluate(async ({ change, layout }) => {
          if (change === 'copy') copy()
          if (change === 'heading') patch({ title: 'Updated', formatCount: n => n + ' entries' })
          if (change === 'resize') document.getElementById('host').style.width = '288px'
          if (change === 'switch') patch({ layout: layout === 'side' ? 'bottom' : 'side' })
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        }, { change, layout })
        expect(await target.evaluate(el => el === browsed && document.activeElement === el)).toBe(true)
        expect(await visible(target), change).toBe(true)
        await expect(rows.first()).toHaveAttribute('aria-current', 'true')
      }
      expect(await page.evaluate(() => api.events)).toEqual([])
      await page.keyboard.press('Space')
      await expect(target).toHaveAttribute('aria-current', 'true')
      expect(await visible(target)).toBe(true)
      expect(await page.evaluate(() => api.events)).toEqual([['selection', '10']])
      await page.locator('.palm-ui-video-embed__play').focus()
      await page.evaluate(() => patch({ modelValue: '0' }))
      await expect(rows.first()).toHaveAttribute('aria-current', 'true')
      await expect.poll(() => visible(rows.first())).toBe(true)
    })
  }
}
