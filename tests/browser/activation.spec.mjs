import { test, expect } from './coverage-fixture.mjs'

async function mount(page, name, options) {
  const requests = []
  await page.route(/^https:\/\//, route => {
    if (route.request().resourceType() !== 'document') return route.abort()
    requests.push(route.request().url())
    return route.fulfill({ contentType: 'text/html', body: '<p>Local frame</p>' })
  })
  await page.goto('/')
  await page.evaluate(([name, options]) => {
    const events = []
    const bindings = { embed: media.mountVideoEmbed, playlist: media.mountVideoPlaylist, card: media.mountVideoCard }
    const binding = bindings[name](host, {
      ...options,
      onChange: id => events.push(['selection', id]),
      onRequestPlay: event => { events.push(['request', event.provider]) },
      onActiveChange: value => events.push(['active', value]),
      onPlay: event => events.push(['play', event.provider]),
    })
    window.api = { events, binding, destroy: () => binding.destroy() }
  }, [name, options])
  return requests
}

async function cancelOnce(button, input) {
  const activate = () => input === 'pointer' ? button.click() : button.press(input)
  await button.evaluate(el => {
    window.action = el
    el.parentElement.addEventListener('click', event => {
      event.preventDefault()
      window.canceled = event.isTrusted && event.defaultPrevented
    }, { capture: true, once: true })
  })
  await activate()
  expect(await button.page().evaluate(() => [window.canceled, action.isConnected, api.events]))
    .toEqual([true, true, []])
  return activate
}

const cover = 'button.palm-ui-video-embed__play'
const vimeo = 'https://vimeo.com/123456789'

for (const input of ['pointer', 'Enter']) {
  test('playlist respects a canceled ' + input + ' on another row', async ({ page }) => {
    const items = [{ id: 'a', title: 'Alpha', src: '/a.mp4' }, { id: 'b', title: 'Beta', src: '/b.mp4' }]
    await mount(page, 'playlist', { items })
    const current = page.locator('[aria-current=true]')
    await page.locator(cover).evaluate(el => { window.originalCover = el })
    const activate = await cancelOnce(page.getByRole('button', { name: 'Beta' }), input)
    await expect(current).toHaveText('Alpha')
    await expect(page.locator(cover)).toHaveAccessibleName('Play video: Alpha')
    expect(await page.locator(cover).evaluate(el => el === originalCover)).toBe(true)
    expect(await page.evaluate(() => api.binding.selectedId)).toBe('a')
    await activate()
    await expect(current).toHaveText('Beta')
    await expect(page.locator(cover)).toHaveAccessibleName('Play video: Beta')
    expect(await page.evaluate(() => api.events)).toEqual([['selection', 'b']])
  })

  for (const [provider, src] of [['vimeo', vimeo], ['youtube', 'https://youtu.be/jNQXAC9IVRw']]) {
    test(provider + ' cover respects a canceled ' + input, async ({ page }) => {
      const requests = await mount(page, 'embed', { src, title: 'Alpha', active: false })
      const activate = await cancelOnce(page.locator(cover), input)
      await expect(page.locator(cover)).toBeEnabled()
      expect(await page.evaluate(() => api.binding.active)).toBe(false)
      await expect(page.locator('iframe')).toHaveCount(0)
      expect(requests).toEqual([])
      await activate()
      await expect.poll(() => requests.length).toBe(1)
      expect(await page.evaluate(() => api.binding.active)).toBe(true)
      expect(await page.evaluate(() => api.events)).toEqual([['request', provider], ['active', true], ['play', provider]])
      await page.evaluate(() => api.destroy())
      await expect(page.locator('iframe')).toHaveCount(0)
    })
  }

  for (const [variant, playback] of [['poster', 'inline'], ['poster', 'dialog'], ['publication', 'dialog']]) {
    test([variant, playback, 'respects a canceled', input].join(' '), async ({ page }) => {
      const requests = await mount(page, 'card', { src: vimeo, title: 'Alpha', variant, playback })
      const button = page.locator(variant === 'poster' ? 'button.palm-ui-video-card__trigger' : cover)
      const activate = await cancelOnce(button, input)
      await expect(button).toBeEnabled()
      await expect(page.locator('dialog[open], iframe')).toHaveCount(0)
      expect(requests).toEqual([])
      expect(await page.evaluate(() => api.binding.playing)).toBe(false)
      await activate()
      await expect(page.locator('iframe')).toHaveCount(1)
      await expect.poll(() => requests.length).toBe(1)
      if (playback === 'dialog') await expect(page.locator('dialog[open] iframe')).toBeVisible()
      else await expect(page.locator('dialog[open]')).toHaveCount(0)
      await page.evaluate(() => { api.destroy(); api.destroy() })
      await expect(page.locator('dialog, iframe')).toHaveCount(0)
    })
  }
}
