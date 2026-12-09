import {test,expect} from './coverage-fixture.mjs';

const providers=[
 {name:'youtube',url:'https://www.youtube.com/iframe_api',source:'https://youtu.be/jNQXAC9IVRw',key:'YT'},
 {name:'vimeo',url:'https://player.vimeo.com/api/player.js',source:'https://vimeo.com/123456',key:'Vimeo'},
];

// The real Palm SDK loader is supplied through the public runtime seam.
// Only the external network response and third-party player are controlled.
async function setup(page,provider,failFirst=false){
 const requests=[];
 await page.route(provider.url,route=>{
  requests.push(route.request().url());
  if(failFirst&&requests.length===1)return route.abort();
  return route.fulfill({contentType:'application/javascript',body:'window.__palmTestSdkLoaded=(window.__palmTestSdkLoaded||0)+1;'});
 });
 await page.route('https://www.youtube-nocookie.com/**',route=>route.fulfill({contentType:'text/html',body:'<html>Video</html>'}));
 await page.route('https://player.vimeo.com/video/**',route=>route.fulfill({contentType:'text/html',body:'<html>Video</html>'}));
 await page.goto('/tests/browser/video-lifecycle.html');
 await expect(page.locator('body')).toHaveAttribute('data-ready','true');
 await page.evaluate(async provider=>{
  const {mountVideoPlayer,resolveVideoSource}=window.api;
  const {loadProviderSdk}=await import('/dist/provider-sdk.js');
  const source=resolveVideoSource(provider.source,provider.name),bindings=new Map();
  let child;
  const lifecycle=[];
  class ExternalRuntime{
   constructor(target,config){this.title=config.title;lifecycle.push(['construct',this.title,target.ownerDocument===document?'outer':'inner']);}
   once(event,callback){if(event==='playing')callback();}
   destroy(){lifecycle.push(['destroy',this.title]);}
  }
  const doc=inside=>inside?child.contentDocument:document;
  window.sdkProbe={
   async createDocument(){
    child=document.createElement('iframe');child.srcdoc='<!doctype html><meta charset="utf-8"><body></body>';
    const loaded=new Promise(resolve=>child.addEventListener('load',resolve,{once:true}));
    document.body.append(child);await loaded;
   },
   mount(id,inside=false){
    const owner=doc(inside),host=owner.createElement('div');owner.body.append(host);
    const binding=mountVideoPlayer(host,{source,title:id,mode:'plyr',
      loadPlyr:async()=>({Plyr:ExternalRuntime,loadProviderSdk})});
    bindings.set(id,{binding,host});
   },
   loaded(inside=false){return doc(inside).defaultView.__palmTestSdkLoaded||0;},
   scripts(inside=false){return doc(inside).querySelectorAll('script[src="'+provider.url+'"]').length;},
   expose(inside=false){doc(inside).defaultView[provider.key]={Player:function(){}};},
   ready(id){return bindings.get(id).binding.ready;},
   pending(id){return bindings.get(id).binding.element.inert;},
   connected(id){return bindings.get(id).binding.element.isConnected;},
   lifecycle(){return lifecycle.slice();},
   native(id){return Boolean(bindings.get(id).binding.element.querySelector('iframe'));},
   destroy(id){const {binding}=bindings.get(id);binding.destroy();},
   cleanup(){for(const {binding,host} of bindings.values()){binding.destroy();host.remove();}bindings.clear();child?.remove();}
  };
 },provider);
 return requests;
}

