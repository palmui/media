import { resolveVideoSource, type VideoSource } from './source.js'

export type NativeVideoElement = HTMLVideoElement | HTMLIFrameElement

export interface NativeVideoPlayerOptions {
  readonly source: VideoSource
  readonly title: string
  readonly focus?: boolean
}

export interface NativeVideoPlayerBinding {
  readonly element: NativeVideoElement
  setTitle(title: string): void
  focus(): void
  destroy(): void
}

/**
 * The caller supplies an already resolved source; validate again at the DOM boundary.
 * No document or external SDK is accessed until called.
 */
export function createNativeVideoPlayer(document: Document, source: VideoSource, title: string): NativeVideoElement {
  const resolved = resolveVideoSource(source.src, source.provider)
  if (!resolved || resolved.provider !== source.provider) throw new TypeError('Invalid video source')

  if (resolved.provider === 'file') {
    const video = document.createElement('video')
    video.controls = true
    video.autoplay = true
    video.playsInline = true
    video.preload = 'metadata'
    video.setAttribute('aria-label', title)
    video.src = resolved.src
    return video
  }

  const url = new URL(resolved.src)
  url.searchParams.set('autoplay', '1')
  const iframe = document.createElement('iframe')
  iframe.title = title
  iframe.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture'
  iframe.allowFullscreen = true
  iframe.referrerPolicy = 'strict-origin-when-cross-origin'
  iframe.src = url.href
  return iframe
}

/** Own only the player appended by this binding; never replace the caller's markup. */
export function mountNativeVideoPlayer(host: HTMLElement, options: NativeVideoPlayerOptions): NativeVideoPlayerBinding {
  const element = createNativeVideoPlayer(host.ownerDocument, options.source, options.title)
  let destroyed = false
  host.append(element)
  const focus = () => { if (!destroyed) element.focus({ preventScroll: true }) }
  const setTitle = (title: string) => {
    if (destroyed) return
    if (element.tagName === 'VIDEO') element.setAttribute('aria-label', title)
    else element.title = title
  }
  const destroy = () => {
    if (destroyed) return
    destroyed = true
    try {
      if (element.tagName === 'VIDEO') {
        const video = element as HTMLVideoElement
        video.pause()
        video.removeAttribute('src')
        video.load()
      }
    } finally {
      element.remove()
    }
  }
  if (options.focus) focus()
  return { element, focus, setTitle, destroy }
}
