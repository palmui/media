import assert from 'node:assert/strict'
import test from 'node:test'
import { mountPalmAudioPlayer } from '../dist/audio.js'

function holder(initial = []) {
  const classes = new Set(initial)
  return { classList: { contains: value => classes.has(value), add: value => classes.add(value), remove: value => classes.delete(value) }, classes }
}

test('mount preserves player ownership, delegates options and tears down the view once', () => {
  const target = holder(), player = { destroy() { assert.fail('caller owns player') } }
  const options = Object.freeze({ layout: 'playlist' })
  let destroyed = 0
  const view = { destroy() { destroyed++ } }
  const mount = (node, source, config) => {
    assert.equal(node, target)
    assert.equal(source, player)
    assert.equal(config, options)
    assert.ok(target.classes.has('palm-ui-audio-player'))
    return view
  }
  const binding = mountPalmAudioPlayer(target, player, mount, options)
  assert.equal(binding.view, view)
  assert.throws(() => mountPalmAudioPlayer(target, player, mount, options), /already mounted/)
  binding.destroy(); binding.destroy()
  assert.equal(destroyed, 1)
  assert.equal(target.classes.size, 0)
  mountPalmAudioPlayer(target, player, mount, options).destroy()
  assert.equal(destroyed, 2)
})
test('failed mount and throwing cleanup release holder; preserve preexisting theme class', () => {
  const target = holder(['palm-ui-audio-player'])
  assert.throws(() => mountPalmAudioPlayer(target, {}, () => { throw Error('mount') }, {}), /mount/)
  const binding = mountPalmAudioPlayer(target, {}, () => ({ destroy() { throw Error('cleanup') } }), {})
  assert.throws(() => binding.destroy(), /cleanup/)
  assert.ok(target.classes.has('palm-ui-audio-player'))
  mountPalmAudioPlayer(target, {}, () => ({ destroy() {} }), {}).destroy()
})

test('mount failure releases only the class added by Palm and allows a new view on the same holder',()=>{
 const target=holder(['caller-class']),player=Object.freeze({}),options=Object.freeze({layout:'compact'}),failure=new Error('mount failed'),calls=[]
 assert.throws(()=>mountPalmAudioPlayer(target,player,(node,source,config)=>{
  calls.push([node,source,config,[...node.classes]])
  throw failure
 },options),error=>error===failure)
 assert.deepEqual(calls,[[target,player,options,['caller-class','palm-ui-audio-player']]])
 assert.deepEqual([...target.classes],['caller-class'])
 const view={destroy(){calls.push('destroy')}}
 const binding=mountPalmAudioPlayer(target,player,()=>view,options)
 assert.equal(binding.view,view)
 binding.destroy();binding.destroy()
 assert.equal(calls.at(-1),'destroy');assert.equal(calls.length,2)
 assert.deepEqual([...target.classes],['caller-class'])
})
test('independent holders sharing one player keep their theme class and cleanup ownership independent',()=>{
 const first=holder(['first']),second=holder(['palm-ui-audio-player','second']),player={},calls=[]
 const mount=(node,source,options)=>{
  assert.equal(source,player);calls.push(['mount',options.layout])
  return {destroy(){calls.push(['destroy',options.layout])}}
 }
 const a=mountPalmAudioPlayer(first,player,mount,{layout:'standard'})
 const b=mountPalmAudioPlayer(second,player,mount,{layout:'compact'})
 a.destroy();a.destroy()
 assert.deepEqual([...first.classes],['first'])
 assert.deepEqual([...second.classes],['palm-ui-audio-player','second'])
 assert.deepEqual(calls,[['mount','standard'],['mount','compact'],['destroy','standard']])
 let duplicateMounts=0
 assert.throws(()=>mountPalmAudioPlayer(second,player,()=>{duplicateMounts++;return {destroy(){}}},{}),/already mounted/)
 assert.equal(duplicateMounts,0)
 b.destroy();b.destroy()
 assert.deepEqual(calls,[['mount','standard'],['mount','compact'],['destroy','standard'],['destroy','compact']])
 assert.deepEqual([...second.classes],['palm-ui-audio-player','second'])
})
test('throwing view cleanup is terminal and does not affect a replacement binding',()=>{
 const target=holder(),failure=new Error('cleanup failed'),calls=[]
 const first=mountPalmAudioPlayer(target,{},()=>({destroy(){calls.push('first');throw failure}}),{})
 assert.throws(()=>first.destroy(),error=>error===failure)
 assert.deepEqual([...target.classes],[])
 const second=mountPalmAudioPlayer(target,{},()=>({destroy(){calls.push('second')}}),{})
 first.destroy()
 assert.deepEqual(calls,['first'])
 assert.deepEqual([...target.classes],['palm-ui-audio-player'])
 second.destroy();second.destroy()
 assert.deepEqual(calls,['first','second']);assert.deepEqual([...target.classes],[])
})
