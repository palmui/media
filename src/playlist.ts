import type { VideoEmbedProps } from './types.js'

export type VideoPlaylistLayout = 'side' | 'bottom'

export interface VideoPlaylistItem extends Pick<VideoEmbedProps, 'src' | 'provider' | 'poster' | 'duration'> {
  id: string
  title: string
  thumbnail?: string
}

export interface VideoPlaylistProps extends Pick<VideoEmbedProps, 'mode' | 'ratio'> {
  items: readonly VideoPlaylistItem[]
  title?: string
  layout?: VideoPlaylistLayout
  modelValue?: string
  defaultValue?: string
  formatCount?: (count: number) => string
  labels?: VideoEmbedProps['labels'] & { empty?: string }
}

import { formatVideoDuration, resolveVideoSource } from './source.js'

export interface VideoPlaylistRow {
  readonly item: VideoPlaylistItem
  readonly thumbnail: string | undefined
  readonly duration: string | undefined
}

/** Selection semantics are shared by controlled and uncontrolled renderers. */
export function activeVideoItem(
  items: readonly VideoPlaylistItem[],
  selectedId: string | undefined,
): VideoPlaylistItem | undefined {
  return items.find(item => item.id === selectedId) ?? items[0]
}

/** Keep thumbnail precedence and duration formatting identical in both renderers. */
export function videoPlaylistRows(items: readonly VideoPlaylistItem[]): readonly VideoPlaylistRow[] {
  return items.map(item => ({
    item,
    thumbnail: item.thumbnail || item.poster || resolveVideoSource(item.src, item.provider)?.poster,
    duration: formatVideoDuration(item.duration),
  }))
}

export function videoPlaylistCountLabel(count: number, format?: (count: number) => string): string {
  return format?.(count) ?? `${count} ${count === 1 ? 'video' : 'videos'}`
}
