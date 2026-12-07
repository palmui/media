import { test } from 'node:test'
import assert from 'node:assert/strict'
import { videoCardPresentation } from '../dist/index.js'

test('card presentation normalizes aliases, derives video metadata and keeps invalid sources non-interactive', () => {
  const valid = videoCardPresentation({title:'  Title ',src:'https://youtu.be/jNQXAC9IVRw',variant:'outline',duration:'PT1M2S'})
  assert.equal(valid.title,'Title')
  assert.equal(valid.variant,'feature')
  assert.equal(valid.tag,'div')
  assert.equal(valid.duration,'1:02')
  assert.equal(valid.source.provider,'youtube')
  assert.equal(valid.thumbnail,'https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg')
  assert.equal(videoCardPresentation({title:'',variant:'editorial'}).variant,'poster')
  const invalid=videoCardPresentation({title:'Invalid',src:'javascript:alert(1)'})
  assert.equal(invalid.hasSource,true)
  assert.equal(invalid.source,undefined)
  assert.equal(invalid.tag,'div')
})

test('card navigation supports relative, HTTP and ordinary communication links without executable URLs', () => {
  for(const href of ['/article','#video','https://example.org','mailto:hello@example.org','tel:+123']) {
    assert.equal(videoCardPresentation({title:'Card',href}).tag,'a')
  }
  for(const href of ['javascript:alert(1)','\njava\tscript:alert(1)','data:text/html,test','file:///etc/passwd','']) {
    assert.equal(videoCardPresentation({title:'Card',href}).tag,'button')
  }
})
