import { test, expect } from '../tests/browser/coverage-fixture.mjs'

const rows = '.palm-ui-video-playlist__row'
const selected = rows + '[aria-current="true"]'

test.beforeEach(async ({ page }) => {
  await page.route('**/*.mp4*', route => route.fulfill({ status:404, body:'' }))
  await page.route('https://i.ytimg.com/**', route => route.fulfill({ status:404, body:'' }))
  await page.route('**/missing.jpg', route => route.fulfill({ status:404, body:'' }))
  await page.goto('/')
  await page.waitForFunction(() => Boolean(window.media))
})

test('native playlist switches player, keeps keyed rows and emits user changes only', async ({page}) => {
  await page.evaluate(() => {
    window.events = []
    window.items = [{id:'a',title:'Alpha',src:'/a.mp4',duration:'PT1M2S'},{id:'b',title:'Beta',src:'/b.mp4'},{id:'c',title:'Gamma',src:'/c.mp4'}]
    window.opts = {items,title:'My playlist',defaultValue:'b',onChange:id=>events.push(id)}
    window.playlist = media.mountVideoPlaylist(host,opts)
  })
  await expect(page.getByRole('region',{name:'My playlist'})).toBeVisible()
  await expect(page.locator(selected)).toHaveText('Beta')
  await expect(page.locator('.palm-ui-video-playlist__count')).toHaveText('3 videos')
  await expect(page.getByRole('button',{name:'Play video: Beta'})).toBeVisible()
  await expect(page.locator('video')).toHaveCount(0)
  await page.getByRole('button',{name:'Play video: Beta'}).click()
  await expect(page.locator('video')).toHaveAttribute('src','/b.mp4')
  await page.evaluate(()=>{window.retiredPlayer=document.querySelector('video');window.initialRows=[...document.querySelectorAll('.palm-ui-video-playlist__row')]})
  const alpha = page.locator(rows).filter({hasText:'Alpha'})
  await alpha.focus()
  await alpha.press('Enter')
  await expect(page.locator('video')).toHaveCount(0)
  await expect(page.getByRole('button',{name:'Play video: Alpha'})).toBeVisible()
  await expect(alpha).toBeFocused()
  await expect(alpha).toHaveAttribute('aria-current','true')
  expect(await page.evaluate(()=>({selected:playlist.selectedId,released:!retiredPlayer.isConnected&&!retiredPlayer.hasAttribute('src'),events}))).toEqual({selected:'a',released:true,events:['a']})
  await expect(alpha.locator('.palm-ui-video-playlist__duration')).toHaveText('1:02')
  await page.evaluate(() => {
    window.original = document.querySelector('.palm-ui-video-playlist__row[aria-current]')
    playlist.update({...opts,items:[items[2],items[1],items[0]],layout:'bottom',title:'Updated'})
  })
  await expect(page.getByRole('region',{name:'Updated'})).toBeVisible()
  await expect(alpha).toBeFocused()
  expect(await page.evaluate(() => original === document.querySelector('.palm-ui-video-playlist__row[aria-current]'))).toBe(true)
  expect(await page.locator(rows).evaluateAll(nodes=>nodes.map((node,i)=>node===window.initialRows[2-i]))).toEqual([true,true,true])
  expect(await page.evaluate(() => events)).toEqual(['a'])
  await alpha.press('Enter')
  expect(await page.evaluate(() => events)).toEqual(['a'])
  await page.evaluate(() => {playlist.destroy();playlist.destroy();for(const node of initialRows)node.click()})
  await expect(page.locator('.palm-ui-video-playlist')).toHaveCount(0)
  expect(await page.evaluate(()=>events)).toEqual(['a'])
  await expect(page.locator('#unrelated')).toHaveText('Caller content')
})

test('controlled selection proposes; authoritative changes and empty fallback are silent', async ({page}) => {
  await page.evaluate(() => {
    window.events=[]
    window.items=[{id:'a',title:'Alpha',src:'/a.mp4'},{id:'b',title:'Beta',src:'/b.mp4'}]
    window.opts={items,modelValue:'a',onChange:id=>events.push(id),formatCount:n=>'Count: '+n}
    window.playlist=media.mountVideoPlaylist(host,opts)
  })
  await page.locator(rows).filter({hasText:'Beta'}).click()
  await expect(page.locator(selected)).toHaveText('Alpha')
  expect(await page.evaluate(()=>events)).toEqual(['b'])
  await page.evaluate(()=>playlist.update({...opts,modelValue:'b'}))
  await expect(page.locator(selected)).toHaveText('Beta')
  await page.getByRole('button',{name:'Play video: Beta'}).click()
  await expect(page.locator('video')).toHaveCount(1)
  await page.evaluate(()=>{window.original=document.querySelector('video');playlist.update({...opts,modelValue:'b',ratio:'4:3',items:[items[0],{...items[1],title:'Beta updated'}]})})
  await expect(page.locator('video')).toHaveAttribute('aria-label','Beta updated')
  expect(await page.evaluate(()=>original===document.querySelector('video'))).toBe(true)
  await page.evaluate(()=>playlist.update({...opts,modelValue:'missing'}))
  await expect(page.locator(selected)).toHaveText('Alpha')
  await expect(page.locator('video')).toHaveCount(0)
  await page.evaluate(()=>playlist.update({...opts,items:[],labels:{empty:'Nothing here'}}))
  await expect(page.locator('.palm-ui-video-playlist__empty')).toHaveText('Nothing here')
  await expect(page.locator('figure')).toHaveCount(0)
  await expect(page.locator('.palm-ui-video-playlist__count')).toHaveText('Count: 0')
  expect(await page.evaluate(()=>({events,selection:playlist.selectedId}))).toEqual({events:['b'],selection:undefined})
})

