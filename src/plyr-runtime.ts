// This module is imported only when a consumer activates Plyr playback.
import Player from 'plyr'
import 'plyr/dist/plyr.css'

export class Plyr extends Player {
  constructor(target: HTMLElement, options: Player.Options) {
    super(target, { ...options, iconUrl: new URL('./plyr.svg', import.meta.url).href })
  }
}

export { loadProviderSdk } from './provider-sdk.js'
