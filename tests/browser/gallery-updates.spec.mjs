import { test, expect } from './coverage-fixture.mjs'

for (const input of ['pointer', 'Enter', 'Space']) {
  test('canceling reveal with ' + input + ' preserves pin and callbacks', async ({ page }) => {
    await page.goto('/tests/browser/images.html')
    const button = page.getByRole('button', { name: 'Color Image' })
    const activate = () => input === 'pointer' ? button.click() : button.press(input)
    for (const pinned of [false, true]) {
      await button.evaluate(el => el.parentElement.addEventListener('click', event => {
        event.preventDefault()
        window.canceled = event.isTrusted && event.defaultPrevented
      }, { capture: true, once: true }))
      await activate()
      expect(await page.evaluate(() => [window.canceled, api.reveal.getSnapshot().pinned, api.events]))
        .toEqual([true, pinned, pinned ? [true] : []])
      await expect(button).toHaveAttribute('aria-pressed', String(pinned))
      await activate()
      await expect(button).toHaveAttribute('aria-pressed', String(!pinned))
      expect(await page.evaluate(() => api.events)).toEqual(pinned ? [true, false] : [true])
    }
  })
}

async function setup(page, mode) {
  await page.goto('/')
  await page.evaluate(mode => {
    const outer = document.body.appendChild(document.createElement('section'))
    const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
    const own = tree.appendChild(document.createElement('span'))
    own.id = 'palm-ui-gallery-description-1'
    own.textContent = 'Unrelated description'
    const host = tree.appendChild(document.createElement('div'))
    const items = ['Alpha', 'Beta', 'Gamma'].map((title, i) => ({
      title, id: 'abc'[i], description: title + ' details',
    }))
    const events = []
    const gallery = window.media.mountExpandingGallery(host, {
      items, animate: false, modelValue: 'a', onChange: id => events.push(id),
    })
    window.panels = { host, items, events, gallery, own, tree: host.getRootNode() }
  }, mode)
}

for (const mode of ['document', 'open', 'closed']) {
  test('gallery owns the accessible description in ' + mode, async ({ page, browserName }) => {
    await setup(page, mode)
    const session = browserName === 'chromium' ? await page.context().newCDPSession(page) : null
    for (const expected of ['Alpha details', 'Updated details']) {
      const result = await page.evaluate(description => {
        const { own, tree, items, gallery, host } = window.panels
        gallery.update({ items: [{ ...items[0], description }, ...items.slice(1)] })
        const id = host.querySelector('button').getAttribute('aria-describedby')
        const target = tree.getElementById(id)
        return [tree.querySelectorAll('#' + own.id).length, own.textContent, host.contains(target), target?.textContent]
      }, expected)
      expect(result).toEqual([1, 'Unrelated description', true, expected])
      if (session) {
        const { nodes } = await session.send('Accessibility.getFullAXTree')
        const button = nodes.find(n => n.role?.value === 'button' && n.name?.value === 'Alpha')
        expect(button?.description?.value).toBe(expected)
      }
    }
    await session?.detach()
  })

  test('moving the focused panel in ' + mode + ' does not repeat a rejected proposal', async ({ page }) => {
    await setup(page, mode)
    const result = await page.evaluate(() => {
      const { gallery, tree, items, events, host } = window.panels
      const beta = host.querySelectorAll('button')[1]
      beta.focus()
      const initial = events.slice()
      gallery.update({ items: [items[1], items[0], items[2]] })
      const moved = {
        same: beta === host.querySelector('button') && tree.activeElement === beta,
        selected: gallery.getSnapshot().expanded, events: events.slice(), pressed: beta.getAttribute('aria-pressed'),
      }
      beta.blur()
      beta.focus()
      return { initial, moved, afterRefocus: events }
    })
    expect(result).toEqual({
      initial: ['b'], moved: { same: true, selected: 'a', events: ['b'], pressed: 'false' }, afterRefocus: ['b', 'b'],
    })
  })
}

for (const dir of ['ltr', 'rtl']) {
  for (const [width, orientation] of [[640, 'horizontal'], [288, 'horizontal'], [640, 'vertical']]) {
    test('gallery follows physical direction at ' + [width, orientation, dir].join(' '), async ({ page }) => {
      await page.goto('/tests/browser/images.html')
      await page.evaluate(({ width, dir, orientation }) => {
        document.querySelector('#host').style.width = width + 'px'
        document.documentElement.dir = dir
        api.gallery.update({ orientation })
      }, { width, dir, orientation })
      const buttons = page.locator('.palm-ui-expanding-gallery__panel')
      const row = width === 640 && orientation === 'horizontal'
      const keys = row ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']
      const order = await buttons.evaluateAll((els, row) => els.map(el => {
        const rect = el.getBoundingClientRect()
        return row ? rect.x : rect.y
      }), row)
      expect(new Set(order).size).toBe(3)
      const physical = [0, 1, 2].sort((a, b) => order[a] - order[b])
      for (const accept of [false, true]) {
        for (const [key, index] of [[keys[0], physical[0]], [keys[1], physical[2]], ['Home', 0], ['End', 2]]) {
          await page.evaluate(accept => {
            api.gallery.update({ modelValue: 'b', controlled: !accept })
            api.events.length = 0
          }, accept)
          await buttons.nth(1).focus()
          await page.keyboard.press(key)
          expect(await buttons.nth(index).evaluate(el => el === document.activeElement), key).toBe(true)
          await expect(buttons.nth(accept ? index : 1)).toHaveAttribute('aria-pressed', 'true')
          expect(await page.evaluate(() => api.events)).toEqual(['abc'[index]])
        }
      }
    })
  }
}
