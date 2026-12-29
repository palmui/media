import { expandedGalleryId, galleryFocusIndex, imagePreviewPointer, imageRevealLabel, resolveImageSource, validateGalleryItems, type ExpandingGalleryItem, type ExpandingGalleryProps, type ImageColorRevealProps } from './image-model.js';
import { focusIsLost, localIdExists } from './focus.js';

function el<K extends keyof HTMLElementTagNameMap>(document:Document,tag:K,cls=''):HTMLElementTagNameMap[K]{const node=document.createElement(tag);node.className=cls;return node;}
function flag(node:Element,name:string,on:boolean){if(on)node.setAttribute(name,'true');else node.removeAttribute(name);}
function text(node:HTMLElement,value:string){if(node.textContent!==value)node.textContent=value;}
function style(node:HTMLElement,property:string,value:string|undefined){if(value)node.style.setProperty(property,value);else node.style.removeProperty(property);}
function image(document:Document,cls:string,source:string,position:string|undefined,failed:(image:HTMLImageElement)=>void){
  const node=el(document,'img',cls);node.alt='';node.loading='lazy';node.decoding='async';node.draggable=false;
  style(node,'object-position',position);
  node.addEventListener('error',()=>failed(node),{once:true});node.src=source;return node;
}
function activeElement(host:HTMLElement){return (host.getRootNode() as Document|ShadowRoot).activeElement;}
const imageHosts=new WeakSet<HTMLElement>(),galleryHosts=new WeakSet<HTMLElement>();
function requireHost(host:HTMLElement,owners:WeakSet<HTMLElement>){if(!host.isConnected||!host.ownerDocument.defaultView||owners.has(host))throw new Error('Image component requires a connected, unbound host');}
let sequence=0;
function id(host:HTMLElement){let value:string;do{value='palm-ui-gallery-description-'+ ++sequence;}while(localIdExists(host,value));return value;}
// Tabler photo-off, v3.51.0 (MIT).
const fallbackPaths=["M15 8h.01","M7 3h11a3 3 0 0 1 3 3v11m-.856 3.099a2.991 2.991 0 0 1 -2.144 .901h-12a3 3 0 0 1 -3 -3v-12c0 -.845 .349 -1.608 .91 -2.153","M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5","M16.33 12.338c.574 -.054 1.155 .166 1.67 .662l3 3","M3 3l18 18"];
function photoOff(document:Document){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  for(const [name,value] of Object.entries({class:'palm-ui-image-color-reveal__fallback',width:'24',height:'24',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(name,value);
  for(const value of fallbackPaths){const path=document.createElementNS(ns,'path');path.setAttribute('d',value);svg.append(path);}return svg;
}
export interface NativeImageColorRevealOptions extends ImageColorRevealProps {
  pinned?:boolean|undefined;
  controlled?:boolean|undefined;
  onChange?:((pinned:boolean)=>void)|undefined;
}
export interface ImageColorRevealState {readonly pinned:boolean;readonly hovered:boolean;readonly fallback:boolean}
export interface ImageColorRevealBinding {
  readonly element:HTMLButtonElement;
  getSnapshot():ImageColorRevealState;
  setPinned(value:boolean):void;
  update(options:Partial<NativeImageColorRevealOptions>):void;
  focus(options?:FocusOptions):void;
  destroy():void;
}
export function mountImageColorReveal(host:HTMLElement,initial:NativeImageColorRevealOptions):ImageColorRevealBinding{
  requireHost(host,imageHosts);
  const document=host.ownerDocument;
  let options={...initial},pinned=!!initial.pinned,hovered=false,failed=false,disposed=false,revision=0;
  let images:HTMLImageElement[]=[],source=resolveImageSource(options.src);
  const root=el(document,'button','palm-ui-image-color-reveal');root.type='button';
  const frame=el(document,'span','palm-ui-image-color-reveal__frame'),caption=el(document,'span','palm-ui-image-color-reveal__caption'),title=el(document,'span','palm-ui-image-color-reveal__title'),subtitle=el(document,'span','palm-ui-image-color-reveal__subtitle'),fallbackIcon=photoOff(document);
  caption.setAttribute('aria-hidden','true');root.append(frame);
  function render(){
    root.setAttribute('aria-label',imageRevealLabel(options));root.setAttribute('aria-pressed',String(pinned));
    flag(root,'data-preview',hovered);flag(root,'data-fallback',!source||failed);flag(root,'data-static',options.animate===false);
    style(root,'--palm-ui-image-color-reveal-aspect',options.aspectRatio);
    if(!source||failed){for(const node of images)node.remove();images=[];if(fallbackIcon.parentNode!==frame)frame.prepend(fallbackIcon);}
    else fallbackIcon.remove();
    for(const node of images)style(node,'object-position',options.position);
    text(title,options.title??'');text(subtitle,options.subtitle??'');
    if(options.title){if(title.parentNode!==caption)caption.prepend(title);}else title.remove();
    if(options.subtitle){if(subtitle.parentNode!==caption)caption.append(subtitle);}else subtitle.remove();
    if(options.title||options.subtitle){if(caption.parentNode!==frame)frame.append(caption);}else caption.remove();
  }
  function load(){
    revision++;const ticket=revision;for(const node of images)node.remove();images=[];
    if(source){
      const onError=(node:HTMLImageElement)=>{if(!disposed&&ticket===revision&&images.includes(node)){failed=true;render();}};
      for(const variant of ['base','color'])images.push(image(document,'palm-ui-image-color-reveal__image palm-ui-image-color-reveal__image--'+variant,source,options.position,onError));
      frame.prepend(...images);
    }
    render();
  }
  function setPinned(value:boolean){if(!disposed){pinned=value;render();}}
  function enter(event:PointerEvent){if(imagePreviewPointer(event)){hovered=true;render();}}
  function leave(){if(hovered){hovered=false;render();}}
  function click(event:MouseEvent){if(disposed||event.defaultPrevented)return;const next=!pinned;if(!options.controlled)setPinned(next);options.onChange?.(next);}
  try{
    imageHosts.add(host);host.append(root);root.addEventListener('pointerenter',enter);root.addEventListener('pointerleave',leave);root.addEventListener('pointercancel',leave);root.addEventListener('click',click);load();
  }catch(error){root.remove();imageHosts.delete(host);throw error;}
  return {
    element:root,getSnapshot:()=>Object.freeze({pinned,hovered,fallback:!source||failed}),setPinned,
    update(next){if(disposed)return;const previous=source,previousInput=options.src;options={...options,...next};source=resolveImageSource(options.src);
      if(previousInput!==options.src){pinned=false;failed=false;}
      if(Object.hasOwn(next,'pinned'))pinned=!!next.pinned;
      if(previous!==source||previousInput!==options.src)load();else render();
    },
    focus(opts){if(!disposed)root.focus(opts);},
    destroy(){if(disposed)return;disposed=true;revision++;root.removeEventListener('pointerenter',enter);root.removeEventListener('pointerleave',leave);root.removeEventListener('pointercancel',leave);root.removeEventListener('click',click);root.remove();images=[];imageHosts.delete(host);},
  };
}
export interface NativeExpandingGalleryOptions extends ExpandingGalleryProps {
  controlled?:boolean|undefined;
  onChange?:((id:string)=>void)|undefined;
}
export interface ExpandingGalleryBinding {
  readonly element:HTMLDivElement;
  getSnapshot():Readonly<{expanded:string|undefined}>;
  setValue(id:string|undefined):void;
  update(options:Partial<NativeExpandingGalleryOptions>):void;
  focus(options?:FocusOptions):void;
  destroy():void;
}
interface PanelView {
  node:HTMLButtonElement;caption:HTMLSpanElement;title:HTMLSpanElement;detail:HTMLSpanElement;description:HTMLSpanElement;
  item:ExpandingGalleryItem;source:string|undefined;photo:HTMLImageElement|undefined;
}
export function mountExpandingGallery(host:HTMLElement,initial:NativeExpandingGalleryOptions):ExpandingGalleryBinding{
  requireHost(host,galleryHosts);validateGalleryItems(initial.items);
  const document=host.ownerDocument,view=document.defaultView!;
  let options={...initial},value=initial.modelValue??initial.defaultValue,disposed=false;
  const root=el(document,'div','palm-ui-expanding-gallery'),viewport=el(document,'div','palm-ui-expanding-gallery__viewport'),group=el(document,'div','palm-ui-expanding-gallery__panels');
  root.tabIndex=-1;group.setAttribute('role','group');viewport.append(group);root.append(viewport);
  const rows=new Map<string,PanelView>(),nodes=new WeakMap<Element,PanelView>(),failed=new Set<string>();
  let restoring:HTMLButtonElement|undefined;
  function makePanel(item:ExpandingGalleryItem):PanelView {
    const node=el(document,'button','palm-ui-expanding-gallery__panel'),caption=el(document,'span','palm-ui-expanding-gallery__caption'),title=el(document,'span','palm-ui-expanding-gallery__title'),detail=el(document,'span','palm-ui-expanding-gallery__detail'),description=el(document,'span','palm-ui-expanding-gallery__description');
    node.type='button';description.id=id(host);detail.append(description);caption.append(title);node.append(caption);
    const row={node,caption,title,detail,description,item,source:undefined,photo:undefined};nodes.set(node,row);return row;
  }
  const expanded=()=>expandedGalleryId(options.items,value);
  function render(){
    const active=expanded(),focus=activeElement(root),owned=!!focus&&root.contains(focus),old=focus?nodes.get(focus)?.item.id:undefined;
    root.dataset.orientation=options.orientation??'horizontal';flag(root,'data-static',options.animate===false);
    group.setAttribute('aria-label',options.label??'Expandable panels');group.style.setProperty('--palm-ui-expanding-gallery-count',String(options.items.length));
    const liveSources=new Set(options.items.map(item=>resolveImageSource(item.image)).filter((source):source is string=>source!==undefined));
    for(const source of failed)if(!liveSources.has(source))failed.delete(source);
    const keep=new Set<string>();
    for(const [index,item] of options.items.entries()){
      keep.add(item.id);let row=rows.get(item.id);if(!row){row=makePanel(item);rows.set(item.id,row);}
      row.item=item;const source=resolveImageSource(item.image),selected=item.id===active;
      row.node.setAttribute('aria-label',item.title);row.node.setAttribute('aria-pressed',String(selected));
      if(selected&&item.description)row.node.setAttribute('aria-describedby',row.description.id);else row.node.removeAttribute('aria-describedby');
      text(row.title,item.title);text(row.description,item.description??'');flag(row.detail,'aria-hidden',!selected);
      if(item.description){if(row.detail.parentNode!==row.caption)row.caption.append(row.detail);}else row.detail.remove();
      if(row.source!==source||!source||failed.has(source)){row.photo?.remove();row.photo=undefined;row.source=source;}
      if(source&&!failed.has(source)&&!row.photo){
        const owner=row;
        row.photo=image(document,'palm-ui-expanding-gallery__image',source,item.imagePosition,node=>{
          if(disposed||owner.photo!==node||owner.source!==source||rows.get(owner.item.id)!==owner)return;
          failed.add(source);render();
        });
        row.node.prepend(row.photo);
      }
      if(row.photo)style(row.photo,'object-position',item.imagePosition);
      const before=group.children[index]??null;if(before!==row.node)group.insertBefore(row.node,before);
    }
    for(const [key,row] of rows)if(!keep.has(key)){row.node.remove();rows.delete(key);}
    if(options.items.length){if(root.parentNode!==host)host.append(root);}else root.remove();
    if(owned && focusIsLost(root)){
      const target=old!==undefined?rows.get(old)?.node:undefined;
      restoring=target??(active===undefined?undefined:rows.get(active)?.node);
      try { restoring?.focus({preventScroll:true}); }
      finally { restoring=undefined; }
    }
  }
  function setValue(next:string|undefined){if(!disposed){value=next;render();}}
  function activate(row:PanelView){
    if(disposed||rows.get(row.item.id)!==row||row.item.id===expanded())return;
    if(!(options.controlled??options.modelValue!==undefined))setValue(row.item.id);
    options.onChange?.(row.item.id);
  }
  function rowFor(event:Event){const target=event.target;return target instanceof view.Element?nodes.get(target.closest('.palm-ui-expanding-gallery__panel')??target):undefined;}
  function hover(event:PointerEvent){const row=rowFor(event);if(row&&imagePreviewPointer(event)&&(!event.relatedTarget||!(event.relatedTarget instanceof view.Node)||!row.node.contains(event.relatedTarget)))activate(row);}
  function focusIn(event:FocusEvent){const row=rowFor(event);if(row&&row.node!==restoring)activate(row);}
  function click(event:MouseEvent){const row=rowFor(event);if(row&&!event.defaultPrevented)activate(row);}
  function keydown(event:KeyboardEvent){
    if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
    const row=rowFor(event);if(!row)return;
    const next=galleryFocusIndex(event.key,options.items.findIndex(item=>item.id===row.item.id),options.items.length,view.getComputedStyle(group));
    if(next===undefined)return;event.preventDefault();const item=options.items[next];if(item)rows.get(item.id)?.node.focus();
  }
  function destroy(){if(disposed)return;disposed=true;group.removeEventListener('pointerover',hover);group.removeEventListener('focusin',focusIn);group.removeEventListener('click',click);group.removeEventListener('keydown',keydown);root.remove();rows.clear();failed.clear();galleryHosts.delete(host);}
  try{galleryHosts.add(host);group.addEventListener('pointerover',hover);group.addEventListener('focusin',focusIn);group.addEventListener('click',click);group.addEventListener('keydown',keydown);render();}catch(error){destroy();throw error;}
  return {
    element:root,getSnapshot:()=>Object.freeze({expanded:expanded()}),setValue,
    update(next){if(disposed)return;const candidate={...options,...next};validateGalleryItems(candidate.items);options=candidate;
      if(Object.hasOwn(next,'modelValue'))value=next.modelValue??value;render();},
    focus(opts){if(disposed)return;const key=expanded();if(key!==undefined)rows.get(key)?.node.focus(opts);},
    destroy,
  };
}