test('thumbnail failures share fallback, stale errors cannot replace a new image', async ({page}) => {
  const valid='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2216%22 height=%229%22%3E%3Crect width=%2216%22 height=%229%22 fill=%22blue%22/%3E%3C/svg%3E'
  await page.evaluate(() => {
    window.items=[{id:'a',title:'Alpha',src:'/a.mp4',thumbnail:'/missing.jpg'},{id:'b',title:'Beta',src:'/b.mp4',poster:'/missing.jpg'}]
    window.playlist=media.mountVideoPlaylist(host,{items})
    window.stale=Array.from(document.querySelectorAll('.palm-ui-video-playlist__thumbnail img'))[0]
  })
  await expect(page.locator('.palm-ui-video-playlist__thumbnail svg')).toHaveCount(2)
  await page.evaluate(url => {
    playlist.update({items:[{...items[0],thumbnail:url},items[1]]})
    stale.dispatchEvent(new Event('error'))
  },valid)
  await expect(page.locator('.palm-ui-video-playlist__thumbnail img')).toHaveCount(1)
  await expect(page.locator('.palm-ui-video-playlist__thumbnail svg')).toHaveCount(1)
  await expect.poll(()=>page.locator('.palm-ui-video-playlist__thumbnail img').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true)
})

test('duplicate IDs reject atomically; removing focused row restores focus; labels are unique', async ({page}) => {
  const result=await page.evaluate(()=>{
    window.items=[{id:'a',title:'Alpha',src:'/a.mp4'},{id:'b',title:'Beta',src:'/b.mp4'}]
    window.playlist=media.mountVideoPlaylist(host,{items,defaultValue:'b'})
    const root=playlist.element,markup=root.outerHTML,nodes=[...root.querySelectorAll('.palm-ui-video-playlist__row')]
    let mountRejected=false,updateRejected=false
    try {media.mountVideoPlaylist(host,{items:[items[0],items[0]]})}catch(e){mountRejected=e instanceof TypeError}
    try {playlist.update({items:[items[1],items[1]],title:'Rejected'})}catch(e){updateRejected=e instanceof TypeError}
    const current=[...root.querySelectorAll('.palm-ui-video-playlist__row')]
    return {mountRejected,updateRejected,selection:playlist.selectedId,roots:host.querySelectorAll('.palm-ui-video-playlist').length,
     sameMarkup:root.outerHTML===markup,retained:current.length===nodes.length&&current.every((node,i)=>node===nodes[i])}
  })
  expect(result).toEqual({mountRejected:true,updateRejected:true,selection:'b',roots:1,sameMarkup:true,retained:true})
  await page.locator(rows).filter({hasText:'Beta'}).focus()
  await page.evaluate(()=>playlist.update({items:[items[0]]}))
  await expect(page.locator(selected)).toBeFocused()
  await page.evaluate(()=>playlist.update({items:[]}))
  await expect(page.locator('.palm-ui-video-playlist__title')).toBeFocused()
  await page.evaluate(()=>{window.second=media.mountVideoPlaylist(host,{items,title:'Other'})})
  const ids=await page.locator('.palm-ui-video-playlist__panel').evaluateAll(elements=>elements.map(el=>{
   const id=el.getAttribute('aria-labelledby'),label=id&&document.getElementById(id);
   return {id,valid:!!label&&el.contains(label),label:label?.textContent};
  }))
  expect(ids).toHaveLength(2)
  expect(new Set(ids.map(item=>item.id)).size).toBe(2)
  expect(ids.every(item=>item.valid)).toBe(true)
  expect(ids[1].label).toBe('Other')
})

test('selected item scrolls into view in both layouts without page scroll', async ({page}) => {
  await page.setViewportSize({width:900,height:750})
  await page.evaluate(()=>{
    host.style.width='360px'
    const spacer=document.createElement('div')
    spacer.style.height='1200px'
    document.body.prepend(spacer)
    window.items=Array.from({length:20},(_,i)=>({id:String(i),title:'Video '+i,src:'/video.mp4'}))
    window.playlist=media.mountVideoPlaylist(host,{items,modelValue:'19',layout:'bottom'})
    window.scrollTo(0,0)
  })
  const geometry=()=>page.evaluate(()=>{
    const list=document.querySelector('.palm-ui-video-playlist__list')
    const row=list.querySelector('[aria-current]')
    const a=list.getBoundingClientRect(),b=row.getBoundingClientRect()
    return {visibleX:b.left>=a.left-1&&b.right<=a.right+1,visibleY:b.top>=a.top-1&&b.bottom<=a.bottom+1,left:list.scrollLeft,top:list.scrollTop,pageY:window.scrollY}
  })
  await expect.poll(async()=>{const r=await geometry();return r.visibleX&&r.left>0&&r.pageY===0}).toBe(true)
  await page.evaluate(()=>playlist.update({items,modelValue:'19',layout:'side'}))
  await expect.poll(async()=>{const r=await geometry();return r.visibleY&&r.top>0&&r.pageY===0}).toBe(true)
})
