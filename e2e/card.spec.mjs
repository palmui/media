import { test, expect } from '../tests/browser/coverage-fixture.mjs'

const cardSelector = '.palm-ui-video-card'
test.beforeEach(async ({ page }) => {
  await page.route('**/*.mp4*', route => route.fulfill({ status:404, body:'' }))
  await page.route('**/missing.jpg', route => route.fulfill({ status:404, body:'' }))
  await page.route('https://i.ytimg.com/**', route => route.fulfill({ status:404, body:'' }))
  await page.goto('/')
  await page.waitForFunction(() => Boolean(window.media))
})

test('all seven variants and aliases retain semantic markup and one playback action', async ({page}) => {
  const variants=['default','feature','filled','overlay','poster','publication','embed','outline','editorial']
  await page.evaluate(variants=>{
    window.cards=variants.map(variant=>media.mountVideoCard(host,{variant,title:variant,description:'Description',src:'/preview.mp4',duration:'PT1M2S',publication:{views:'120 views'}}))
  },variants)
  const cards=page.locator(cardSelector)
  await expect(cards).toHaveCount(9)
  for(let i=0;i<variants.length;i++){
    const card=cards.nth(i), variant=variants[i]
    await expect(card).toHaveAttribute('data-variant',variant==='outline'?'feature':variant==='editorial'?'poster':variant)
    await expect(card.locator('.palm-ui-video-card__title')).toHaveText(variant)
    await expect(card.getByRole('button')).toHaveCount(1)
    await expect(card.locator('video, iframe')).toHaveCount(0)
    expect(await card.evaluate(el=>Array.from(el.querySelectorAll('[aria-describedby]')).every(node=>node.getAttribute('aria-describedby').split(' ').every(id=>Boolean(document.getElementById(id)))))).toBe(true)
  }
  await expect(cards.nth(5).locator('.palm-ui-video-card__stats')).toContainText('120 views')
  await page.evaluate(()=>cards.forEach(card=>card.destroy()))
  await expect(page.locator(cardSelector)).toHaveCount(0)
  await expect(page.locator('#unrelated')).toBeVisible()
})

test('source-less card link/button transitions and unsafe links stay non-executable',async({page})=>{
  await page.evaluate(()=>{
    window.events=0
    window.card=media.mountVideoCard(host,{title:'Read',href:'/article',variant:'poster',onClick:event=>{event.preventDefault();events++}})
  })
  const link=page.getByRole('link',{name:'Read'})
  await expect(link).toHaveAttribute('href','/article')
  await expect(link.locator('button')).toHaveCount(0)
  await link.click()
  expect(await page.evaluate(()=>events)).toBe(1)
  await page.evaluate(()=>card.update({title:'Click',href:'javascript:alert(1)',variant:'feature',onClick:()=>events++}))
  const button=page.getByRole('button',{name:'Click'})
  await expect(button).toBeFocused()
  await expect(button.locator('button,a')).toHaveCount(0)
  await button.press('Enter')
  expect(await page.evaluate(()=>events)).toBe(2)
  await page.evaluate(()=>card.update({title:'Invalid video',src:'javascript:alert(1)'}))
  await expect(page.getByRole('status')).toHaveText('Video unavailable')
  await expect(page.locator(cardSelector).getByRole('button')).toHaveCount(0)
})

test('inline playback preserves video node on presentation updates and resets on source change',async({page})=>{
  await page.evaluate(()=>{
    window.opts={title:'Preview',src:'/preview.mp4',variant:'feature',description:'Original'}
    window.card=media.mountVideoCard(host,opts)
  })
  await page.getByRole('button',{name:'Watch'}).press('Enter')
  await expect(page.locator('video')).toHaveCount(1)
  await expect(page.locator(cardSelector)).toHaveAttribute('data-playing','')
  expect(await page.evaluate(()=>card.playing)).toBe(true)
  await page.evaluate(()=>{window.original=document.querySelector('video');card.update({...opts,title:'Updated',variant:'publication',layout:'horizontal'})})
  await expect(page.locator('video')).toHaveAttribute('aria-label','Updated')
  expect(await page.evaluate(()=>original===document.querySelector('video'))).toBe(true)
  await page.evaluate(()=>card.update({...opts,src:'/next.mp4',title:'Next'}))
  await expect(page.locator('video')).toHaveCount(0)
  await expect(page.getByRole('button',{name:'Watch'})).toBeVisible()
  expect(await page.evaluate(()=>({playing:card.playing,released:!original.isConnected&&!original.hasAttribute('src')}))).toEqual({playing:false,released:true})
  await page.evaluate(()=>card.play())
  await expect(page.locator('video')).toHaveAttribute('src','/next.mp4')
  expect(await page.evaluate(()=>card.playing)).toBe(true)
  await page.evaluate(()=>{window.nextVideo=document.querySelector('video');card.stop()})
  await expect(page.locator('video')).toHaveCount(0)
  expect(await page.evaluate(()=>({playing:card.playing,released:!nextVideo.isConnected&&!nextVideo.hasAttribute('src')}))).toEqual({playing:false,released:true})
  await expect(page.locator(cardSelector)).not.toHaveAttribute('data-playing','')
})

