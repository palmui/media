import {test,expect} from './coverage-fixture.mjs';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/images.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('reveal previews mouse but not touch, pins on keyboard, rejects controlled changes and ignores stale image errors',async({page})=>{
 const button=page.getByRole('button',{name:'Color Image'});await expect(button.locator('img')).toHaveCount(2);
 await button.dispatchEvent('pointerenter',{pointerType:'touch'});await expect(button).not.toHaveAttribute('data-preview');
 await button.dispatchEvent('pointerenter',{pointerType:'mouse'});await expect(button).toHaveAttribute('data-preview','true');
 await button.dispatchEvent('pointerleave');await expect(button).not.toHaveAttribute('data-preview');
 await button.focus();await page.keyboard.press('Space');await expect(button).toHaveAttribute('aria-pressed','true');
 await page.evaluate(()=>window.api.reveal.update({controlled:true}));await page.keyboard.press('Enter');await expect(button).toHaveAttribute('aria-pressed','true');
 await page.evaluate(()=>{const old=window.api.reveal.element.querySelector('img');window.api.reveal.update({src:window.api.src+'#new'});old.dispatchEvent(new Event('error'))});
 await expect(button).not.toHaveAttribute('data-fallback');await expect(button).toHaveAttribute('aria-pressed','false');
 await page.evaluate(()=>window.api.reveal.update({src:'javascript:alert(1)'}));await expect(button).toHaveAttribute('data-fallback','true');await expect(button.locator('img')).toHaveCount(0);
 await page.evaluate(()=>window.api.reveal.destroy());await expect(button).toHaveCount(0);
});
test('gallery keyboard selection, stable keyed rows, controlled updates and safe text',async({page})=>{
 const root=page.locator('.palm-ui-expanding-gallery'),alpha=root.getByRole('button',{name:'Alpha'}),beta=root.getByRole('button',{name:'Beta'});
 await expect(alpha).toHaveAttribute('aria-pressed','true');await beta.evaluate(el=>el.dataset.identity='stable');
 await alpha.focus();await page.keyboard.press('ArrowRight');await expect(beta).toBeFocused();await expect(beta).toHaveAttribute('aria-pressed','true');
 await expect(beta).toHaveAccessibleDescription('Second panel');
 await page.evaluate(()=>window.api.gallery.update({controlled:true,items:[...window.api.items].reverse()}));await expect(beta).toHaveAttribute('data-identity','stable');
 await alpha.focus();await expect(beta).toHaveAttribute('aria-pressed','true');
 await page.evaluate(()=>window.api.gallery.setValue('a'));await expect(alpha).toHaveAttribute('aria-pressed','true');
 await expect(root.locator('button').first().locator('img')).toHaveCount(0);await expect(root).toContainText('<img onerror=alert(1)>');
 expect(await page.evaluate(()=>{try{window.api.gallery.update({items:[window.api.items[0],window.api.items[0]]});return false;}catch{return true;}})).toBe(true);
 await expect(root.locator('button')).toHaveCount(3);
 await page.evaluate(()=>window.api.gallery.update({items:[]}));await expect(root).toHaveCount(0);
 await page.evaluate(()=>window.api.gallery.update({items:window.api.items}));await expect(root.locator('button')).toHaveCount(3);
 await page.evaluate(()=>{window.api.gallery.destroy();window.api.gallery.destroy()});await expect(root).toHaveCount(0);await expect(page.locator('#keep')).toHaveText('Keep');
});
test('failed panel images fall back together and stale source failures cannot remove replacements',async({page})=>{
 const root=page.locator('.palm-ui-expanding-gallery');
 await page.evaluate(()=>{const gallery=window.api.gallery,old=gallery.element.querySelector('img');gallery.update({items:window.api.items.map(item=>({...item,image:window.api.src+'#changed'}))});old.dispatchEvent(new Event('error'))});
 await expect(root.locator('img')).toHaveCount(3);
 await page.evaluate(()=>window.api.gallery.element.querySelector('img').dispatchEvent(new Event('error')));
 await expect(root.locator('img')).toHaveCount(0);
 await page.evaluate(()=>window.api.gallery.update({items:window.api.items}));await expect(root.locator('img')).toHaveCount(2);
});
