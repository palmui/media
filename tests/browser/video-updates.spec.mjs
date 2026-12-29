import { test, expect } from './coverage-fixture.mjs'

async function setup(page, mode) {
  await page.route('**/*.mp4', route => route.fulfill({ status: 204 }))
  await page.goto('/')
  await page.evaluate(mode => {
    window.tree = mode === 'document' ? document : host.appendChild(document.createElement('div')).attachShadow({ mode })
    window.slotHost = document.createElement('div')
    if (tree === document) host.append(slotHost)
    else tree.append(slotHost)
  }, mode)
}

for (const mode of ['document', 'open', 'closed']) {
  for (const nested of [true, false]) {
    test('embed source change in ' + mode + (nested ? ' honors a newer focus update' : ' accepts sequential updates'), async ({ page }) => {
      await setup(page, mode)
      const result = await page.evaluate(nested => {
        const events = []
        const options = (title, active) => ({
          title, src: '/' + title + '.mp4', showTitle: true, active,
          onActiveChange: value => events.push(value), onPlay: () => events.push('play'),
        })
        const binding = media.mountVideoEmbed(slotHost, options('A', true))
        const original = slotHost.querySelector('video')
        original.focus()
        const initialFocus = tree.activeElement === original
        function read() {
          const cover = slotHost.querySelector('button:not([inert])')
          return [binding.active, slotHost.querySelector('figcaption').textContent,
            slotHost.querySelector('video')?.getAttribute('src') ?? null, !!cover && cover === tree.activeElement]
        }
        let inner
        if (nested) slotHost.addEventListener('focusin', () => {
          binding.update(options('C', false))
          inner = read()
        }, { once: true })
        binding.update(options('B', true))
        if (!nested) {
          inner = read()
          binding.update(options('C', false))
        }
        const final = read()
        binding.destroy()
        binding.destroy()
        return { initialFocus, inner, final, events, removed: !original.isConnected && !slotHost.childElementCount }
      }, nested)
      const inactive = [false, 'C', null, true]
      expect(result).toEqual({ initialFocus: true, inner: nested ? inactive : [true, 'B', '/B.mp4', false],
        final: inactive, events: [], removed: true })
    })
  }

  for (const action of ['click', 'update']) {
    for (const next of ['destroy', 'replace', 'accept']) {
      test(['playlist formatCount', action, next, mode].join(' '), async ({ page }) => {
        await setup(page, mode)
        const location = await page.evaluate(([action, next]) => {
          const events = []
          const items = ['Alpha', 'Beta', 'Gamma', 'Delta'].map(title => ({
            title, id: title[0].toLowerCase(), src: '/' + title + '.mp4',
          }))
          let armed = false
          const initial = {
            items: items.slice(0, 2), title: 'Initial', onChange: id => events.push(id),
            formatCount(count) {
              if (armed) {
                armed = false
                if (next === 'destroy') binding.destroy()
                if (next === 'replace') binding.update({
                  items: items.slice(2), title: 'New', modelValue: 'g', formatCount: () => 'New count',
                })
                window.innerState = read()
                window.innerNodes = [...root.querySelectorAll('button')]
              }
              return count + ' items'
            },
          }
          const binding = media.mountVideoPlaylist(slotHost, initial)
          const root = binding.element
          const rows = () => [...root.querySelectorAll('.palm-ui-video-playlist__row')]
          const read = () => ({
            connected: root.isConnected, id: binding.selectedId,
            title: root.querySelector('h2').textContent, count: root.querySelector('header p').textContent,
            titles: rows().map(button => button.textContent),
            selected: rows().filter(button => button.hasAttribute('aria-current')).map(button => button.textContent),
            covers: [...root.querySelectorAll('.palm-ui-video-embed__play')].map(button => button.ariaLabel),
            focus: rows().indexOf(tree.activeElement),
          })
          const beta = rows()[1]
          beta.focus()
          const { x, y, width, height } = beta.getBoundingClientRect()
          armed = true
          window.finish = () => {
            if (action === 'update') binding.update({ ...initial, items: [items[1]] })
            const current = [...root.querySelectorAll('button')]
            const stable = current.length === innerNodes.length && current.every((node, i) => node === innerNodes[i])
            const final = read()
            binding.destroy()
            return { innerState, final, events, stable }
          }
          return [x + width / 2, y + height / 2]
        }, [action, next])
        if (action === 'click') await page.mouse.click(...location)
        const { innerState, final, events, stable } = await page.evaluate(() => finish())
        if (next !== 'accept') {
          expect(final).toEqual(innerState)
          expect(stable).toBe(true)
        }
        if (next === 'destroy') {
          expect(final).toMatchObject({ connected: false, id: 'a', covers: [], titles: ['Alpha', 'Beta'], selected: ['Alpha'] })
        } else if (next === 'replace') {
          expect(final).toEqual({ connected: true, id: 'g', title: 'New', count: 'New count', titles: ['Gamma', 'Delta'],
            selected: ['Gamma'], covers: ['Play video: Gamma'], focus: 0 })
        } else {
          const click = action === 'click'
          expect(final).toEqual({ connected: true, id: 'b', title: 'Initial', count: click ? '2 items' : '1 items',
            titles: click ? ['Alpha', 'Beta'] : ['Beta'], selected: ['Beta'], covers: ['Play video: Beta'], focus: click ? 1 : 0 })
        }
        expect(events).toEqual(next === 'accept' && action === 'click' ? ['b'] : [])
      })
    }
  }
}

