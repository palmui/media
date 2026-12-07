import { formatVideoDuration, resolveVideoSource } from './source.js'
import type { VideoEmbedProps } from './types.js'

export type VideoCardLayout = 'vertical' | 'horizontal'
export type VideoCardVariant = 'default' | 'feature' | 'filled' | 'overlay' | 'poster' | 'publication' | 'embed' | 'outline' | 'editorial'
export type VideoCardPlayback = 'inline' | 'dialog'

export interface VideoCardPublication {
  views?: string
}

export interface VideoCardProps extends Pick<VideoEmbedProps, 'mode' | 'provider'> {
  title: string
  thumbnail?: string
  description?: string
  duration?: number | string
  href?: string
  layout?: VideoCardLayout
  variant?: VideoCardVariant
  src?: string
  playback?: VideoCardPlayback
  publication?: VideoCardPublication
  labels?: NonNullable<VideoEmbedProps['labels']> & { close?: string; watch?: string }
}

export type ResolvedVideoCardVariant = Exclude<VideoCardVariant, 'outline' | 'editorial'>

export function normalizeVideoCardVariant(variant: VideoCardVariant = 'default'): ResolvedVideoCardVariant {
  if (variant === 'outline') return 'feature'
  if (variant === 'editorial') return 'poster'
  return variant
}


/** Keep the same presentation decisions available to native and framework renderers. */
export function videoCardPresentation(props: VideoCardProps) {
  const title = props.title.trim() || 'Video'
  const hasSource = Boolean(props.src?.trim())
  const source = resolveVideoSource(props.src ?? '', props.provider)
  const variant = normalizeVideoCardVariant(props.variant)
  const href = safeVideoCardHref(props.href)
  const tag: 'div' | 'a' | 'button' = hasSource ? 'div' : href ? 'a' : 'button'
  return {
    title, hasSource, source, variant, tag, href,
    thumbnail: props.thumbnail?.trim() || source?.poster,
    duration: formatVideoDuration(props.duration),
    playLabel: props.labels?.play ?? 'Play video: ' + title,
    playback: props.playback ?? 'inline',
    layout: props.layout ?? 'vertical',
  }
}

/** Links are navigation only; script-bearing and other unsupported schemes are not links. */
function safeVideoCardHref(input: string | undefined): string | undefined {
  const href = input?.trim()
  if (!href) return
  try {
    const url = new URL(href, 'https://video.invalid')
    if (['https:', 'http:', 'mailto:', 'tel:'].includes(url.protocol)) return href
  } catch { /* Invalid navigation target. */ }
}
