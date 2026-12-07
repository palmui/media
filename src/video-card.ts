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
