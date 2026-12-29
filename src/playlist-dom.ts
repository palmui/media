import { localActiveElement, localIdExists, focusIsLost } from './focus.js'
import { mountVideoEmbed, type VideoEmbedBinding, type VideoEmbedOptions } from './embed.js'
import { mediaGlyph } from './glyphs.js'
import { activeVideoItem, videoPlaylistCountLabel, videoPlaylistRows, type VideoPlaylistItem, type VideoPlaylistLayout, type VideoPlaylistProps, type VideoPlaylistRow } from './playlist.js'

export interface VideoPlaylistOptions extends VideoPlaylistProps {
  onChange?: (id: string) => void
}
export interface VideoPlaylistBinding {
  readonly element: HTMLElement
  /** Effective selection, including the first-item fallback. */
  readonly selectedId: string | undefined
  /** Replace the options without emitting a selection event. */
  update(options: VideoPlaylistOptions): void
  destroy(): void
}

const prefix = 'palm-ui-video-playlist'
let nextHeading = 0

interface Row {
  li: HTMLLIElement
  button: HTMLButtonElement
  marker: HTMLSpanElement
  name: HTMLSpanElement
  thumbnail: HTMLSpanElement
  badge: HTMLSpanElement
  image: HTMLImageElement | undefined
  fallback: SVGSVGElement | undefined
  url: string | undefined
  selected: boolean
}

function assertUniqueItems(items: readonly VideoPlaylistItem[]) {
  const ids = new Set<string>()
  for (const item of items) {
    if (ids.has(item.id)) throw new TypeError('Duplicate video playlist ID: ' + item.id)
    ids.add(item.id)
  }
}

/** Keep browsing focus visible during layout changes. Explicit selection still reveals its row. */
export function revealVideoPlaylistRow(viewport: HTMLElement, row: HTMLElement, layout: VideoPlaylistLayout, preserveFocus = false) {
  const focused = preserveFocus ? localActiveElement(viewport) : null
  const targetRow = focused && viewport.contains(focused) && focused.matches('.' + prefix + '__row') ? focused : row
  const bounds = viewport.getBoundingClientRect()
  const target = targetRow.getBoundingClientRect()
  if (layout === 'bottom') {
    if (target.left < bounds.left) viewport.scrollLeft += target.left - bounds.left
    else if (target.right > bounds.right) viewport.scrollLeft += target.right - bounds.right
    return
  }
  if (viewport.clientHeight >= viewport.scrollHeight) return
  if (target.top < bounds.top) viewport.scrollTop += target.top - bounds.top
  else if (target.bottom > bounds.bottom) viewport.scrollTop += target.bottom - bounds.bottom
}

