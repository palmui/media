import { localActiveElement, focusIsLost } from './focus.js'
import { mediaGlyph } from './glyphs.js'
import { mountVideoPlayer, type VideoPlayerBinding } from './player.js'
import { formatVideoDuration, resolveVideoSource } from './source.js'
import type { VideoEmbedProps, VideoEmbedProvider } from './types.js'

export interface VideoEmbedOptions extends VideoEmbedProps {
  active?: boolean
  onActiveChange?: (active: boolean) => void
  /** Return false to delegate user activation to an external playback surface. */
  onRequestPlay?: (event: { provider: VideoEmbedProvider; src: string }) => boolean | void
  onPlay?: (event: { provider: VideoEmbedProvider; src: string }) => void
}
export interface VideoEmbedBinding {
  readonly element: HTMLElement
  readonly active: boolean
  setActive(active: boolean): void
  /** Full replacement of options; external updates never emit user events. */
  update(options: VideoEmbedOptions): void
  destroy(): void
}

const prefix = 'palm-ui-video-embed'
/** Render the original VideoEmbed presentation and load playback only when activated. */
export function mountVideoEmbed(host: HTMLElement, initial: VideoEmbedOptions): VideoEmbedBinding {
  const document = host.ownerDocument
  function node<K extends keyof HTMLElementTagNameMap>(tag: K, suffix: string): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag)
    element.className = prefix + suffix
    return element
  }
  const figure = node('figure', '')
  const frame = node('div', '__frame')
  const caption = node('figcaption', '__title')
  figure.append(frame)
  host.append(figure)
  let options = initial
  let source = resolveVideoSource(options.src, options.provider)
  let active = false
  let sourceRevision = 0
  let playbackRevision = 0
  let pending = false
  let destroyed = false
  let unavailable = false
  let player: VideoPlayerBinding | undefined
  let playback: HTMLDivElement | undefined
  let trigger: HTMLButtonElement | undefined
  let face: HTMLSpanElement | undefined
  let glyphPending: boolean | undefined
  let poster: HTMLImageElement | undefined
  let posterUrl: string | undefined
  let posterFailed = false
  let duration: HTMLSpanElement | undefined
  let status: HTMLElement | undefined
  const leaving = new Set<HTMLElement>()
  const title = () => options.title?.trim() || 'Video'
  const cover = () => !active || pending
  const focusInsidePlayer = () => Boolean(playback?.contains(localActiveElement(host)))
  const removeLeaving = () => {
    for (const element of leaving) {
      for (const animation of element.getAnimations()) animation.cancel()
      element.remove()
    }
    leaving.clear()
  }
  function retire(element: HTMLElement | undefined, animation: 'trigger' | 'poster') {
    if (!element) return
    element.inert = true
    element.classList.add(prefix + '-' + animation + '-leave-active')
    const animations = element.getAnimations()
    if (!animations.length) { element.remove(); return }
    leaving.add(element)
    void Promise.allSettled(animations.map(value => value.finished)).then(() => {
      leaving.delete(element)
      element.remove()
    })
  }
  function removeCover(animate: boolean) {
    // A retired cover is no longer an activation surface, even if a caller
    // retained the node or an exit animation keeps it attached temporarily.
    trigger?.removeEventListener('click', activate)
    if (animate) { retire(trigger, 'trigger'); retire(poster, 'poster') }
    else { trigger?.remove(); poster?.remove() }
    trigger = undefined
    face = undefined
    glyphPending = undefined
    poster = undefined
    duration?.remove()
    duration = undefined
  }
  function syncPresentation() {
    figure.dataset.ratio = options.ratio ?? '16:9'
    if (source) figure.dataset.provider = source.provider
    else delete figure.dataset.provider
    figure.toggleAttribute('data-loading', pending)
    const text = options.title?.trim()
    if (options.showTitle && text) {
      caption.textContent = text
      figure.append(caption)
    } else caption.remove()
    const nextPoster = options.poster?.trim() || source?.poster
    if (nextPoster !== posterUrl) {
      posterUrl = nextPoster
      posterFailed = false
      poster?.remove()
      poster = undefined
    }
    const show = Boolean(source && !unavailable && cover())
    if (show) {
      removeLeaving()
      if (posterUrl && !posterFailed && !poster) {
        const image = node('img', '__poster')
        image.alt = ''
        image.loading = 'lazy'
        image.decoding = 'async'
        image.addEventListener('error', () => {
          if (poster !== image) return
          posterFailed = true
          image.remove()
          poster = undefined
        }, { once: true })
        poster = image
        image.src = posterUrl
        frame.prepend(image)
      }
      if (!trigger) {
        trigger = node('button', '__play')
        trigger.type = 'button'
        face = node('span', '__play-face')
        face.setAttribute('aria-hidden', 'true')
        trigger.append(face)
        trigger.addEventListener('click', activate)
        frame.append(trigger)
      }
      if (glyphPending !== pending) {
        face?.replaceChildren(mediaGlyph(document, pending ? 'loader' : 'play', 36, pending ? prefix + '__spinner' : undefined))
        glyphPending = pending
      }
      if (pending) trigger.setAttribute('aria-disabled', 'true')
      else trigger.removeAttribute('aria-disabled')
      trigger.setAttribute('aria-label', pending ? options.labels?.loading ?? 'Loading video…' : options.labels?.play ?? 'Play video: ' + title())
      const formatted = formatVideoDuration(options.duration)
      if (formatted) {
        if (!duration) { duration = node('span', '__duration'); frame.append(duration) }
        duration.textContent = formatted
      } else { duration?.remove(); duration = undefined }
    } else removeCover(Boolean(active && !unavailable))
    const statusText = pending ? options.labels?.loading ?? 'Loading video…'
      : !source || unavailable ? options.labels?.unavailable ?? 'Video unavailable' : undefined
    if (statusText !== undefined) {
      const tag = pending ? 'span' : 'p'
      if (!status || status.localName !== tag) {
        status?.remove()
        status = pending ? node('span', '__sr-only') : node('p', '__status')
        status.setAttribute('role', 'status')
        frame.append(status)
      }
      status.textContent = statusText
    } else { status?.remove(); status = undefined }
  }
  function stopPlayer() {
    const previous = player
    player = undefined
    active = false
    pending = false
    previous?.destroy()
    playback?.remove()
    playback = undefined
    removeLeaving()
  }
  function setActive(value: boolean) {
    if (destroyed) return
    playbackRevision++
    if (!value || !source) {
      const restore = focusInsidePlayer()
      stopPlayer()
      unavailable = false
      syncPresentation()
      if (restore && focusIsLost(host)) trigger?.focus({ preventScroll: true })
      return
    }
    startPlayer()
  }
  function startPlayer(): VideoPlayerBinding | undefined {
    if (destroyed || !source || active) return
    unavailable = false
    active = true
    pending = (options.mode ?? 'native') !== 'native'
    const hadFocus = trigger !== undefined && localActiveElement(host) === trigger
    playback = node('div', '__playback')
    frame.prepend(playback)
    const binding = mountVideoPlayer(playback, {
      source, title: title(), mode: options.mode ?? 'native', ratio: options.ratio ?? '16:9',
    })
    player = binding
    if (!pending && hadFocus) binding.focus()
    // Focus transfer can synchronously stop, replace or destroy this player.
    if (destroyed || player !== binding) return
    syncPresentation()
    void binding.ready.then(result => {
      if (destroyed || player !== binding) return
      if (result === 'unavailable') {
        stopPlayer()
        unavailable = true
        syncPresentation()
        return
      }
      if (pending) {
        const transfer = trigger !== undefined && localActiveElement(host) === trigger
        pending = false
        if (transfer) binding.focus()
        if (destroyed || player !== binding) return
        syncPresentation()
      }
    })
    return binding
  }
  function activate(eventObject: MouseEvent) {
    if (eventObject.defaultPrevented || destroyed || eventObject.currentTarget !== trigger || !source || active) return
    const button = trigger
    const revision = sourceRevision
    button?.focus({ preventScroll: true })
    // Focus listeners may synchronously replace or destroy the playback surface.
    if (destroyed || active || !source || trigger !== button || revision !== sourceRevision) return
    const event = { provider: source.provider, src: options.src }
    const currentOptions = options
    if (currentOptions.onRequestPlay?.(event) === false || destroyed || options !== currentOptions || active) return
    const onActiveChange = options.onActiveChange
    const onPlay = options.onPlay
    const activated = startPlayer()
    if (destroyed || !active || !activated || player !== activated) return
    onActiveChange?.(true)
    if (!destroyed && active && player === activated) onPlay?.(event)
  }
  function update(next: VideoEmbedOptions) {
    if (destroyed) return
    const revision = ++playbackRevision
    const nextSource = resolveVideoSource(next.src, next.provider)
    const changed = nextSource?.src !== source?.src || nextSource?.provider !== source?.provider
      || (next.mode ?? 'native') !== (options.mode ?? 'native')
    const restore = changed && focusInsidePlayer()
    if (changed) {
      sourceRevision++
      stopPlayer()
      unavailable = false
    }
    options = next
    source = nextSource
    if (player) {
      player.setTitle(title())
      player.setRatio(options.ratio ?? '16:9')
    }
    syncPresentation()
    if (restore && focusIsLost(host)) trigger?.focus({ preventScroll: true })
    // A cover focus listener can issue a newer update or setActive synchronously.
    if (revision === playbackRevision && next.active !== undefined) setActive(next.active)
  }
  syncPresentation()
  if (initial.active) setActive(true)
  return {
    element: figure,
    get active() { return active },
    setActive,
    update,
    destroy() {
      if (destroyed) return
      destroyed = true
      try { stopPlayer() }
      finally { removeCover(false); figure.remove() }
    },
  }
}
