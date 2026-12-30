import { copyFile } from 'node:fs/promises'

// Video.js is consumed via custom-element registration. Keep its browser
// entry points behind the typed Palm interface so no vendor types are exported.
await copyFile(new URL('../src/videojs-elements.mjs', import.meta.url), new URL('../dist/videojs-elements.mjs', import.meta.url))
