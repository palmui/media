import { test, expect } from './coverage-fixture.mjs'

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 })
  await page.goto('/')
  await page.evaluate(() => {
    const host = document.getElementById('host')
    host.classList.add('palm-ui')
    document.documentElement.style.fontSize = '32px'
    window.render = async (name, width, options) => {
      host.style.width = width + 'px'
      window.current?.destroy()
      const bindings = { embed: media.mountVideoEmbed, playlist: media.mountVideoPlaylist, card: media.mountVideoCard }
      window.current = bindings[name](host, options)
    }
    window.bounds = selector => host.querySelector(selector).getBoundingClientRect()
    window.inside = (outer, inner) => inner.left >= outer.left - 1 && inner.right <= outer.right + 1
      && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1
    window.overlap = (a, b) => a.right > b.left && b.right > a.left && a.bottom > b.top && b.bottom > a.top
    window.lines = selector => {
      const node = [...host.querySelector(selector).childNodes].find(node => node.nodeType === 3 && node.textContent.trim())
      const range = document.createRange()
      range.selectNodeContents(node)
      return [...range.getClientRects()]
    }
  })
})

for (const dir of ['ltr', 'rtl']) {
  test('localized playlist count and distinctive row endings wrap ' + dir, async ({ page }) => {
    const result = await page.evaluate(async dir => {
      document.documentElement.dir = dir
      const items = Array.from({ length: 12 }, (_, i) => ({
        id: String(i), src: '/' + i + '.mp4', title: 'Episode ' + (i + 1), duration: 124,
      }))
      const failures = []
      for (const layout of ['side', 'bottom']) {
        await render('playlist', 288, { items, layout, formatCount: n => n + ' Videoaufzeichnungen' })
        const panel = bounds('.palm-ui-video-playlist__panel')
        if (!lines('.palm-ui-video-playlist__count').every(rect => inside(panel, rect))) failures.push(layout + ' count')
        for (const index of [2, 3]) {
          const name = 'li:nth-child(' + index + ') .palm-ui-video-playlist__name'
          if (!lines(name).every(rect => inside(bounds(name), rect))) failures.push(layout + ' title ' + index)
        }
      }
      return failures
    }, dir)
    expect(result).toEqual([])
  })

  test('duration never obscures play in narrow covers ' + dir, async ({ page }) => {
    const result = await page.evaluate(async dir => {
      document.documentElement.dir = dir
      const failures = []
      for (const name of ['playlist', 'embed']) {
        for (const ratio of ['16:9', '4:3']) {
          for (const width of [180, 288]) {
            for (const duration of [124, 43204]) {
              const item = { id: 'a', title: 'Episode 1', src: '/local.mp4', duration }
              await render(name, width, name === 'playlist' ? { items: [item], ratio } : { ...item, ratio })
              const badge = bounds('.palm-ui-video-embed__duration')
              const glyph = bounds('.palm-ui-video-embed__play-face svg')
              const frame = bounds('.palm-ui-video-embed__frame')
              if (!inside(frame, badge) || !inside(frame, glyph) || overlap(badge, glyph)) failures.push([name, ratio, width, duration])
            }
          }
        }
      }
      return failures
    }, dir)
    expect(result).toEqual([])
  })

  for (const variant of ['feature', 'poster', 'overlay']) {
    test(variant + ' action stays legible at enlarged text size ' + dir, async ({ page }) => {
      const result = await page.evaluate(async ({ variant, dir }) => {
        document.documentElement.dir = dir
        const failures = []
        const prefix = '.palm-ui-video-card'
        for (const layout of ['horizontal', 'vertical']) {
          for (const width of [180, 288]) {
            for (const watch of ['Video jetzt ansehen', 'Watch']) {
              await render('card', width, { variant, layout, labels: { watch }, title: 'Episode', src: '/local.mp4', duration: 43204 })
              const label = variant === 'feature' ? prefix + '__watch .palm-ui-button__content' : prefix + '__poster-watch'
              const box = bounds(variant === 'feature' ? prefix + '__watch' : prefix + '__thumbnail')
              const badge = variant === 'poster' && bounds(prefix + '__duration')
              if (document.documentElement.scrollWidth > 320 || !inside(bounds(prefix), box)
                || (badge && !inside(box, badge)) || lines(label).some(line => !inside(box, line) || (badge && overlap(badge, line)))) {
                failures.push([layout, width, watch])
              }
            }
          }
        }
        return failures
      }, { variant, dir })
      expect(result).toEqual([])
    })
  }
}
