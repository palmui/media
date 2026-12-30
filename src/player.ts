import { createNativeVideoPlayer } from './native.js'
import { resolveVideoSource, type VideoSource } from './source.js'
import type { VideoEmbedMode, VideoEmbedRatio } from './types.js'
import type { EnhancedPlayer } from './enhanced-player.js'

export type VideoPlayerResult = 'native' | 'enhanced' | 'plyr' | 'disposed' | 'unavailable'
function plyrOptions(title: string, ratio: VideoEmbedRatio) {
  return {
    title, ratio, autoplay: true, autopause: false,
    controls: ['play-large', 'play', 'progress', 'current-time', 'mute', 'volume', 'captions', 'fullscreen'],
    youtube: { noCookie: true },
    vimeo: { referrerPolicy: 'strict-origin-when-cross-origin' },
  }
}

/** Legacy runtime boundary for consumers that explicitly supply a Plyr adapter. */
export interface PlyrRuntime {
  readonly Plyr: new (target: HTMLElement, config: ReturnType<typeof plyrOptions>) => {
    ratio?: string
    once(event: 'playing' | 'error' | 'ready', callback: () => void): void
    destroy(): void
  }
  readonly loadProviderSdk: typeof import('./provider-sdk.js').loadProviderSdk
}

export interface VideoPlayerOptions {
  readonly source: VideoSource
  readonly title: string
  readonly mode?: VideoEmbedMode
  readonly ratio?: VideoEmbedRatio
  /** @deprecated Injects a legacy runtime when mode is 'plyr'. */
  readonly loadPlyr?: () => Promise<PlyrRuntime>
  readonly startupTimeoutMs?: number
}
export interface VideoPlayerBinding {
  readonly element: HTMLElement
  readonly ready: Promise<VideoPlayerResult>
  setTitle(title: string): void
  setRatio(ratio: VideoEmbedRatio): void
  focus(): void
  destroy(): void
}