/** One VideoEmbed, stable keyed native buttons, and controlled/uncontrolled selection. */
export function mountVideoPlaylist(host: HTMLElement, initial: VideoPlaylistOptions): VideoPlaylistBinding {
  assertUniqueItems(initial.items)
  const document = host.ownerDocument
  function node<K extends keyof HTMLElementTagNameMap>(tag: K, suffix: string): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag)
    element.className = prefix + suffix
    return element
  }
  const root = node('div', '')
  const layout = node('div', '__layout')
  const panel = node('section', '__panel')
  const header = node('header', '__header')
  const heading = node('h2', '__title')
  const count = node('p', '__count')
  const list = node('ul', '__list')
  const empty = node('p', '__empty')
  do { heading.id = 'palm-video-playlist-' + ++nextHeading } while (localIdExists(host, heading.id))
  heading.tabIndex = -1
  panel.setAttribute('aria-labelledby', heading.id)
  list.setAttribute('role', 'list')
  header.append(heading, count)
  panel.append(header)
  layout.append(panel)
  root.append(layout)

  let options = initial
  let local = initial.defaultValue
  let active: VideoPlaylistItem | undefined
  let embed: VideoEmbedBinding | undefined
  let destroyed = false
  let rendering = false
  let revision = 0
  const rows = new Map<string, Row>()
  const failed = new Set<string>()

  function reveal(preserveFocus = true) {
    if (destroyed || rendering || !active) return
    const row = rows.get(active.id)
    if (row && list.isConnected) revealVideoPlaylistRow(list, row.button, options.layout ?? 'side', preserveFocus)
  }
  const Observer = document.defaultView?.ResizeObserver
  const observer = Observer ? new Observer(() => reveal()) : undefined

  function select(id: string) {
    if (destroyed || !rows.has(id) || id === active?.id) return
    const onChange = options.onChange
    if (options.modelValue === undefined && !commit(options, id)) return
    onChange?.(id)
  }

  function renderThumbnail(row: Row, url: string | undefined) {
    const show = Boolean(url && !failed.has(url))
    if (row.url !== url || (row.image && !show)) {
      row.image?.remove()
      row.image = undefined
      row.url = url
    }
    if (url && show) {
      row.fallback?.remove()
      row.fallback = undefined
      if (!row.image) {
        const image = document.createElement('img')
        image.alt = ''
        image.loading = 'lazy'
        image.decoding = 'async'
        row.image = image
        image.addEventListener('error', () => {
          if (destroyed || row.image !== image || row.url !== url) return
          failed.add(url)
          for (const other of rows.values()) {
            if (other.url === url) renderThumbnail(other, url)
          }
        }, { once: true })
        image.src = url
        row.thumbnail.prepend(image)
      }
    } else if (!row.fallback) {
      row.fallback = mediaGlyph(document, 'movie', 20)
      row.thumbnail.prepend(row.fallback)
    }
  }

  function createRow(id: string): Row {
    const li = node('li', '__item')
    const button = node('button', '__row')
    const marker = node('span', '__marker')
    const name = node('span', '__name')
    const thumbnail = node('span', '__thumbnail')
    const badge = node('span', '__duration')
    button.type = 'button'
    marker.setAttribute('aria-hidden', 'true')
    button.append(marker, name, thumbnail)
    li.append(button)
    const row: Row = { li, button, marker, name, thumbnail, badge, image: undefined, fallback: undefined, url: undefined, selected: false }
    button.addEventListener('click', event => {
      if (!event.defaultPrevented && rows.get(id) === row) select(id)
    })
    return row
  }

  function updateRow(row: Row, model: VideoPlaylistRow) {
    row.name.textContent = model.item.title
    const selected = model.item.id === active?.id
    if (selected !== row.selected) {
      row.selected = selected
      if (selected) {
        row.button.setAttribute('aria-current', 'true')
        row.marker.append(mediaGlyph(document, 'play', 14))
      } else {
        row.button.removeAttribute('aria-current')
        row.marker.replaceChildren()
      }
    }
    renderThumbnail(row, model.thumbnail)
    if (model.duration) {
      row.badge.textContent = model.duration
      if (row.badge.parentNode !== row.thumbnail) row.thumbnail.append(row.badge)
    } else row.badge.remove()
  }

  function embedOptions(item: VideoPlaylistItem): VideoEmbedOptions {
    const result: VideoEmbedOptions = { src: item.src, title: item.title }
    // Preserve exact optional property semantics; omit absent fields.
    if (item.provider !== undefined) result.provider = item.provider
    if (item.poster !== undefined) result.poster = item.poster
    if (item.duration !== undefined) result.duration = item.duration
    if (options.mode !== undefined) result.mode = options.mode
    if (options.ratio !== undefined) result.ratio = options.ratio
    if (options.labels !== undefined) result.labels = options.labels
    return result
  }

  function commit(next: VideoPlaylistOptions, selection = local) {
    const before = revision
    const prepared = videoPlaylistRows(next.items)
    const countLabel = videoPlaylistCountLabel(next.items.length, next.formatCount)
    // The formatter may destroy the playlist or commit newer options synchronously.
    if (destroyed || before !== revision) return false
    const current = ++revision
    options = next
    local = selection
    render(prepared, countLabel)
    return !destroyed && current === revision
  }

  function render(prepared: readonly VideoPlaylistRow[], countLabel: string) {
    const focused = localActiveElement(host)
    const focusedRow = Array.from(rows.values()).find(row => row.button === focused)
    const focusedEmbed = Boolean(focused && embed?.element.contains(focused))
    const previousId = active?.id
    rendering = true
    try {
      active = activeVideoItem(options.items, options.modelValue ?? local)
      root.dataset.layout = options.layout ?? 'side'
      heading.textContent = options.title ?? 'Playlist'
      count.textContent = countLabel
      const usedUrls = new Set(prepared.map(row => row.thumbnail))
      for (const url of failed) if (!usedUrls.has(url)) failed.delete(url)

      const nextIds = new Set(prepared.map(row => row.item.id))
      for (const [id, row] of rows) {
        if (nextIds.has(id)) continue
        rows.delete(id)
        row.image = undefined
        row.li.remove()
      }
      let cursor = list.firstElementChild
      for (const model of prepared) {
        let row = rows.get(model.item.id)
        if (!row) {
          row = createRow(model.item.id)
          rows.set(model.item.id, row)
        }
        updateRow(row, model)
        // Do not move a row already in the right place; preserve focused DOM nodes.
        if (row.li !== cursor) list.insertBefore(row.li, cursor)
        cursor = row.li.nextElementSibling
      }

      if (prepared.length) {
        empty.remove()
        if (list.parentNode !== panel) panel.append(list)
      } else {
        list.remove()
        empty.textContent = options.labels?.empty ?? 'No videos'
        if (empty.parentNode !== panel) panel.append(empty)
      }

      if (!active || previousId !== active.id) {
        embed?.destroy()
        embed = undefined
      }
      if (active) {
        if (embed) embed.update(embedOptions(active))
        else {
          embed = mountVideoEmbed(layout, embedOptions(active))
          layout.insertBefore(embed.element, panel)
        }
      }

      if (focusedRow && focusedRow.button.isConnected) {
        if (localActiveElement(host) !== focusedRow.button && focusIsLost(host)) focusedRow.button.focus({ preventScroll: true })
      } else if ((focusedRow || (focusedEmbed && previousId !== active?.id)) && focusIsLost(host)) {
        const target = (active && rows.get(active.id)?.button) || heading
        target.focus({ preventScroll: true })
      }
    } finally { rendering = false }
    reveal(previousId === active?.id)
  }

  try {
    host.append(root)
    commit(initial)
    observer?.observe(list)
    observer?.observe(root)
  } catch (error) {
    observer?.disconnect()
    embed?.destroy()
    root.remove()
    throw error
  }
  return {
    element: root,
    get selectedId() { return active?.id },
    update(next) {
      if (destroyed) return
      assertUniqueItems(next.items)
      commit(next)
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      observer?.disconnect()
      try { embed?.destroy() }
      finally {
        embed = undefined
        rows.clear()
        failed.clear()
        root.remove()
      }
    },
  }
}