for(const provider of providers){
 test.describe(provider.name+' SDK ownership',()=>{
  test.afterEach(async({page})=>{await page.evaluate(()=>window.sdkProbe?.cleanup());});
  test('concurrent consumers share one request and cancel independently',async({page})=>{
   const requests=await setup(page,provider);
   await page.evaluate(()=>{sdkProbe.mount('one');sdkProbe.mount('two');});
   await expect.poll(()=>page.evaluate(()=>sdkProbe.loaded())).toBe(1);
   expect(requests).toEqual([provider.url]);
   expect(await page.evaluate(()=>sdkProbe.scripts())).toBe(1);
   expect(await page.evaluate(()=>[sdkProbe.pending('one'),sdkProbe.pending('two'),sdkProbe.lifecycle()])).toEqual([true,true,[]]);
   await page.evaluate(()=>sdkProbe.destroy('one'));
   expect(await page.evaluate(()=>sdkProbe.ready('one'))).toBe('disposed');
   expect(await page.evaluate(()=>[sdkProbe.connected('one'),sdkProbe.connected('two'),sdkProbe.pending('two'),sdkProbe.scripts()])).toEqual([false,true,true,1]);
   await page.evaluate(()=>sdkProbe.expose());
   expect(await page.evaluate(()=>sdkProbe.ready('two'))).toBe('plyr');
   expect(await page.evaluate(()=>sdkProbe.lifecycle())).toEqual([['construct','two','outer']]);
   await page.evaluate(()=>{sdkProbe.destroy('two');sdkProbe.destroy('two');});
   expect(await page.evaluate(()=>sdkProbe.lifecycle())).toEqual([['construct','two','outer'],['destroy','two']]);
   expect(await page.evaluate(()=>sdkProbe.scripts())).toBe(1);
  });

  test('the last cancellation releases the pending script and permits another attempt',async({page})=>{
   const requests=await setup(page,provider);
   await page.evaluate(()=>{sdkProbe.mount('one');sdkProbe.mount('two');});
   await expect.poll(()=>page.evaluate(()=>sdkProbe.loaded())).toBe(1);
   await page.evaluate(()=>{sdkProbe.destroy('one');sdkProbe.destroy('two');});
   expect(await page.evaluate(()=>Promise.all([sdkProbe.ready('one'),sdkProbe.ready('two')]))).toEqual(['disposed','disposed']);
   expect(await page.evaluate(()=>sdkProbe.scripts())).toBe(0);
   await page.evaluate(()=>sdkProbe.mount('three'));
   await expect.poll(()=>page.evaluate(()=>sdkProbe.loaded())).toBe(2);
   await page.evaluate(()=>sdkProbe.expose());
   expect(await page.evaluate(()=>sdkProbe.ready('three'))).toBe('plyr');
   expect(await page.evaluate(()=>sdkProbe.lifecycle())).toEqual([['construct','three','outer']]);
   expect(await page.evaluate(()=>[sdkProbe.connected('one'),sdkProbe.connected('two'),sdkProbe.connected('three')])).toEqual([false,false,true]);
   expect(requests).toEqual([provider.url,provider.url]);
  });

  test('a failed SDK request falls back to native playback and permits a retry',async({page})=>{
   const requests=await setup(page,provider,true);
   await page.evaluate(()=>sdkProbe.mount('one'));
   expect(await page.evaluate(()=>sdkProbe.ready('one'))).toBe('native');
   expect(await page.evaluate(()=>sdkProbe.native('one'))).toBe(true);
   expect(await page.evaluate(()=>sdkProbe.scripts())).toBe(0);
   await page.evaluate(()=>{sdkProbe.destroy('one');sdkProbe.mount('two');});
   await expect.poll(()=>page.evaluate(()=>sdkProbe.loaded())).toBe(1);
   await page.evaluate(()=>sdkProbe.expose());
   expect(await page.evaluate(()=>sdkProbe.ready('two'))).toBe('plyr');
   expect(requests).toEqual([provider.url,provider.url]);
  });

  test('different documents have independent SDK readiness',async({page})=>{
   const requests=await setup(page,provider);
   await page.evaluate(async()=>{await sdkProbe.createDocument();sdkProbe.mount('outer');sdkProbe.mount('inner',true);});
   await expect.poll(()=>page.evaluate(()=>[sdkProbe.loaded(),sdkProbe.loaded(true)])).toEqual([1,1]);
   await page.evaluate(()=>sdkProbe.expose());
   expect(await page.evaluate(()=>sdkProbe.ready('outer'))).toBe('plyr');
   expect(await page.evaluate(()=>sdkProbe.pending('inner'))).toBe(true);
   await page.evaluate(()=>sdkProbe.expose(true));
   expect(await page.evaluate(()=>sdkProbe.ready('inner'))).toBe('plyr');
   expect(await page.evaluate(()=>sdkProbe.lifecycle())).toEqual([['construct','outer','outer'],['construct','inner','inner']]);
   expect(requests).toEqual([provider.url,provider.url]);
  });
 });
}
