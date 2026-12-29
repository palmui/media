import { copyFile } from 'node:fs/promises'

// The pinned package ships its sprite beside the player but has no SVG export.
const player = import.meta.resolve('plyr')
const dist = new URL('../dist/', import.meta.url)
await copyFile(new URL('plyr.svg', player), new URL('plyr.svg', dist))
await copyFile(new URL('../LICENSE.md', player), new URL('plyr-LICENSE.md', dist))
