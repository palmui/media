/** Image panel contracts shared by Vue and native renderers. */
export interface ImageColorRevealProps {
  src:string;
  title?:string|undefined;
  subtitle?:string|undefined;
  label?:string|undefined;
  position?:string|undefined;
  aspectRatio?:string|undefined;
  animate?:boolean|undefined;
}
export type ExpandingGalleryOrientation='horizontal'|'vertical';
export interface ExpandingGalleryItem {
  id:string;
  title:string;
  description?:string|undefined;
  image?:string|undefined;
  imagePosition?:string|undefined;
}
export interface ExpandingGalleryProps {
  items:readonly ExpandingGalleryItem[];
  modelValue?:string|undefined;
  defaultValue?:string|undefined;
  orientation?:ExpandingGalleryOrientation|undefined;
  label?:string|undefined;
  animate?:boolean|undefined;
}
export function imageRevealLabel(options:Pick<ImageColorRevealProps,'label'|'title'|'subtitle'>):string {
  return options.label||[options.title,options.subtitle].filter(Boolean).join(' ')||'Reveal image color';
}
export function imagePreviewPointer(pointer:Pick<PointerEvent,'pointerType'|'buttons'>):boolean {
  return pointer.pointerType==='mouse'||pointer.pointerType==='pen'&&pointer.buttons===0;
}
/** Preserve relative paths, data-image URLs and blob URLs; reject executable and other schemes. */
export function resolveImageSource(source:string|undefined):string|undefined {
  const value=source?.trim();if(!value)return;
  try {
    const url=new URL(value,'https://image.invalid');
    if(url.protocol==='data:')return /^data:image\/[a-z0-9.+-]+(?:[;,])/i.test(value)?value:undefined;
    if(url.protocol==='blob:')return value;
    if((url.protocol==='http:'||url.protocol==='https:')&&!url.username&&!url.password)return value;
  }catch{/* Invalid source. */}
}
export function validateGalleryItems(items:readonly ExpandingGalleryItem[]):void {
  const ids=new Set<string>();for(const item of items){if(typeof item.id!=='string'||ids.has(item.id))throw new TypeError('Invalid or duplicate gallery item ID: '+String(item.id));ids.add(item.id);}
}
export function expandedGalleryId(items:readonly ExpandingGalleryItem[],value:string|undefined):string|undefined {
  return items.find(item=>item.id===value)?.id??items[0]?.id;
}
export function galleryFocusIndex(key:string,index:number,count:number,layout?:{direction:string;flexDirection:string}):number|undefined {
  if(!Number.isInteger(index)||index<0||index>=count||!Number.isInteger(count)||count<=0)return;
  // Narrow horizontal galleries stack vertically via a container query.
  const reverse=layout?.flexDirection==='row' && layout.direction==='rtl';
  switch(key){
    case 'ArrowRight':return (index+(reverse?count-1:1))%count;
    case 'ArrowLeft':return (index+(reverse?1:count-1))%count;
    case 'ArrowDown':return (index+1)%count;
    case 'ArrowUp':return (index+count-1)%count;
    case 'Home':return 0;
    case 'End':return count-1;
  }
}
