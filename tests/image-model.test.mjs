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
