import * as media from '../dist/index.js'
import { loadProviderSdk } from '../dist/provider-sdk.js'
import '@palmui/tokens/palm.css'
import '@palmui/styles/index.css'
import '../styles/video-embed.css'
import '../styles/video-playlist.css'
import '@palmui/modal/styles.css'
import '../styles/video-card.css'
Object.assign(window, { media, loadProviderSdk, host: document.querySelector('#host') })
