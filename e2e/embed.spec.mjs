import { test, expect } from '../tests/browser/coverage-fixture.mjs'

test.beforeEach(async ({ page }) => {
  await page.route('https://www.youtube-nocookie.com/**', route => route.fulfill({ contentType:'text/html', body:'<html>Video</html>' }))
  await page.route('https://i.ytimg.com/**', route => route.fulfill({ status:404, body:'' }))
  await page.route('**/preview.mp4', route => route.fulfill({ status:404, body:'' }))
  await page.goto('/')
  await page.waitForFunction(() => Boolean(window.media))
})

test('poster, keyboard activation, silent updates, cleanup and invalid source', async ({page}) => {
  await page.evaluate(() => {
    window.events = []
    window.options = {src:'https://youtu.be/jNQXAC9IVRw', title:'Example', duration:'PT19S', showTitle:true,
      onPlay: event => events.push(event), onActiveChange: value => events.push(value)}
    window.embed = media.mountVideoEmbed(host, options)
  })
  const trigger = page.getByRole('button',{name:'Play video: Example'})
  await expect(trigger).toBeVisible()
  await expect(page.locator('iframe')).toHaveCount(0)
  await expect(page.locator('.palm-ui-video-embed__duration')).toHaveText('0:19')
  await expect(page.locator('figcaption')).toHaveText('Example')
  await trigger.focus()
  await trigger.press('Enter')
  const iframe = page.locator('iframe')
  await expect(iframe).toHaveAttribute('src','https://www.youtube-nocookie.com/embed/jNQXAC9IVRw?autoplay=1')
  await expect(trigger).toHaveCount(0)
  await expect(iframe).toBeFocused()
  expect(await page.evaluate(() => events)).toEqual([true,{provider:'youtube',src:'https://youtu.be/jNQXAC9IVRw'}])
  await page.evaluate(() => {window.original = document.querySelector('iframe'); embed.update({...options,title:'Updated',ratio:'4:3'})})
  await expect(iframe).toHaveAttribute('title','Updated')
  await expect(page.locator('figure')).toHaveAttribute('data-ratio','4:3')
  expect(await page.evaluate(() => original === document.querySelector('iframe'))).toBe(true)
  await page.evaluate(() => embed.setActive(false))
  await expect(iframe).toHaveCount(0)
  await expect(page.getByRole('button',{name:'Play video: Updated'})).toBeFocused()
  await page.evaluate(() => embed.update({...options,src:'javascript:alert(1)'}))
  await expect(page.getByRole('status')).toHaveText('Video unavailable')
  expect(await page.evaluate(() => events.length)).toBe(2)
  await page.evaluate(() => {embed.destroy();embed.destroy();embed.setActive(true)})
  await expect(page.locator('figure')).toHaveCount(0)
  await expect(page.locator('#unrelated')).toHaveText('Caller content')
})

test('source changes stop playback; explicit active overrides reset', async ({page}) => {
  await page.evaluate(() => {
    window.embed = media.mountVideoEmbed(host,{src:'/preview.mp4',active:true,title:'One'})
  })
  await expect(page.locator('video')).toHaveCount(1)
  await page.evaluate(() => embed.update({src:'/preview.mp4?next=1',title:'Two'}))
  await expect(page.locator('video')).toHaveCount(0)
  await expect(page.getByRole('button',{name:'Play video: Two'})).toBeVisible()
  await page.evaluate(() => embed.update({src:'/preview.mp4?next=2',active:true,title:'Three'}))
  await expect(page.locator('video')).toHaveAttribute('src','/preview.mp4?next=2')
  await expect(page.locator('video')).toHaveAttribute('aria-label','Three')
})

test('Plyr fallback, deadline, and disposal ignore stale asynchronous loads', async ({page}) => {
  const result = await page.evaluate(async () => {
    const src = {provider:'file',src:'/preview.mp4'}
    const a = media.mountVideoPlayer(host,{source:src,title:'A',mode:'plyr',loadPlyr:async () => {throw Error('offline')}})
    const first = await a.ready
    a.destroy()
    let resolveLoad, loads=0, constructed=0
    const waiting = new Promise(resolve => {resolveLoad=resolve})
    const runtime={Plyr:class {constructor(){constructed++} once(){} destroy(){}},loadProviderSdk:async()=>true}
    const turn=()=>new Promise(resolve=>setTimeout(resolve,0))
    const b = media.mountVideoPlayer(host,{source:src,title:'B',mode:'plyr',startupTimeoutMs:30,loadPlyr:()=>{loads++;return waiting}})
    const pending=b.element.inert
    const second = await b.ready
    const native=b.element.querySelector('video')
    const before={inert:b.element.inert,source:native?.getAttribute('src'),label:native?.getAttribute('aria-label')}
    resolveLoad(runtime)
    // Let the obsolete runtime settle while the native fallback remains alive.
    await turn()
    const retained=native===b.element.querySelector('video')&&native.isConnected
    const count = b.element.querySelectorAll('video').length
    b.setTitle('Fallback title')
    const title=native.getAttribute('aria-label')
    b.destroy()
    const released=!native.isConnected&&!native.hasAttribute('src')
    let settle
    const c = media.mountVideoPlayer(host,{source:src,title:'C',mode:'plyr',loadPlyr:()=>{loads++;return new Promise(resolve=>{settle=resolve})}})
    c.destroy()
    const third = await c.ready
    settle(runtime)
    await turn()
    return {first,second,third,pending,before,retained,count,title,released,loads,constructed,children:host.children.length}
  })
  expect(result).toEqual({first:'native',second:'native',third:'disposed',pending:true,before:{inert:false,source:'/preview.mp4',label:'B'},retained:true,count:1,title:'Fallback title',released:true,loads:2,constructed:0,children:1})
})

