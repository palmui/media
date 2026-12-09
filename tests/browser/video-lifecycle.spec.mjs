import {test,expect} from './coverage-fixture.mjs';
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

for (const mode of ['open','closed']) {
 test('native video embed transfers and restores focus inside '+mode+' nested roots',async({page})=>{
  const result=await page.evaluate(async mode=>{
   const {mountVideoEmbed}=window.api;
   const outer=document.createElement('div');document.body.prepend(outer);
   const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);
   const tree=inner.attachShadow({mode}),host=document.createElement('div'),sibling=document.createElement('button');tree.append(host,sibling);
   const options={src:'https://youtu.be/jNQXAC9IVRw',title:'Video'};
   const binding=mountVideoEmbed(host,options);
   const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   try{
    host.querySelector('button').click();await frames();const player=host.querySelector('iframe');
    const entered=Boolean(player)&&tree.activeElement===player;
    binding.setActive(false);await frames();
    const restored=tree.activeElement===host.querySelector('.palm-ui-video-embed__play:not([inert])')&&!binding.active;
    host.querySelector('.palm-ui-video-embed__play:not([inert])').click();await frames();
    binding.update({...options,src:'https://youtu.be/dQw4w9WgXcQ'});await frames();
    const replaced=tree.activeElement===host.querySelector('.palm-ui-video-embed__play:not([inert])');
    binding.setActive(true);sibling.focus();binding.setActive(false);const untouched=tree.activeElement===sibling;
    binding.destroy();return {entered,restored,replaced,untouched,clean:host.childElementCount===0};
   }finally{binding.destroy();outer.remove();}
  },mode);
  expect(result).toEqual({entered:true,restored:true,replaced:true,untouched:true,clean:true});
 });
 test('native playlist retains keyed row focus and recovers removed selection in '+mode+' nested roots',async({page})=>{
  const result=await page.evaluate(async mode=>{
   const {mountVideoPlaylist}=await import('/dist/index.js');
   const outer=document.createElement('div');document.body.prepend(outer);
   const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);
   const tree=inner.attachShadow({mode}),host=document.createElement('div'),sibling=document.createElement('button');tree.append(host,sibling);
   const items=[{id:'a',title:'First',src:'https://youtu.be/jNQXAC9IVRw'},{id:'b',title:'Second',src:'https://youtu.be/dQw4w9WgXcQ'}];
   const options={items,defaultValue:'b'};
   const binding=mountVideoPlaylist(host,options);
   const rows=()=>[...host.querySelectorAll('.palm-ui-video-playlist__list button')];
   try{
    const second=rows()[1];second.focus();binding.update({...options,items:[...items].reverse()});
    const retained=tree.activeElement===second&&rows()[0]===second;
    binding.update({...options,items:[items[0]]});
    const fallback=tree.activeElement===rows()[0]&&binding.selectedId==='a';
    rows()[0].focus();binding.update({...options,items:[]});
    const empty=tree.activeElement===host.querySelector('h2');
    sibling.focus();binding.update(options);const untouched=tree.activeElement===sibling;
    binding.destroy();return {retained,fallback,empty,untouched,clean:host.childElementCount===0};
   }finally{binding.destroy();outer.remove();}
  },mode);
  expect(result).toEqual({retained:true,fallback:true,empty:true,untouched:true,clean:true});
 });
}

for(const mode of ['document','open','closed']) {
 for(const action of ['invalid','replace','destroy','rename','programmatic']) {
  test('cover activation respects synchronous focus-driven '+action+' in '+mode,async({page})=>{
   const errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   const result=await page.evaluate(async({mode,action})=>{
    const {mountVideoEmbed}=window.api;
    const outer=document.createElement('div');document.body.append(outer);
    const tree=mode==='document'?outer:outer.attachShadow({mode});
    const host=document.createElement('div');tree.append(host);
    const events=[];
    const options={src:'https://youtu.be/jNQXAC9IVRw',title:'Original',
     onRequestPlay(event){events.push(['request',event.src]);},
     onActiveChange(active){events.push(['active',active]);},
     onPlay(event){events.push(['play',event.src]);}};
    const binding=mountVideoEmbed(host,options);
    try{
     const button=host.querySelector('button');
     button.addEventListener('focus',()=>{
      if(action==='invalid')binding.update({...options,src:''});
      if(action==='replace')binding.update({...options,src:'https://youtu.be/dQw4w9WgXcQ'});
      if(action==='destroy')binding.destroy();
      if(action==='rename')binding.update({...options,title:'Renamed'});
      if(action==='programmatic')binding.setActive(true);
     },{once:true});
     // Programmatic activation must obey the same contract even when it
     // needs to focus the cover before forwarding the play request.
     button.click();
     await new Promise(resolve=>requestAnimationFrame(resolve));
     return {active:binding.active,events,frames:host.querySelectorAll('iframe').length,title:host.querySelector('iframe')?.title??null};
    }finally{binding.destroy();outer.remove();}
   },{mode,action});
   const activated=action==='rename'||action==='programmatic';
   expect(result).toEqual({active:activated,
    events:action==='rename'?[['request','https://youtu.be/jNQXAC9IVRw'],['active',true],['play','https://youtu.be/jNQXAC9IVRw']]:[],
    frames:activated?1:0,title:action==='rename'?'Renamed':action==='programmatic'?'Original':null});
   expect(errors).toEqual([]);
  });
 }
}

