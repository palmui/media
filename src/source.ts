import type { VideoEmbedProvider } from './types.js'

export interface VideoSource {
  provider: VideoEmbedProvider
  src: string
  poster?: string
}

const youtubeHosts = new Set([
  'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com',
  'youtube-nocookie.com', 'www.youtube-nocookie.com', 'youtu.be', 'www.youtu.be',
])
const vimeoHosts = new Set(['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'])
const youtubeId = /^[\w-]{11}$/
const vimeoId = /^\d+$/
const videoFile = /\.(mp4|m4v|webm|ogg|ogv|mov)$/i

function youtube(id: string): VideoSource | undefined {
  if (!youtubeId.test(id)) return
  return {
    provider: 'youtube',
    src: `https://www.youtube-nocookie.com/embed/${id}`,
    poster: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  }
}

function vimeo(id: string, hash?: string): VideoSource | undefined {
  if (!vimeoId.test(id) || (hash && !/^[a-z0-9]+$/i.test(hash))) return
  const url = new URL(`https://player.vimeo.com/video/${id}`)
  if (hash) url.searchParams.set('h', hash)
  return { provider: 'vimeo', src: url.href }
}

function readYouTube(url: URL) {
  const [, route = '', id = ''] = url.pathname.split('/')
  if (url.hostname.endsWith('youtu.be')) return youtube(route)
  if (route === 'watch') return youtube(url.searchParams.get('v') ?? '')
  if (['embed', 'shorts', 'live', 'v'].includes(route)) return youtube(id)
}

function readVimeo(url: URL) {
  const [, route = '', id = '', hash = ''] = url.pathname.split('/')
  if (url.hostname === 'player.vimeo.com') {
    if (route === 'video') return vimeo(id, url.searchParams.get('h') ?? hash)
    return
  }
  return vimeo(route, url.searchParams.get('h') ?? id)
}

export function resolveVideoSource(src: string, provider?: VideoEmbedProvider): VideoSource | undefined {
  const input = src.trim()
  if (!input) return
  if (provider === 'youtube' && youtubeId.test(input)) return youtube(input)
  if (provider === 'vimeo' && vimeoId.test(input)) return vimeo(input)

  let url: URL
  try { url = new URL(input, 'https://video.invalid') }
  catch { return }

  if (url.protocol === 'blob:' && provider === 'file') return { provider: 'file', src: input }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return

  if (!provider || provider === 'youtube') {
    if (youtubeHosts.has(url.hostname)) return readYouTube(url)
  }
  if (!provider || provider === 'vimeo') {
    if (vimeoHosts.has(url.hostname)) return readVimeo(url)
  }
  if (provider === 'file' || (!provider && videoFile.test(url.pathname))) {
    return { provider: 'file', src: input }
  }
}

export function formatVideoDuration(duration: number | string | undefined): string | undefined {
  let seconds = duration
  if (typeof duration === 'string') {
    const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(duration.trim())
    if (!match || !match.slice(1).some(Boolean)) return
    seconds = Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0)
  }
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return
  const total = Math.floor(seconds)
  const minutes = Math.floor(total / 60)
  const paddedSeconds = String(total % 60).padStart(2, '0')
  if (minutes < 60) return `${minutes}:${paddedSeconds}`
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${paddedSeconds}`
}
