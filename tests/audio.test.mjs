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
