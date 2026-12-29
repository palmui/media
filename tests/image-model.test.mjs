import test from 'node:test';
import assert from 'node:assert/strict';
import {imagePreviewPointer,imageRevealLabel,resolveImageSource,expandedGalleryId,galleryFocusIndex,validateGalleryItems} from '../dist/index.js';
test('image labels, hover modality and permitted URL schemes',()=>{
 assert.equal(imageRevealLabel({title:'One',subtitle:'Two'}),'One Two');
 assert.equal(imagePreviewPointer({pointerType:'pen',buttons:0}),true);assert.equal(imagePreviewPointer({pointerType:'pen',buttons:1}),false);assert.equal(imagePreviewPointer({pointerType:'touch',buttons:0}),false);
 for(const src of ['/image.png','https://example.com/image.jpg','data:image/png;base64,abc','blob:https://example.com/id'])assert.equal(resolveImageSource(src),src);
 for(const src of ['javascript:alert(1)','data:text/html,hi','https://u:p@example.com/image.jpg','file:///tmp/image.png'])assert.equal(resolveImageSource(src),undefined);
});
test('gallery fallback selection, unique IDs and keyboard bounds',()=>{
 const items=[{id:'a',title:'A'},{id:'b',title:'B'}];
 assert.equal(expandedGalleryId(items,'missing'),'a');assert.equal(expandedGalleryId(items,'b'),'b');assert.equal(expandedGalleryId([],undefined),undefined);
 assert.throws(()=>validateGalleryItems([items[0],items[0]]),/duplicate/);
 assert.equal(galleryFocusIndex('ArrowLeft',0,2),1);assert.equal(galleryFocusIndex('ArrowDown',1,2),0);assert.equal(galleryFocusIndex('End',0,2),1);assert.equal(galleryFocusIndex('Enter',0,2),undefined);
});

test('gallery keyboard navigation wraps at either end and distinguishes interior positions',()=>{
 for(const [key,expected] of [
  ['ArrowRight',[1,2,3,0]],['ArrowDown',[1,2,3,0]],
  ['ArrowLeft',[3,0,1,2]],['ArrowUp',[3,0,1,2]],['Home',[0,0,0,0]],['End',[3,3,3,3]],
 ])assert.deepEqual([0,1,2,3].map(index=>galleryFocusIndex(key,index,4)),expected,key);
 for(const key of ['Home','End','ArrowRight','ArrowLeft','ArrowUp','ArrowDown']){
  assert.equal(galleryFocusIndex(key,0,1),0);
  for(const index of [-1,4,0.5,NaN,Infinity])assert.equal(galleryFocusIndex(key,index,4),undefined);
  for(const count of [0,-1,.5,NaN,Infinity])assert.equal(galleryFocusIndex(key,0,count),undefined);
 }
 for(const key of ['Escape','Tab','Space','Enter'])assert.equal(galleryFocusIndex(key,1,4),undefined);
});
test('image labels, pointer modality and gallery identity retain their independent contracts',()=>{
 assert.equal(imageRevealLabel({label:'Override',title:'Title',subtitle:'Subtitle'}),'Override');
 assert.equal(imageRevealLabel({title:'Title'}),'Title');
 assert.equal(imageRevealLabel({subtitle:'Subtitle'}),'Subtitle');
 assert.equal(imageRevealLabel({label:''}),'Reveal image color');
 for(const buttons of [0,1,2,3]){
  assert.equal(imagePreviewPointer({pointerType:'mouse',buttons}),true);
  assert.equal(imagePreviewPointer({pointerType:'pen',buttons}),buttons===0);
  assert.equal(imagePreviewPointer({pointerType:'touch',buttons}),false);
  assert.equal(imagePreviewPointer({pointerType:'',buttons}),false);
 }
 const items=Object.freeze([Object.freeze({id:'',title:'Empty identifier'}),Object.freeze({id:'a',title:'A'}),Object.freeze({id:'b',title:'B'})]);
 assert.doesNotThrow(()=>validateGalleryItems(items));
 assert.equal(expandedGalleryId(items,''),'');assert.equal(expandedGalleryId(items,'b'),'b');assert.equal(expandedGalleryId(items,'missing'),'');
 assert.throws(()=>validateGalleryItems([items[0],items[0]]),/duplicate gallery item ID/);
 assert.throws(()=>validateGalleryItems([{id:1,title:'Invalid'}]),TypeError);
});

test('only horizontal RTL rows reverse the physical direction of the arrow keys', () => {
  for (const direction of ['ltr', 'rtl']) {
    for (const flexDirection of ['row', 'column']) {
      const layout = { direction, flexDirection };
      const move = key => galleryFocusIndex(key, 0, 3, layout);
      const reversed = direction === 'rtl' && flexDirection === 'row';
      assert.equal(move('ArrowRight'), reversed ? 2 : 1);
      assert.equal(move('ArrowLeft'), reversed ? 1 : 2);
      assert.equal(move('ArrowUp'), 2);
      assert.equal(move('ArrowDown'), 1);
    }
  }
});