/** Own a dedicated player subtree. Never replace the caller's other children. */
export function mountVideoPlayer(host: HTMLElement, options: VideoPlayerOptions): VideoPlayerBinding {
  const source = resolveVideoSource(options.source.src, options.source.provider)
  if (!source || source.provider !== options.source.provider) throw new TypeError('Invalid video source')
  const document = host.ownerDocument
  const scope = document.createElement('div')
  scope.className = 'palm-ui-video-embed__player'
  scope.tabIndex = -1
  let title = options.title
  let ratio = options.ratio ?? '16:9'
  const mode = options.mode ?? 'native'
  const timeout = options.startupTimeoutMs ?? 8000
  if (!Number.isFinite(timeout) || timeout <= 0 || timeout > 2147483647) throw new RangeError('Invalid player startup timeout')
  scope.setAttribute('aria-label', title)
  scope.inert = mode !== 'native'
  host.append(scope)
  const abort = new AbortController()
  let player: InstanceType<PlyrRuntime['Plyr']> | undefined
  let enhanced: EnhancedPlayer | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  let result: VideoPlayerResult | undefined
  let resolve!: (value: VideoPlayerResult) => void
  const ready = new Promise<VideoPlayerResult>(done => { resolve = done })

  function settle(value: VideoPlayerResult) {
    if (result !== undefined) return
    result = value
    clearTimeout(timer)
    abort.abort()
    scope.inert = false
    resolve(value)
  }

  function clearPlayer() {
    // Capture before the third-party destroy call: it may replace DOM asynchronously.
    const videos = Array.from(scope.querySelectorAll('video'))
    const previous = player
    player = undefined
    enhanced?.destroy()
    enhanced = undefined
    try { previous?.destroy() }
    catch { /* The owned subtree is still released below. */ }
    for (const video of videos) {
      try {
        video.pause()
        video.removeAttribute('src')
        video.load()
      } catch { /* Detached or unavailable media implementations. */ }
    }
    scope.replaceChildren()
  }

  function applyTitle() {
    scope.setAttribute('aria-label', title)
    scope.querySelector('iframe')?.setAttribute('title', title)
    scope.querySelector('video')?.setAttribute('aria-label', title)
    enhanced?.setTitle(title)
  }
  function showNative() {
    if (disposed || result !== undefined) return
    clearPlayer()
    try {
      scope.append(createNativeVideoPlayer(document, source!, title))
      settle('native')
    } catch { settle('unavailable') }
  }

  async function startPlyr(loadPlyr: () => Promise<PlyrRuntime>) {
    try {
      // A caller-supplied runtime loader need not settle after teardown or
      // fallback. Retire this startup task when the binding has settled.
      const runtime = await Promise.race([
        loadPlyr(),
        ready.then(() => undefined),
      ])
      if (!runtime || disposed || result !== undefined) return
      const supported = source!.provider === 'file' || await runtime.loadProviderSdk(source!.provider, document, abort.signal)
      if (disposed || result !== undefined) return
      if (!supported) { showNative(); return }
      const target = source!.provider === 'file'
        ? createNativeVideoPlayer(document, source!, title)
        : document.createElement('div')
      if (source!.provider !== 'file') {
        const url = new URL(source!.src)
        target.dataset.plyrProvider = source!.provider
        target.dataset.plyrEmbedId = url.pathname.split('/').pop()!
        const hash = url.searchParams.get('h')
        if (hash) target.dataset.plyrEmbedHash = hash
      }
      scope.append(target)
      const config = plyrOptions(title, ratio)
      const instance = new runtime.Plyr(target, config)
      player = instance
      // Construction can synchronously re-enter the binding (including destroy).
      // A late instance must still be owned and released, exactly once.
      if (disposed || result !== undefined) { clearPlayer(); return }
      const current = () => !disposed && player === instance
      if (ratio !== config.ratio) instance.ratio = ratio
      if (!current()) return
      const reveal = () => { if (current()) { applyTitle(); settle('plyr') } }
      instance.once('playing', reveal)
      if (!current()) return
      instance.once('error', reveal)
      if (!current()) return
      instance.once('ready', () => { if (current()) applyTitle() })
    } catch {
      if (!disposed && result === undefined) showNative()
    }
  }

  async function startEnhanced() {
    try {
      const { prepareEnhancedPlayer } = await import('./enhanced-player.js')
      if (disposed || result !== undefined) return
      const mount = await prepareEnhancedPlayer(document, source!)
      if (disposed || result !== undefined) return
      if (!mount) { showNative(); return }
      const instance = mount(scope, title, ratio)
      enhanced = instance
      if (disposed || result !== undefined) { clearPlayer(); return }
      const played = await instance.ready
      if (disposed || result !== undefined || enhanced !== instance) return
      if (played) settle(mode === 'plyr' ? 'plyr' : 'enhanced')
      else showNative()
    } catch {
      if (!disposed && result === undefined) showNative()
    }
  }

  if (mode === 'native') showNative()
  else {
    timer = setTimeout(() => {
      if (player) settle('plyr')
      else if (enhanced?.available) settle(mode === 'plyr' ? 'plyr' : 'enhanced')
      else showNative()
    }, timeout)
    if (mode === 'plyr' && options.loadPlyr) void startPlyr(options.loadPlyr)
    else void startEnhanced()
  }

  return {
    element: scope,
    ready,
    setTitle(value) { if (!disposed) { title = value; applyTitle() } },
    setRatio(value) {
      if (disposed) return
      ratio = value
      if (player) player.ratio = value
      enhanced?.setRatio(value)
    },
    focus() {
      if (disposed || scope.inert) return
      if (enhanced?.focus()) return
      const target = scope.querySelector<HTMLElement>('.plyr__controls button[data-plyr="play"]')
        ?? scope.querySelector<HTMLElement>('iframe, video') ?? scope
      target.focus({ preventScroll: true })
    },
    destroy() {
      if (disposed) return
      disposed = true
      settle('disposed')
      abort.abort()
      try { clearPlayer() }
      finally { scope.remove() }
    },
  }
}
