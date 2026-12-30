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

test('enhanced playback loads lazily and falls back when a file fails', async ({page}) => {
  await page.evaluate(() => {
    window.embed = media.mountVideoEmbed(host,{src:'/preview.mp4',title:'Enhanced file',mode:'enhanced'})
  })
  const file = page.waitForRequest(request => request.url().endsWith('/preview.mp4'))
  await expect(page.locator('video-player,video')).toHaveCount(0)
  expect(await page.evaluate(() => Boolean(customElements.get('video-player')))).toBe(false)
  await page.getByRole('button',{name:'Play video: Enhanced file'}).press('Enter')
  await file
  await expect(page.locator('.palm-ui-video-embed__player > video[controls]')).toBeFocused({timeout:15000})
  await expect(page.locator('video-player')).toHaveCount(0)
  await page.evaluate(() => embed.destroy())
  await expect(page.locator('video')).toHaveCount(0)
  await expect(page.locator('#unrelated')).toBeVisible()
})

test('local enhanced controls render with external requests blocked', async ({page}) => {
  const external = [], errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route(/^https:\/\//, route => {
    external.push(route.request().url())
    return route.abort()
  })
  const clip = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 160
    canvas.height = 90
    const context = canvas.getContext('2d')
    const stream = canvas.captureStream(20)
    const recorder = new MediaRecorder(stream)
    const chunks = []
    recorder.ondataavailable = event => chunks.push(event.data)
    const recorded = new Promise(resolve => { recorder.onstop = resolve })
    recorder.start()
    const frames = setInterval(() => {
      context.fillStyle = context.fillStyle === '#808080' ? '#404040' : '#808080'
      context.fillRect(0, 0, canvas.width, canvas.height)
    }, 50)
    await new Promise(resolve => setTimeout(resolve, 800))
    clearInterval(frames)
    recorder.stop()
    await recorded
    stream.getTracks().forEach(track => track.stop())
    return URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }))
  })
  await page.evaluate(url => {
    window.embed = media.mountVideoEmbed(host,{src:url,title:'Enhanced file',provider:'file',mode:'enhanced'})
  }, clip)
  await expect(page.locator('video-player')).toHaveCount(0)
  await page.getByRole('button',{name:'Play video: Enhanced file'}).click()
  await expect(page.locator('video-player video')).toHaveAttribute('aria-label','Enhanced file',{timeout:15000})
  const video = page.locator('video-player video')
  await expect.poll(() => video.evaluate(element => element.currentTime), {timeout: 10000}).toBeGreaterThan(0)
  const icon = page.locator('video-neutral-skin media-play-button svg:visible').first()
  await expect.poll(() => icon.evaluate(el => el.getBBox().width)).toBeGreaterThan(0)
  expect(external).toEqual([])
  expect(errors).toEqual([])
  await page.evaluate(url => { embed.destroy(); URL.revokeObjectURL(url) }, clip)
  await expect(page.locator('video-player')).toHaveCount(0)
  await expect(page.locator('#unrelated')).toBeVisible()
})

for (const fixture of [
  { src:'https://youtu.be/jNQXAC9IVRw', origin:'https://www.youtube-nocookie.com', path:'/embed/jNQXAC9IVRw' },
  { src:'https://vimeo.com/123456789/a1b2c3', origin:'https://player.vimeo.com', path:'/video/123456789', hash:'a1b2c3' },
]) {
  test('enhanced player preserves the provider URL and removes its frame for ' + fixture.origin, async ({page}) => {
    const external = []
    await page.route(/^https:\/\//, route => {
      const url = new URL(route.request().url())
      external.push(url)
      if (url.pathname === '/iframe_api') {
        // Keep the provider at handshaking so the test observes the owned iframe.
        return route.fulfill({ contentType:'application/javascript', body:'window.YT = { ready: fn => fn(), Player: class { addEventListener() {} destroy() {} } }' })
      }
      return route.fulfill({ contentType:'text/html', body:'' })
    })
    await page.evaluate(({src}) => {
      window.embed = media.mountVideoEmbed(host,{src,title:'Provider clip',poster:'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E',mode:'enhanced'})
    }, fixture)
    const trigger = page.getByRole('button',{name:'Play video: Provider clip'})
    await expect(trigger).toBeVisible()
    expect(external).toEqual([])
    await trigger.press('Enter')
    const player = page.locator('video-player')
    await expect.poll(() => player.locator('iframe').evaluateAll(frames => frames.map(frame => {
      if (!frame.getAttribute('src')) return null
      const address = new URL(frame.src)
      return { title:frame.title, referrer:frame.referrerPolicy, origin:address.origin, path:address.pathname, hash:address.searchParams.get('h') }
    })),{timeout:15000}).toEqual([{
      title:'Provider clip', referrer:'strict-origin-when-cross-origin', origin:fixture.origin, path:fixture.path, hash:fixture.hash??null,
    }])
    await page.evaluate(() => embed.destroy())
    await expect(player).toHaveCount(0)
    await expect(page.locator('iframe')).toHaveCount(0)
    await expect(page.locator('#unrelated')).toBeVisible()
  })
}
