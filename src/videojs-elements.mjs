import '@videojs/html/video/player'
import '@videojs/html/video/neutral-skin'

export async function registerVideoProvider(provider) {
  if (provider === 'youtube') await import('@videojs/html/media/youtube-video')
  if (provider === 'vimeo') await import('@videojs/html/media/vimeo-video')
}
