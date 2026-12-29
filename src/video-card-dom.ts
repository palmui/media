import { localActiveElement, localIdExists, focusIsLost } from './focus.js'
import { mountDialog, type DialogBinding } from '@palmui/modal'
import { mountVideoEmbed, type VideoEmbedBinding, type VideoEmbedOptions } from './embed.js'
import { mediaGlyph } from './glyphs.js'
import { videoCardPresentation, type VideoCardProps } from './video-card.js'

export interface VideoCardOptions extends VideoCardProps {
  onClick?: (event: MouseEvent) => void
}
export interface VideoCardBinding {
  /** May change if the semantic element switches between div, a and button. */
  readonly element: HTMLElement
  readonly playing: boolean
  play(): void
  stop(): void
  update(options: VideoCardOptions): void
  destroy(): void
}

const prefix = 'palm-ui-video-card'
let sequence = 0

interface DialogState {
  element: HTMLDialogElement
  heading: HTMLHeadingElement
  close: HTMLButtonElement
  body: HTMLDivElement
  binding: DialogBinding
  embed: VideoEmbedBinding | undefined
  opener: HTMLElement | null
}

/** One shared player per playback surface; application content and siblings are not owned. */
export function mountVideoCard(host: HTMLElement, initial: VideoCardOptions): VideoCardBinding {
  const document = host.ownerDocument
  function node<K extends keyof HTMLElementTagNameMap>(tag: K, suffix: string): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag)
    element.className = prefix + suffix
    return element
  }
  let id: string
  do { id = 'palm-video-card-' + ++sequence } while (['-title', '-description', '-duration', '-dialog-title'].some(suffix => localIdExists(host, id + suffix)))
  const titleId = id + '-title', descriptionId = id + '-description', durationId = id + '-duration'
  let options = initial
  let model = videoCardPresentation(options)
  let root = createRoot()
  let media: HTMLElement | undefined
  let content: HTMLElement | undefined
  let mediaKey: string | undefined
  let contentKey: string | undefined
  let embed: VideoEmbedBinding | undefined
  let modal: DialogState | undefined
  let inline = false
  let destroyed = false
  let failedThumbnail: string | undefined

  function createRoot() {
    const element = node(model.tag, '')
    element.addEventListener('click', event => {
      const view = document.defaultView
      if (!destroyed && root === element && !model.hasSource && view && event instanceof view.MouseEvent) {
        options.onClick?.(event)
      }
    })
    return element
  }
  function playable() { return !inline && (Boolean(model.source) || !model.hasSource) }
  function usesEmbed() { return Boolean(model.source && (inline || model.variant === 'embed' || model.variant === 'publication')) }
  function describesDuration() {
    return Boolean(model.duration && (!['poster', 'embed'].includes(model.variant) || !usesEmbed()))
  }
  function descriptionRefs() {
    return [options.description && descriptionId, describesDuration() && durationId].filter(Boolean).join(' ')
  }
  function setReference(element: HTMLElement, name: string, value: string) {
    if (value) element.setAttribute(name, value)
    else element.removeAttribute(name)
  }
  function describe(element: HTMLElement, includeTitle: boolean) {
    setReference(element, 'aria-describedby', [includeTitle && titleId, descriptionRefs()].filter(Boolean).join(' '))
  }
  function span(suffix: string, text?: string) {
    const element = node('span', suffix)
    if (text !== undefined) element.textContent = text
    return element
  }
  function badge(suffix: string, icon?: 'clock' | 'eye', text = model.duration, named = true) {
    const element = span(suffix)
    if (named) element.id = durationId
    if (icon) element.append(mediaGlyph(document, icon, 16))
    if (text !== undefined) element.append(document.createTextNode(text))
    return element
  }
  function action(suffix: string, name: string, accessibleLabel?: string, includeTitle = true) {
    if (!model.source) {
      const element = span(suffix)
      element.setAttribute('aria-hidden', 'true')
      return element
    }
    const button = node('button', suffix)
    button.type = 'button'
    button.dataset.mediaAction = name
    if (accessibleLabel) button.setAttribute('aria-label', accessibleLabel)
    describe(button, includeTitle)
    button.addEventListener('click', event => {
      if (event.defaultPrevented || destroyed || !root.contains(button) || !model.source) return
      button.focus({ preventScroll: true })
      play()
    })
    return button
  }
  /** Keep an existing native activation button when only its presentation changes. */
  function retainAction(previous: HTMLElement | undefined, next: HTMLElement) {
    const current = previous?.querySelector<HTMLButtonElement>('button[data-media-action]')
    const replacement = next.querySelector<HTMLButtonElement>('button[data-media-action]')
    if (!current || !replacement || current.dataset.mediaAction !== replacement.dataset.mediaAction) return
    for (const attr of Array.from(current.attributes)) {
      if (!replacement.hasAttribute(attr.name)) current.removeAttribute(attr.name)
    }
    for (const attr of Array.from(replacement.attributes)) current.setAttribute(attr.name, attr.value)
    current.replaceChildren(...replacement.childNodes)
    replacement.replaceWith(current)
  }
  function playerOptions(active: boolean, delegated: boolean): VideoEmbedOptions {
    const result: VideoEmbedOptions = { src: options.src ?? '', title: model.title, active }
    if (options.provider !== undefined) result.provider = options.provider
    if (options.mode !== undefined) result.mode = options.mode
    if (model.thumbnail !== undefined) result.poster = model.thumbnail
    if (options.duration !== undefined && model.variant !== 'publication') result.duration = options.duration
    if (options.labels !== undefined) result.labels = options.labels
    if (delegated) {
      result.onRequestPlay = () => {
        if (model.playback === 'dialog') { play(); return false }
      }
      result.onActiveChange = active => {
        if (destroyed || model.playback !== 'inline') return
        inline = active
        render()
      }
    }
    return result
  }
  function releaseMedia() {
    embed?.destroy()
    embed = undefined
    media?.remove()
    media = undefined
    mediaKey = undefined
  }
  function installMedia(element: HTMLElement) {
    if (media) media.replaceWith(element)
    else root.prepend(element)
    media = element
  }
  function renderMedia() {
    if (usesEmbed()) {
      if (embed) embed.update(playerOptions(inline, true))
      else {
        const container = node('div', '__media')
        embed = mountVideoEmbed(container, playerOptions(inline, true))
        installMedia(container)
      }
      mediaKey = undefined
      return
    }
    const key = JSON.stringify([model.variant, model.thumbnail, failedThumbnail, model.hasSource, Boolean(model.source), model.duration, model.playLabel, options.description, options.labels?.watch, options.labels?.unavailable])
    if (!embed && media && mediaKey === key) return
    embed?.destroy()
    embed = undefined
    const cover = span('__media')
    cover.classList.add(prefix + '__thumbnail')
    if (model.thumbnail && failedThumbnail !== model.thumbnail) {
      const image = document.createElement('img')
      image.alt = ''
      image.width = 320
      image.height = 180
      image.loading = 'lazy'
      image.decoding = 'async'
      const url = model.thumbnail
      image.addEventListener('error', () => {
        if (destroyed || media !== cover || model.thumbnail !== url) return
        failedThumbnail = url
        image.remove()
      }, { once: true })
      image.src = url
      cover.append(image)
    }
    const variant = model.variant
    if ((variant === 'poster' || variant === 'overlay') && playable()) {
      const trigger = action('__trigger', 'cover')
      const watch = span('__poster-watch')
      if (variant === 'overlay') watch.classList.add(prefix + '__overlay-watch')
      watch.append(mediaGlyph(document, 'play', variant === 'overlay' ? 18 : 16), document.createTextNode(options.labels?.watch ?? 'Watch'))
      trigger.append(watch)
      cover.append(trigger)
    } else if (model.source && variant === 'filled') {
      const trigger = action('__trigger', 'cover', model.playLabel, false)
      const play = span('__play')
      play.setAttribute('aria-hidden', 'true')
      play.append(mediaGlyph(document, 'play', 16))
      trigger.append(play)
      cover.append(trigger)
    } else if (!model.hasSource && (variant === 'filled' || variant === 'embed')) {
      const play = span('__play')
      play.setAttribute('aria-hidden', 'true')
      play.append(mediaGlyph(document, 'play', 16))
      cover.append(play)
    } else if (!model.hasSource && variant === 'publication') {
      const play = document.createElement('span')
      const face = document.createElement('span')
      play.className = 'palm-ui-video-embed__play'
      play.setAttribute('aria-hidden', 'true')
      face.className = 'palm-ui-video-embed__play-face'
      face.append(mediaGlyph(document, 'play', 36))
      play.append(face)
      cover.append(play)
    } else if (model.hasSource && !model.source) {
      const status = span('__status', options.labels?.unavailable ?? 'Video unavailable')
      status.setAttribute('role', 'status')
      cover.append(status)
    }
    if (model.duration && (variant === 'embed' || variant === 'poster')) cover.append(badge('__duration'))
    retainAction(media, cover)
    installMedia(cover)
    mediaKey = key
  }

  function renderContent() {
    const variant = model.variant
    const key = JSON.stringify([variant, model.title, options.description, model.duration, options.publication?.views, playable(), Boolean(model.source), model.playLabel, options.labels?.watch, describesDuration()])
    if (content && contentKey === key) return
    const next = span('__content')
    if (variant === 'default' && playable()) {
      const tile = action('__tile-icon', 'tile', model.playLabel)
      tile.append(mediaGlyph(document, 'play', 16))
      next.append(tile)
    }
    const text = span('__text')
    const title = span('__title', model.title)
    title.id = titleId
    text.append(title)
    if (options.description || (variant === 'feature' && model.duration)) {
      const meta = span('__meta')
      if (options.description) {
        const description = span('__description', options.description)
        description.id = descriptionId
        meta.append(description)
      }
      if (variant === 'feature' && model.duration) {
        if (options.description) {
          const dot = document.createElement('span')
          dot.textContent = '·'
          dot.setAttribute('aria-hidden', 'true')
          meta.append(dot)
        }
        meta.append(badge('__time'))
      }
      text.append(meta)
    }
    if (variant === 'publication' && (model.duration || options.publication?.views)) {
      const stats = span('__stats')
      if (options.publication?.views) stats.append(badge('__time', 'eye', options.publication.views, false))
      if (model.duration) stats.append(badge('__time', 'clock'))
      text.append(stats)
    }
    next.append(text)
    if (variant === 'default' && model.duration) {
      const time = badge('__time')
      time.classList.add(prefix + '__tile-time')
      next.append(time)
    }
    if (variant === 'filled' && model.duration) {
      const time = badge('__duration')
      time.classList.add(prefix + '__duration--meta')
      next.append(time)
    }
    if (variant === 'overlay' && model.duration) {
      const time = badge('__time', 'clock')
      time.classList.add(prefix + '__cover-time')
      next.append(time)
    }
    if (variant === 'feature' && playable()) {
      const actions = span('__actions')
      const watch = action('__watch', 'watch')
      watch.classList.add('palm-ui-button', 'palm-ui-button--secondary')
      const label = document.createElement('span')
      label.className = 'palm-ui-button__content'
      label.append(mediaGlyph(document, 'play', 16, 'palm-ui-button__icon'), document.createTextNode(options.labels?.watch ?? 'Watch'))
      watch.append(label)
      actions.append(watch)
      next.append(actions)
    }
    retainAction(content, next)
    if (content) content.replaceWith(next)
    else if (modal) root.insertBefore(next, modal.element)
    else root.append(next)
    content = next
    contentKey = key
  }
  function primaryAction() {
    return root.querySelector<HTMLElement>('[data-media-action], button.palm-ui-video-embed__play:not([inert])') ?? root
  }

  function render() {
    const focused = localActiveElement(host)
    const inside = focused === root || Boolean(focused && root.contains(focused) && !modal?.element.contains(focused))
    const key = inside ? (focused as HTMLElement).dataset.mediaAction : undefined
    root.dataset.layout = model.layout
    root.dataset.variant = model.variant
    root.toggleAttribute('data-playing', inline)
    root.toggleAttribute('data-actionable', !model.hasSource)
    if (model.tag === 'a') root.setAttribute('href', model.href!)
    if (model.tag === 'button') root.setAttribute('type', 'button')
    if (model.hasSource) {
      root.removeAttribute('aria-labelledby')
      root.removeAttribute('aria-describedby')
      root.tabIndex = -1
    } else {
      root.setAttribute('aria-labelledby', titleId)
      setReference(root, 'aria-describedby', descriptionRefs())
    }
    renderMedia()
    renderContent()
    if (inside && focused !== localActiveElement(host) && !modal?.element.open && focusIsLost(host)) {
      const target = key ? root.querySelector<HTMLElement>('[data-media-action="' + key + '"]') : undefined
      ;(target ?? primaryAction()).focus({ preventScroll: true })
    }
  }

  function modalPlaceholder(state: DialogState) {
    state.embed?.destroy()
    state.embed = undefined
    const figure = document.createElement('div')
    figure.className = 'palm-ui-video-embed'
    figure.setAttribute('aria-hidden', 'true')
    if (model.source) figure.dataset.provider = model.source.provider
    const frame = document.createElement('div')
    frame.className = 'palm-ui-video-embed__frame'
    figure.append(frame)
    state.body.replaceChildren(figure)
  }

  function createDialog(): DialogState {
    const element = document.createElement('dialog')
    element.className = 'palm-ui-dialog ' + prefix + '__dialog'
    element.setAttribute('aria-labelledby', id + '-dialog-title')
    const panel = document.createElement('section')
    panel.className = 'palm-ui-dialog__panel'
    panel.tabIndex = -1
    panel.style.maxInlineSize = '56rem'
    const header = document.createElement('header')
    header.className = 'palm-ui-dialog__header'
    const heading = document.createElement('h2')
    heading.className = 'palm-ui-dialog__title'
    heading.id = id + '-dialog-title'
    const close = document.createElement('button')
    close.type = 'button'
    close.className = 'palm-ui-dialog__close'
    close.setAttribute('data-modal-close', '')
    close.append(mediaGlyph(document, 'x', 18))
    header.append(heading, close)
    const body = document.createElement('div')
    body.className = 'palm-ui-dialog__body'
    panel.append(header, body)
    element.append(panel)
    root.append(element)
    let state: DialogState
    try {
      const binding = mountDialog(element, {
        onEvent(event) {
          if (destroyed || modal !== state) return
          if (event.type === 'open') {
            state.body.replaceChildren()
            state.embed = mountVideoEmbed(state.body, playerOptions(true, false))
          } else if (event.type === 'close') modalPlaceholder(state)
          else if (event.type === 'after-close') {
            const focused = localActiveElement(host)
            if (state.opener && !state.opener.isConnected && (focusIsLost(host) || focused === root || state.element.contains(focused))) {
              primaryAction().focus({ preventScroll: true })
            }
            state.opener = null
          }
        },
      })
      state = { element, heading, close, body, binding, embed: undefined, opener: null }
      modalPlaceholder(state)
      return state
    } catch (error) { element.remove(); throw error }
  }
  function updateDialog(state: DialogState) {
    state.heading.textContent = model.title
    state.close.setAttribute('aria-label', options.labels?.close ?? 'Close video')
    state.embed?.update(playerOptions(true, false))
  }
  function destroyDialog() {
    const state = modal
    modal = undefined
    if (!state) return
    try { state.embed?.destroy() }
    finally {
      try { state.binding.destroy() }
      finally { state.element.remove() }
    }
  }
  function play() {
    if (destroyed || !model.source) return
    if (model.playback === 'dialog') {
      modal ??= createDialog()
      const state = modal
      if (state.binding.controller.getSnapshot().open) return
      updateDialog(state)
      state.opener = localActiveElement(host) as HTMLElement | null
      state.binding.controller.setOpen(true)
    } else if (!inline) {
      inline = true
      render()
    }
  }
  function stop() {
    if (destroyed) return
    if (modal) modal.binding.controller.setOpen(false)
    if (inline) { inline = false; render() }
  }
  function update(next: VideoCardOptions) {
    if (destroyed) return
    const nextModel = videoCardPresentation(next)
    const reset = options.src !== next.src || options.provider !== next.provider ||
      (options.mode ?? 'native') !== (next.mode ?? 'native') || model.playback !== nextModel.playback
    const replaceRoot = nextModel.tag !== model.tag
    const restore = root.contains(localActiveElement(host))
    if (reset || replaceRoot) {
      inline = false
      destroyDialog()
      releaseMedia()
    }
    if (model.thumbnail !== nextModel.thumbnail) failedThumbnail = undefined
    options = next
    model = nextModel
    if (replaceRoot) {
      const previous = root
      root = createRoot()
      content = undefined
      contentKey = undefined
      previous.replaceWith(root)
    }
    render()
    if (modal) updateDialog(modal)
    if ((reset || replaceRoot) && restore && focusIsLost(host)) primaryAction().focus({ preventScroll: true })
  }

  try { host.append(root); render() }
  catch (error) { releaseMedia(); root.remove(); throw error }
  return {
    get element() { return root },
    get playing() { return inline || Boolean(modal?.binding.controller.getSnapshot().open) },
    play, stop, update,
    destroy() {
      if (destroyed) return
      destroyed = true
      try { destroyDialog() }
      finally { try { releaseMedia() } finally { root.remove() } }
    },
  }
}