for(const action of ['constructor','playing','error','normal']){
 test('injected player releases ownership when startup is interrupted at '+action,async({page})=>{
  const result=await page.evaluate(async action=>{
   const {mountVideoPlayer,resolveVideoSource}=window.api;
   const host=document.createElement('div'),keep=document.createElement('span');
   host.append(keep);document.body.append(host);
   let binding,constructed=0,destroyed=0,lateSubscriptions=0,disposed=false;
   function stop(){disposed=true;binding.destroy();}
   // The public runtime injection seam represents an external constructor.
   // Assert our binding's ownership, not the internals of Plyr.
   class Runtime {
    constructor(){
     constructed++;
     if(action==='constructor'){
      stop();
      binding.element.append(document.createElement('span'));
     }
    }
    once(event,callback){
     if(disposed)lateSubscriptions++;
     if(action===event)stop();
     else if(action==='normal'&&event==='playing')callback();
    }
    destroy(){destroyed++;}
   }
   binding=mountVideoPlayer(host,{
    source:resolveVideoSource('/test.mp4','file'),title:'Test',mode:'plyr',
    loadPlyr:async()=>({Plyr:Runtime})
   });
   try{
    const ready=await binding.ready;
    binding.destroy();binding.destroy();
    return {ready,constructed,destroyed,lateSubscriptions,remaining:host.children.length,
     preserved:host.firstChild===keep,owned:binding.element.childElementCount};
   }finally{binding.destroy();host.remove();}
  },action);
  expect(result).toEqual({ready:action==='normal'?'plyr':'disposed',constructed:1,
   destroyed:1,lateSubscriptions:0,remaining:1,preserved:true,owned:0});
 });
}

for(const mode of ['document','open','closed']){
 for(const action of ['replace','restart','destroy','rename']){
  test('video focus transfer respects synchronous '+action+' in '+mode,async({page})=>{
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/*.mp4',route=>route.fulfill({status:404,body:''}));
   const result=await page.evaluate(async({mode,action})=>{
    const {mountVideoEmbed}=window.api;
    const outer=document.createElement('div');document.body.append(outer);
    const tree=mode==='document'?outer:outer.attachShadow({mode});
    const host=document.createElement('div');tree.append(host);
    const events=[];let entered=false;
    const options={src:'/first.mp4',provider:'file',title:'First',
     onActiveChange:active=>events.push(['active',active]),
     onPlay:event=>events.push(['play',event.src])};
    const binding=mountVideoEmbed(host,options);
    try{
     host.addEventListener('focusin',event=>{
      if(entered||event.target.localName!=='video')return;entered=true;
      if(action==='replace')binding.update({...options,src:'/second.mp4',active:true});
      if(action==='restart'){binding.setActive(false);binding.setActive(true);}
      if(action==='destroy')binding.destroy();
      if(action==='rename')binding.update({...options,title:'Renamed'});
     });
     host.querySelector('button').click();
     await Promise.resolve();
     return {entered,active:binding.active,events,videos:host.querySelectorAll('video').length,
      source:host.querySelector('video')?.getAttribute('src')??null,
      title:host.querySelector('video')?.getAttribute('aria-label')??null,
      detachedCover:!binding.element.isConnected&&Boolean(binding.element.querySelector('button'))};
    }finally{binding.destroy();outer.remove();}
   },{mode,action});
   expect(result).toEqual({entered:true,active:action!=='destroy',
    events:action==='rename'?[['active',true],['play','/first.mp4']]:[],
    videos:action==='destroy'?0:1,source:action==='destroy'?null:action==='replace'?'/second.mp4':'/first.mp4',
    title:action==='destroy'?null:action==='rename'?'Renamed':'First',detachedCover:false});
   expect(errors).toEqual([]);
  });
 }
}

test('play request veto leaves the same cover and never creates a player before acceptance',async({page})=>{
 const result=await page.evaluate(async()=>{
  const {mountVideoEmbed}=window.api,host=document.getElementById('host'),events=[];
  const opts={src:'https://youtu.be/jNQXAC9IVRw',title:'Preview',
   onRequestPlay(event){events.push(['request',event.provider,event.src]);return false;},
   onActiveChange(active){events.push(['active',active]);},
   onPlay(event){events.push(['play',event.provider,event.src]);}};
  const binding=mountVideoEmbed(host,opts),cover=binding.element.querySelector('button');
  const added=[];
  const observer=new MutationObserver(records=>{added.push(...records.flatMap(record=>[...record.addedNodes]));});
  observer.observe(binding.element,{childList:true,subtree:true});
  try{
   cover.click();await Promise.resolve();
   const rejected={active:binding.active,sameCover:binding.element.querySelector('button')===cover,
    players:binding.element.querySelectorAll('iframe,video,.palm-ui-video-embed__player').length,
    playerAdded:added.some(node=>node instanceof Element&&(node.matches('iframe,video,.palm-ui-video-embed__player')||node.querySelector('iframe,video,.palm-ui-video-embed__player'))),events:events.slice()};
   binding.update({...opts,onRequestPlay(event){events.push(['accepted',event.provider,event.src]);return true;}});
   cover.click();
   const iframe=binding.element.querySelector('iframe');
   const accepted={active:binding.active,players:binding.element.querySelectorAll('iframe').length,source:iframe?.getAttribute('src'),events:events.slice()};
   binding.destroy();cover.click();
   return {rejected,accepted,events,detached:!binding.element.isConnected&&!!iframe&&!iframe.isConnected,remaining:host.children.length};
  }finally{observer.disconnect();binding.destroy();}
 });
 const request=['request','youtube','https://youtu.be/jNQXAC9IVRw'];
 const events=[request,['accepted','youtube','https://youtu.be/jNQXAC9IVRw'],['active',true],['play','youtube','https://youtu.be/jNQXAC9IVRw']];
 expect(result).toEqual({rejected:{active:false,sameCover:true,players:0,playerAdded:false,events:[request]},
  accepted:{active:true,players:1,source:'https://www.youtube-nocookie.com/embed/jNQXAC9IVRw?autoplay=1',events},
  events,detached:true,remaining:1});
});