test('injected Plyr shares player lifecycle, updates and focus', async ({page}) => {
  const result = await page.evaluate(async () => {
    let instance, notifyPlayingHandler
    const initialized = new Promise(resolve => { notifyPlayingHandler = resolve })
    class Player {
      constructor(target, config) { this.target=target;this.config=config;this.handlers={};this.destroyed=0;instance=this }
      once(event, callback) { this.handlers[event]=callback; if(event==='playing') notifyPlayingHandler() }
      destroy() { this.destroyed++ }
    }
    const binding = media.mountVideoPlayer(host,{source:{provider:'file',src:'/preview.mp4'},title:'Before',mode:'plyr',loadPlyr:async()=>({Plyr:Player,loadProviderSdk:async()=>true})})
    binding.setTitle('During')
    binding.setRatio('4:3')
    await initialized
    const inertBefore = binding.element.inert
    instance.handlers.playing()
    const ready = await binding.ready
    binding.setRatio('1:1')
    binding.setTitle('After')
    const label = binding.element.querySelector('video').getAttribute('aria-label')
    binding.destroy();binding.destroy()
    return {inertBefore,ready,label,ratio:instance.ratio,initialRatio:instance.config.ratio,destroyed:instance.destroyed,remaining:host.children.length}
  })
  expect(result).toEqual({inertBefore:true,ready:'plyr',label:'After',ratio:'1:1',initialRatio:'4:3',destroyed:1,remaining:1})
})

test('SDK requests deduplicate; aborting one consumer preserves the other', async ({page}) => {
  let requests=0
  await page.route('https://www.youtube.com/iframe_api', async route => {
    requests++
    await route.fulfill({contentType:'application/javascript',body:'window.YT = {Player: function(){}}'})
  })
  const result = await page.evaluate(async () => {
    const a = new AbortController()
    const first = loadProviderSdk('youtube',document,a.signal)
    const second = loadProviderSdk('youtube',document)
    a.abort()
    return [await first,await second,await loadProviderSdk('youtube',document)]
  })
  expect(result).toEqual([false,true,true])
  expect(requests).toBe(1)
})

test('actual Plyr module loads lazily for native files', async ({page}) => {
  await page.evaluate(() => {
    window.embed = media.mountVideoEmbed(host,{src:'/preview.mp4',title:'Plyr file',mode:'plyr'})
  })
  await expect(page.locator('.plyr')).toHaveCount(0)
  await page.getByRole('button',{name:'Play video: Plyr file'}).click()
  await expect(page.locator('.plyr')).toHaveCount(1,{timeout:10000})
  await page.evaluate(() => embed.destroy())
  await expect(page.locator('.plyr')).toHaveCount(0)
  await expect(page.locator('#unrelated')).toBeVisible()
})

test('a local file gets working Plyr control icons with external requests blocked', async ({page}) => {
  const external = [], errors = [], sprites = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => { if (request.url().endsWith('.svg')) sprites.push(request.url()) })
  await page.route('https://**', route => {
    external.push(route.request().url())
    return route.abort()
  })
  // Keep the file pending while checking the controls, independent of codec support.
  await page.route('**/preview.mp4', () => {})
  await page.evaluate(() => {
    window.embed = media.mountVideoEmbed(host,{src:'/preview.mp4',title:'Plyr file',mode:'plyr'})
  })
  await expect(page.locator('.plyr')).toHaveCount(0)
  expect(sprites).toEqual([])
  await page.getByRole('button',{name:'Play video: Plyr file'}).click()
  await expect(page.locator('.plyr')).toHaveCount(1,{timeout:10000})
  const icon = page.locator('.plyr__controls [data-plyr="play"] svg:visible use').first()
  await expect.poll(() => icon.evaluate(el => el.getBBox().width)).toBeGreaterThan(0)
  expect(external).toEqual([])
  expect(errors).toEqual([])
  await page.evaluate(() => embed.destroy())
  await expect(page.locator('.plyr')).toHaveCount(0)
  await expect(page.locator('#unrelated')).toBeVisible()
})
