import { registerVideoProvider } from './videojs-elements.mjs'
import { createNativeVideoPlayer } from './native.js'
import type { VideoSource } from './source.js'
import type { VideoEmbedRatio } from './types.js'

export interface EnhancedPlayer {
  readonly ready: Promise<boolean>
  readonly available: boolean
  setTitle(title: string): void
  setRatio(ratio: VideoEmbedRatio): void
  focus(): boolean
  destroy(): void
}

export async function prepareEnhancedPlayer(document: Document, source: VideoSource) {
  const registry = document.defaultView?.customElements
  if (!registry?.get('video-player') || !registry.get('video-neutral-skin')) return
  await registerVideoProvider(source.provider)
  const tag = source.provider === 'file' ? 'video' : `${source.provider}-video`
  if (tag !== 'video' && !registry.get(tag)) return

  return (host: HTMLElement, title: string, ratio: VideoEmbedRatio): EnhancedPlayer => {
    const player = document.createElement('video-player')
    const skin = document.createElement('video-neutral-skin')
    const media = source.provider === 'file'
      ? createNativeVideoPlayer(document, source, title)
      : document.createElement(tag)
    if (media instanceof document.defaultView!.HTMLVideoElement) media.controls = false
    else {
      media.setAttribute('autoplay', '')
      media.setAttribute('playsinline', '')
      const frame = media.shadowRoot?.querySelector('iframe')
      if (!frame) throw new Error('Enhanced player did not create its provider frame')
      frame.referrerPolicy = 'strict-origin-when-cross-origin'
      frame.title = title
      media.setAttribute('src', source.src)
    }

    let available = false
    let settle!: (played: boolean) => void
    const ready = new Promise<boolean>(resolve => { settle = resolve })
    const events = new AbortController()
    media.addEventListener('loadedmetadata', () => { available = true }, { signal: events.signal })
    media.addEventListener('playing', () => { available = true; settle(true) }, { signal: events.signal })
    media.addEventListener('error', () => settle(false), { signal: events.signal })

    function setTitle(value: string) {
      media.setAttribute('aria-label', value)
      media.shadowRoot?.querySelector('iframe')?.setAttribute('title', value)
    }
    function setRatio(value: VideoEmbedRatio) {
      skin.style.aspectRatio = value.replace(':', ' / ')
    }

    setRatio(ratio)
    player.append(skin)
    skin.append(media)
    host.append(player)
    setTitle(title)

    return {
      ready,
      get available() { return available },
      setTitle,
      setRatio,
      focus() {
        const play = skin.shadowRoot?.querySelectorAll('media-play-button')
        for (const control of play ?? []) {
          const button = control.shadowRoot?.querySelector('button') ?? (control as HTMLElement)
          if (!button.getClientRects().length) continue
          button.focus({ preventScroll: true })
          if (player.matches(':focus-within')) return true
        }
        return false
      },
      destroy() {
        events.abort()
        settle(false)
        player.remove()
      },
    }
  }
}
