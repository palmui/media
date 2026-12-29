import {test,expect} from './coverage-fixture.mjs';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/images.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('reveal previews mouse but not touch, pins on keyboard, rejects controlled changes and ignores stale image errors',async({page})=>{
 const button=page.getByRole('button',{name:'Color Image'}),images=button.locator('img');
 const read=()=>page.evaluate(()=>({state:window.api.reveal.getSnapshot(),events:window.api.events}));
 await expect(images).toHaveCount(2);
 await button.scrollIntoViewIfNeeded();
 // The color layer is fully clipped before reveal. A lazy image is not
 // guaranteed to start loading until that layer has a visible intersection.
 const dimensions=()=>images.evaluateAll(nodes=>nodes.map(el=>[el.complete,el.naturalWidth,el.naturalHeight]));
 await expect.poll(()=>button.locator('.palm-ui-image-color-reveal__image--base').evaluate(el=>[el.complete,el.naturalWidth,el.naturalHeight])).toEqual([true,100,100]);
 await button.dispatchEvent('pointerenter',{pointerType:'touch',buttons:0});await expect(button).not.toHaveAttribute('data-preview');
 await button.dispatchEvent('pointerenter',{pointerType:'pen',buttons:1});await expect(button).not.toHaveAttribute('data-preview');
 expect(await read()).toEqual({state:{pinned:false,hovered:false,fallback:false},events:[]});
 await button.dispatchEvent('pointerenter',{pointerType:'mouse',buttons:0});await expect(button).toHaveAttribute('data-preview','true');
 expect(await read()).toEqual({state:{pinned:false,hovered:true,fallback:false},events:[]});
 await expect.poll(dimensions).toEqual([[true,100,100],[true,100,100]]);
 await button.dispatchEvent('pointercancel',{pointerType:'mouse'});await expect(button).not.toHaveAttribute('data-preview');
 await button.focus();await page.keyboard.press('Space');await expect(button).toHaveAttribute('aria-pressed','true');
 expect(await read()).toEqual({state:{pinned:true,hovered:false,fallback:false},events:[true]});
 await page.evaluate(()=>window.api.reveal.update({controlled:true}));await page.keyboard.press('Enter');await expect(button).toHaveAttribute('aria-pressed','true');
 expect(await read()).toEqual({state:{pinned:true,hovered:false,fallback:false},events:[true,false]});
 const replacement=await page.evaluate(()=>{
  const {reveal,src}=window.api,old=[...reveal.element.querySelectorAll('img')];
  reveal.update({src:src+'#new'});
  const current=[...reveal.element.querySelectorAll('img')];
  for(const image of old)image.dispatchEvent(new Event('error'));
  return {detached:old.every(img=>!img.isConnected),retained:current.length===2&&current.every((img,i)=>reveal.element.querySelectorAll('img')[i]===img)};
 });
 expect(replacement).toEqual({detached:true,retained:true});
 await button.dispatchEvent('pointerenter',{pointerType:'mouse',buttons:0});
 await expect.poll(dimensions).toEqual([[true,100,100],[true,100,100]]);
 await button.dispatchEvent('pointerleave',{pointerType:'mouse'});
 await expect(button).not.toHaveAttribute('data-fallback');await expect(button).toHaveAttribute('aria-pressed','false');
 expect(await read()).toEqual({state:{pinned:false,hovered:false,fallback:false},events:[true,false]});
 await page.evaluate(()=>window.api.reveal.update({src:'javascript:alert(1)'}));await expect(button).toHaveAttribute('data-fallback','true');await expect(images).toHaveCount(0);
 const oldButton=await button.elementHandle();
 try{
  await page.evaluate(()=>{window.api.reveal.destroy();window.api.reveal.destroy()});await expect(button).toHaveCount(0);
  await oldButton.evaluate(node=>node.click());
  expect(await read()).toEqual({state:{pinned:false,hovered:false,fallback:true},events:[true,false]});
 }finally{await oldButton.dispose();}
});
test('gallery keyboard selection, stable keyed rows, controlled updates and safe text',async({page})=>{
 const root=page.locator('.palm-ui-expanding-gallery'),alpha=root.getByRole('button',{name:'Alpha'}),beta=root.getByRole('button',{name:'Beta'});
 await expect(alpha).toHaveAttribute('aria-pressed','true');
 const original=await root.evaluateHandle(node=>[...node.querySelectorAll('button')]);
 try{
 const read=()=>page.evaluate(()=>({state:window.api.gallery.getSnapshot(),events:window.api.events}));
 await alpha.focus();await page.keyboard.press('ArrowRight');await expect(beta).toBeFocused();await expect(beta).toHaveAttribute('aria-pressed','true');
 expect(await read()).toEqual({state:{expanded:'b'},events:['b']});
 await expect(beta).toHaveAccessibleDescription('Second panel');
 await page.evaluate(()=>window.api.gallery.update({controlled:true,items:[...window.api.items].reverse()}));
 expect(await root.evaluate((node,initial)=>[...node.querySelectorAll('button')].map((el,i)=>el===initial[2-i]),original)).toEqual([true,true,true]);
 await alpha.focus();await expect(beta).toHaveAttribute('aria-pressed','true');
 expect(await read()).toEqual({state:{expanded:'b'},events:['b','a']});
 await page.evaluate(()=>window.api.gallery.setValue('a'));await expect(alpha).toHaveAttribute('aria-pressed','true');
 expect(await read()).toEqual({state:{expanded:'a'},events:['b','a']});
 await expect(root.locator('button').first().locator('img')).toHaveCount(0);await expect(root).toContainText('<img onerror=alert(1)>');
 const rejected=await page.evaluate(()=>{
  const {gallery,items}=window.api,markup=gallery.element.outerHTML,nodes=[...gallery.element.querySelectorAll('button')];
  let error;try{gallery.update({items:[items[0],items[0]],orientation:'vertical'});}catch(cause){error=cause.message;}
  const current=[...gallery.element.querySelectorAll('button')];
  return {error,sameMarkup:gallery.element.outerHTML===markup,retained:current.length===nodes.length&&current.every((el,i)=>el===nodes[i])};
 });
 expect(rejected).toEqual({error:'Invalid or duplicate gallery item ID: a',sameMarkup:true,retained:true});
 expect(await read()).toEqual({state:{expanded:'a'},events:['b','a']});
 await expect(root.locator('button')).toHaveCount(3);
 }finally{await original.dispose();}
 await page.evaluate(()=>window.api.gallery.update({items:[]}));await expect(root).toHaveCount(0);
 await page.evaluate(()=>window.api.gallery.update({items:window.api.items}));await expect(root.locator('button')).toHaveCount(3);
 await page.evaluate(()=>{window.api.gallery.destroy();window.api.gallery.destroy()});await expect(root).toHaveCount(0);await expect(page.locator('#keep')).toHaveText('Keep');
});
test('failed panel images fall back together and stale source failures cannot remove replacements',async({page})=>{
 const root=page.locator('.palm-ui-expanding-gallery');
 const ready=async count=>expect.poll(()=>root.locator('img').evaluateAll(nodes=>nodes.map(img=>[img.complete,img.naturalWidth,img.naturalHeight])))
   .toEqual(Array(count).fill([true,100,100]));
 const old=await root.locator('img').first().elementHandle();
 await page.evaluate(()=>{
  const {gallery,items,src}=window.api;
  gallery.update({items:items.map(item=>({...item,image:src+'#changed'}))});
 });
 await ready(3);
 const result=await old.evaluate(async old=>{
  const {gallery}=window.api;
  const current=[...gallery.element.querySelectorAll('img')];
  await Promise.all(current.map(img=>img.decode()));
  old.dispatchEvent(new Event('error'));
  return {oldDetached:!old.isConnected,retained:current.every((img,i)=>gallery.element.querySelectorAll('img')[i]===img),sizes:current.map(img=>[img.naturalWidth,img.naturalHeight])};
 });
 await old.dispose();
 expect(result).toEqual({oldDetached:true,retained:true,sizes:[[100,100],[100,100],[100,100]]});
 await expect(root.locator('img')).toHaveCount(3);
 await page.evaluate(()=>window.api.gallery.element.querySelector('img').dispatchEvent(new Event('error')));
 await expect(root.locator('img')).toHaveCount(0);
 await page.evaluate(()=>window.api.gallery.update({items:window.api.items}));await expect(root.locator('img')).toHaveCount(2);
 await ready(2);
 expect(await root.locator('img').evaluateAll(nodes=>Promise.all(nodes.map(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]})))).toEqual([[100,100],[100,100]]);
});
