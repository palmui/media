import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveVideoSource, formatVideoDuration, activeVideoItem, videoPlaylistRows, videoPlaylistCountLabel, normalizeVideoCardVariant, createNativeVideoPlayer, mountNativeVideoPlayer } from '../dist/index.js'

const youtubeId = 'jNQXAC9IVRw'
const youtubeSource = {
  provider: 'youtube',
  src: 'https://www.youtube-nocookie.com/embed/' + youtubeId,
  poster: 'https://i.ytimg.com/vi/' + youtubeId + '/hqdefault.jpg',
}

for (const input of [
  'https://youtu.be/' + youtubeId,
  'https://www.youtube.com/watch?v=' + youtubeId + '&t=10',
  'https://m.youtube.com/shorts/' + youtubeId,
  'https://www.youtube.com/live/' + youtubeId,
  youtubeSource.src,
]) {
  test('YouTube canonicalization: ' + input, () => assert.deepEqual(resolveVideoSource(input), youtubeSource))
}

test('explicit provider identifiers', () => {
  assert.deepEqual(resolveVideoSource(youtubeId, 'youtube'), youtubeSource)
  assert.deepEqual(resolveVideoSource('12345', 'vimeo'), { provider: 'vimeo', src: 'https://player.vimeo.com/video/12345' })
  assert.equal(resolveVideoSource(youtubeId), undefined)
})
test('Vimeo private hash is preserved', () => {
  const expected = { provider: 'vimeo', src: 'https://player.vimeo.com/video/12345?h=abc123' }
  assert.deepEqual(resolveVideoSource('https://vimeo.com/12345/abc123'), expected)
  assert.deepEqual(resolveVideoSource(expected.src), expected)
})
test('native relative, explicit and blob file sources', () => {
  assert.deepEqual(resolveVideoSource('/preview.webm?t=1'), { provider: 'file', src: '/preview.webm?t=1' })
  assert.deepEqual(resolveVideoSource('/api/video/42', 'file'), { provider: 'file', src: '/api/video/42' })
  assert.deepEqual(resolveVideoSource('blob:https://example.org/123', 'file'), { provider: 'file', src: 'blob:https://example.org/123' })
  assert.equal(resolveVideoSource('blob:https://example.org/123'), undefined)
})
for (const input of ['', 'https://youtube.com.example.org/watch?v=' + youtubeId, 'https://evil@youtube.com/watch?v=' + youtubeId, 'javascript:alert(1)', 'data:video/mp4,abc', 'https://vimeo.com/invalid', 'https://youtu.be/short']) {
  test('reject invalid source: ' + input, () => assert.equal(resolveVideoSource(input), undefined))
}
test('explicit provider rejects unsafe schemes and mismatches', () => {
  assert.equal(resolveVideoSource('javascript:alert(1)', 'file'), undefined)
  assert.equal(resolveVideoSource('https://youtu.be/' + youtubeId, 'vimeo'), undefined)
  assert.equal(resolveVideoSource('https://vimeo.com/12345/bad-hash'), undefined)
})
test('duration formatting keeps existing semantics', () => {
  for (const [value, expected] of [[0,'0:00'],[59.9,'0:59'],[60,'1:00'],[3600,'1:00:00'],['PT1H2M3.9S','1:02:03'],['pt0s','0:00'],[undefined,undefined],[-1,undefined],[NaN,undefined],[Infinity,undefined],['PT',undefined],['P1D',undefined],['10:00',undefined]]) {
    assert.equal(formatVideoDuration(value), expected)
  }
})
const items = [
  { id: 'a', title: 'A', src: youtubeSource.src, duration: 'PT19S' },
  { id: 'b', title: 'B', src: '/b.mp4', poster: '/poster.jpg', thumbnail: '/thumb.jpg' },
  { id: 'c', title: 'C', src: '/c.mp4', poster: '/c.jpg' },
]
test('playlist selection fallback and empty state', () => {
  assert.equal(activeVideoItem(items, 'b'), items[1])
  assert.equal(activeVideoItem(items, 'missing'), items[0])
  assert.equal(activeVideoItem([], 'a'), undefined)
})
test('playlist rows preserve input and thumbnail precedence', () => {
  const snapshot = structuredClone(items)
  const rows = videoPlaylistRows(items)
  assert.deepEqual(rows.map(row => [row.thumbnail, row.duration]), [[youtubeSource.poster,'0:19'],['/thumb.jpg',undefined],['/c.jpg',undefined]])
  assert.equal(rows[0].item, items[0])
  assert.deepEqual(items, snapshot)
})
test('count localization and card aliases', () => {
  assert.equal(videoPlaylistCountLabel(1), '1 video')
  assert.equal(videoPlaylistCountLabel(0), '0 videos')
  assert.equal(videoPlaylistCountLabel(3, count => String(count) + '!'), '3!')
  assert.equal(normalizeVideoCardVariant(), 'default')
  assert.equal(normalizeVideoCardVariant('outline'), 'feature')
  assert.equal(normalizeVideoCardVariant('editorial'), 'poster')
  for (const variant of ['default','feature','filled','overlay','poster','publication','embed']) assert.equal(normalizeVideoCardVariant(variant),variant)
})
function fakeHost() {
  const children = [{ unrelated: true }]
  const events = []
  const document = { createElement(name) {
    const attributes = new Map()
    return {
      tagName: name.toUpperCase(), attributes,
      setAttribute(key, value) { attributes.set(key,value) },
      removeAttribute(key) { attributes.delete(key); if (key === 'src') delete this.src; events.push('remove:' + key) },
      focus(options) { events.push(['focus', options]) },
      pause() { events.push('pause') },
      load() { events.push('load') },
      remove() { const i = children.indexOf(this); if (i !== -1) children.splice(i,1); events.push('remove') },
    }
  }}
  return { host: { ownerDocument: document, append(element) { children.push(element) } }, children, events, document }
}
test('native provider iframe retains privacy host, hash and autoplay', () => {
  const { document } = fakeHost()
  const iframe = createNativeVideoPlayer(document, youtubeSource, 'Example')
  assert.equal(iframe.tagName, 'IFRAME')
  assert.equal(iframe.title, 'Example')
  assert.equal(iframe.src, youtubeSource.src + '?autoplay=1')
  assert.equal(iframe.referrerPolicy, 'strict-origin-when-cross-origin')
  assert.equal(iframe.allowFullscreen, true)
  const vimeo = createNativeVideoPlayer(document, {provider:'vimeo',src:'https://player.vimeo.com/video/123?h=abc'}, 'Vimeo')
  assert.equal(vimeo.src, 'https://player.vimeo.com/video/123?h=abc&autoplay=1')
  assert.throws(() => createNativeVideoPlayer(document, {provider:'youtube',src:'https://evil.example/123'}, 'Invalid'), TypeError)
  assert.throws(() => createNativeVideoPlayer(document, {provider:'file',src:'javascript:alert(1)'}, 'Invalid'), TypeError)
})
test('native file binding owns only its element and releases playback once', () => {
  const { host, children, events } = fakeHost()
  const binding = mountNativeVideoPlayer(host, { source: {provider:'file',src:'/preview.mp4'}, title:'Preview',focus:true })
  const {element} = binding
  assert.equal(element.tagName,'VIDEO')
  assert.equal(element.controls,true)
  assert.equal(element.playsInline,true)
  assert.equal(element.autoplay,true)
  assert.equal(element.preload,'metadata')
  assert.equal(element.attributes.get('aria-label'),'Preview')
  assert.equal(children.length,2)
  binding.setTitle('Updated')
  assert.equal(element.attributes.get('aria-label'),'Updated')
  binding.destroy()
  binding.destroy()
  binding.focus()
  binding.setTitle('Ignored')
  assert.equal(element.attributes.get('aria-label'),'Updated')
  assert.deepEqual(children,[{unrelated:true}])
  assert.deepEqual(events,[['focus',{preventScroll:true}],'pause','remove:src','load','remove'])
})
test('iframe teardown leaves caller markup and late operations do nothing', () => {
  const {host,children,events} = fakeHost()
  const binding = mountNativeVideoPlayer(host,{source:youtubeSource,title:'Before'})
  binding.setTitle('After')
  assert.equal(binding.element.title,'After')
  binding.destroy()
  binding.destroy()
  binding.focus()
  assert.deepEqual(children,[{unrelated:true}])
  assert.deepEqual(events,['remove'])
})