for(const variant of ['feature','embed','publication']){
  test('dialog '+variant+' delegates activation without an inline player and restores focus',async({page})=>{
    await page.evaluate(variant=>{
      window.opts={title:'Dialog video',src:'/preview.mp4',variant,playback:'dialog'}
      window.card=media.mountVideoCard(host,opts)
    },variant)
    const trigger=page.locator(cardSelector).getByRole('button')
    await trigger.focus()
    await trigger.evaluate(el => { window.opener = el })
    await trigger.press('Enter')
    const dialog=page.getByRole('dialog',{name:'Dialog video'})
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('video')).toHaveCount(1)
    await expect(dialog.locator('video')).toHaveAttribute('src','/preview.mp4')
    await expect(page.locator('video')).toHaveCount(1)
    expect(await page.evaluate(()=>card.playing)).toBe(true)
    await expect(page.locator(cardSelector)).not.toHaveAttribute('data-playing','')
    await page.evaluate(()=>{window.original=document.querySelector('video');card.update({...opts,title:'Updated title',labels:{close:'Dismiss'}})})
    await expect(page.getByRole('dialog',{name:'Updated title'})).toBeVisible()
    expect(await page.evaluate(()=>original===document.querySelector('video'))).toBe(true)
    await page.getByRole('button',{name:'Dismiss'}).click()
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    await expect(page.locator('video')).toHaveCount(0)
    expect(await page.evaluate(()=>({playing:card.playing,released:!original.isConnected&&!original.hasAttribute('src')}))).toEqual({playing:false,released:true})
    await expect(page.locator(cardSelector).getByRole('button')).toBeFocused()
    expect(await page.evaluate(() => document.activeElement === opener)).toBe(true)
    await page.locator(cardSelector).getByRole('button').press('Enter')
    await expect(page.locator('dialog[open]')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    await expect(page.locator('video')).toHaveCount(0)
    await page.evaluate(()=>{card.play();card.destroy();card.destroy()})
    await expect(page.locator('dialog,video')).toHaveCount(0)
    await expect(page.locator('#unrelated')).toBeVisible()
  })
}

test('failed thumbnail stays hidden until its URL changes; destroyed card is inert',async({page})=>{
  await page.evaluate(()=>{
    window.opts={title:'Image',src:'/preview.mp4',thumbnail:'/missing.jpg',variant:'default'}
    window.card=media.mountVideoCard(host,opts)
  })
  await expect(page.locator(cardSelector+' img')).toHaveCount(0)
  await page.evaluate(()=>card.update({...opts,title:'New title'}))
  await expect(page.locator(cardSelector+' img')).toHaveCount(0)
  await page.evaluate(()=>card.update({...opts,thumbnail:'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2216%22 height=%229%22/%3E'}))
  const image=page.locator(cardSelector+' img')
  await expect(image).toHaveCount(1)
  await expect.poll(()=>image.evaluate(el=>[el.complete,el.naturalWidth,el.naturalHeight])).toEqual([true,16,9])
  expect(await image.evaluate(async el=>{await el.decode();return [el.naturalWidth,el.naturalHeight]})).toEqual([16,9])
  const original=await image.elementHandle()
  try{
   await page.evaluate(()=>{card.destroy();card.play();card.update(opts)})
   await expect(page.locator(cardSelector)).toHaveCount(0)
   expect(await original.evaluate(el=>el.isConnected)).toBe(false)
   await original.evaluate(el=>el.dispatchEvent(new Event('error')))
   await expect(page.locator(cardSelector)).toHaveCount(0)
   expect(await page.evaluate(()=>card.playing)).toBe(false)
  }finally{await original.dispose()}
})

test('changing the card variant while a dialog is open restores focus to its new activation control',async({page})=>{
  await page.evaluate(()=>{
    window.opts={title:'Dialog video',src:'/preview.mp4',variant:'feature',playback:'dialog'}
    window.card=media.mountVideoCard(host,opts)
  })
  await page.getByRole('button',{name:'Watch'}).press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.evaluate(()=>card.update({...opts,variant:'default'}))
  await expect(page.locator('dialog[open] video')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await expect(page.getByRole('button',{name:'Play video: Dialog video'})).toBeFocused()
  await expect(page.locator('video')).toHaveCount(0)
})