for (const phase of ['before', 'during', 'after']) {
  test('latest ratio wins ' + phase + ' Plyr construction', async ({ page }) => {
    await setup(page, 'document')
    const result = await page.evaluate(async phase => {
      let instance
      let destroyed = 0
      class Plyr {
        constructor(target, config) {
          instance = this
          this.ratio = config.ratio
          if (phase === 'during') binding.setRatio('4:3')
        }
        once(name, callback) { if (name === 'playing') callback() }
        destroy() { destroyed++ }
      }
      const binding = media.mountVideoPlayer(slotHost, {
        source: { provider: 'file', src: '/test.mp4' }, title: 'Test', mode: 'plyr', loadPlyr: async () => ({ Plyr }),
      })
      if (phase === 'before') binding.setRatio('4:3')
      const ready = await binding.ready
      if (phase === 'after') binding.setRatio('4:3')
      const ratio = instance.ratio
      binding.destroy()
      binding.destroy()
      return { ready, ratio, destroyed }
    }, phase)
    expect(result).toEqual({ ready: 'plyr', ratio: '4:3', destroyed: 1 })
  })
}

for (const change of ['source to button', 'source to anchor', 'anchor to button']) {
  test('publication focus follows ' + change + ' and leaves outside focus alone', async ({ page }) => {
    await setup(page, 'document')
    await page.evaluate(change => {
      const base = { variant: 'publication', title: 'Example' }
      const anchor = { ...base, href: '/details' }
      const initial = change.startsWith('source') ? { ...base, src: '/test.mp4' } : anchor
      window.card = media.mountVideoCard(slotHost, initial)
      window.replaceCard = () => card.update(change.endsWith('anchor') ? anchor : base)
      window.resetCard = () => card.update(initial)
    }, change)
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => card.element.contains(document.activeElement))).toBe(true)
    await page.evaluate(() => replaceCard())
    const root = page.locator('.palm-ui-video-card')
    expect(await root.evaluate(el => [el.tagName, el === document.activeElement])).toEqual([change.endsWith('anchor') ? 'A' : 'BUTTON', true])
    await page.keyboard.press('Tab')
    await expect(page.locator('#outside')).toBeFocused()
    await page.evaluate(() => { resetCard(); replaceCard() })
    await expect(page.locator('#outside')).toBeFocused()
    await expect(page.locator('iframe, video, dialog')).toHaveCount(0)
  })
}
