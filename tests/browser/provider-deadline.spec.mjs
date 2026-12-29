import { test, expect } from './coverage-fixture.mjs'

const providers = [
  ['youtube', 'https://youtu.be/jNQXAC9IVRw', 'https://www.youtube.com/iframe_api', 'YT'],
  ['vimeo', 'https://vimeo.com/123456789', 'https://player.vimeo.com/api/player.js', 'Vimeo'],
]

for (const [provider, src, sdk, namespace] of providers) {
  for (const scenario of ['SDK timeout', 'last poll ready', 'player timeout']) {
    test(provider + ' loads an inert script: ' + scenario, async ({ page }) => {
      const deadline = scenario === 'player timeout' ? 900 : 5000
      let requests = 0
      await page.route(/^https:\/\//, route => {
        if (route.request().url() !== sdk) return route.fulfill({ contentType: 'text/html', body: '<p>Local</p>' })
        requests++
        return route.fulfill({ contentType: 'application/javascript', body: 'window.loaded++' })
      })
      await page.goto('/')
      await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
      await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
      await page.evaluate(({ provider, src, sdk, deadline }) => {
        window.loaded = 0
        let instances = 0
        class Plyr {
          constructor() { instances++ }
          once(name, callback) { if (name === 'playing') callback() }
          destroy() {}
        }
        window.mount = () => {
          const binding = media.mountVideoPlayer(host, {
            title: provider, mode: 'plyr', source: { provider, src },
            startupTimeoutMs: deadline === 900 ? 900 : 9000,
            loadPlyr: async () => ({ Plyr, loadProviderSdk }),
          })
          let result = 'pending'
          binding.ready.then(value => { result = value })
          return {
            read: () => [result, binding.element.inert, binding.element.querySelectorAll('iframe').length,
              Array.from(document.scripts).filter(script => script.src === sdk).length, instances],
            destroy: binding.destroy,
          }
        }
        window.first = mount()
      }, { provider, src, sdk, deadline })
      const expose = () => page.evaluate(namespace => { window[namespace] = { Player: class {} } }, namespace)
      await expect.poll(() => page.evaluate(() => window.loaded)).toBe(1)
      await page.clock.runFor(deadline - 1)
      expect(await page.evaluate(() => first.read())).toEqual(['pending', true, 0, 1, 0])
      if (scenario === 'last poll ready') await expose()
      await page.clock.runFor(1)
      if (scenario === 'last poll ready') {
        expect(await page.evaluate(() => first.read())).toEqual(['plyr', false, 0, 1, 1])
        expect(requests).toBe(1)
      } else {
        expect(await page.evaluate(() => first.read())).toEqual(['native', false, 1, 0, 0])
        await page.evaluate(() => { window.retry = mount() })
        await expect.poll(() => page.evaluate(() => window.loaded)).toBe(2)
        await expose()
        await page.clock.runFor(50)
        expect(await page.evaluate(() => retry.read())).toEqual(['plyr', false, 0, 1, 1])
        expect(await page.evaluate(() => first.read())).toEqual(['native', false, 1, 1, 1])
        expect(requests).toBe(2)
      }
      await page.evaluate(() => { first.destroy(); window.retry?.destroy() })
      await expect(page.locator('.palm-ui-video-embed__player')).toHaveCount(0)
    })
  }
}
