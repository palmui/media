export type VideoEmbedProvider = 'youtube' | 'vimeo' | 'file'
export type VideoEmbedMode = 'native' | 'enhanced' | 'plyr'
export type VideoEmbedRatio = '16:9' | '4:3' | '1:1' | '9:16'

export interface VideoEmbedProps {
  src: string
  mode?: VideoEmbedMode
  provider?: VideoEmbedProvider
  title?: string
  showTitle?: boolean
  poster?: string
  duration?: string | number
  ratio?: VideoEmbedRatio
  labels?: {
    play?: string
    loading?: string
    unavailable?: string
  }
}
