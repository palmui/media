import * as media from '../dist/index.js'
import { loadProviderSdk } from '../dist/provider-sdk.js'
import '../styles/video-embed.css'
Object.assign(window, { media, loadProviderSdk, host: document.querySelector('#host') })
