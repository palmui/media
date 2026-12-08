import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{
 await page.route('https://www.youtube-nocookie.com/**',route=>route.fulfill({contentType:'text/html',body:'<html>Video</html>'}));
 await page.route('https://i.ytimg.com/**',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>'}));
 await page.goto('/tests/browser/video-lifecycle.html');
 await expect(page.locator('body')).toHaveAttribute('data-ready','true');
});
for(const action of ['stop','replace','destroy','presentation']){
 test('activation callback may '+action+' without obsolete playback events',async({page})=>{
  await page.evaluate(action=>{
    const {mountVideoEmbed,events}=window.api;
    const options={src:'https://youtu.be/jNQXAC9IVRw',title:'Original',onActiveChange(active){
      events.push(['active',active]);
      if(action==='stop')binding.setActive(false);
      if(action==='replace')binding.update({...options,src:'https://youtu.be/dQw4w9WgXcQ',title:'Replacement'});
      if(action==='destroy')binding.destroy();
      if(action==='presentation')binding.update({...options,title:'Renamed'});
    },onPlay(event){events.push(['play',event.src]);}};
    const binding=mountVideoEmbed(document.getElementById('host'),options);
    window.api.binding=binding;
  },action);
  await page.getByRole('button',{name:'Play video: Original'}).click();
  expect(await page.evaluate(()=>window.api.events)).toEqual(action==='presentation'?[['active',true],['play','https://youtu.be/jNQXAC9IVRw']]:[['active',true]]);
  if(action==='presentation')await expect(page.locator('iframe')).toHaveAttribute('title','Renamed');
  else await expect(page.locator('iframe')).toHaveCount(0);
  await page.evaluate(()=>window.api.binding.destroy());
  await expect(page.locator('#keep')).toHaveText('Keep');
 });
}

test('retired cover cannot activate a new player',async({page})=>{
  const result=await page.evaluate(()=>{
    const {mountVideoEmbed,events}=window.api;
    const host=document.getElementById('host');
    const binding=mountVideoEmbed(host,{src:'https://youtu.be/jNQXAC9IVRw',onPlay:()=>events.push('play')});
    const old=binding.element.querySelector('button');
    binding.setActive(true);binding.setActive(false);
    const current=binding.element.querySelector('button.palm-ui-video-embed__play');
    old.click();
    const stale={active:binding.active,events:[...events],distinct:old!==current};
    current.click();
    const active=binding.active;
    binding.destroy();
    old.click();current.click();
    return {stale,active,events:[...events],remaining:host.children.length};
  });
  expect(result).toEqual({stale:{active:false,events:[],distinct:true},active:true,events:['play'],remaining:1});
});
test('late Plyr runtime resolution and rejection are ignored after player teardown',async({page})=>{
  const result=await page.evaluate(async()=>{
    const {mountVideoPlayer,resolveVideoSource}=window.api;
    const host=document.getElementById('host'),source=resolveVideoSource('/test.mp4','file');
    let constructed=0,resolve,reject;
    const pending=new Promise(done=>{resolve=done;});
    const failing=new Promise((_,fail)=>{reject=fail;});
    const first=mountVideoPlayer(host,{source,title:'First',mode:'plyr',loadPlyr:()=>pending});
    const second=mountVideoPlayer(host,{source,title:'Second',mode:'plyr',loadPlyr:()=>failing});
    first.destroy();second.destroy();
    const ready=await Promise.all([first.ready,second.ready]);
    resolve({Plyr:class{constructor(){constructed++;}}});
    reject(new Error('late loader failure'));
    await new Promise(done=>setTimeout(done,0));
    return {ready,constructed,remaining:host.children.length};
  });
  expect(result).toEqual({ready:['disposed','disposed'],constructed:0,remaining:1});
});
