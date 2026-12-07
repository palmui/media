# Palm UI Media

Framework-independent video contracts, URL normalization, playlist/card presentation helpers and native player lifecycle for VideoEmbed, VideoPlaylist and VideoCard.

This is the initial extraction from [palmui/palmui.github.io@755c8e0](https://github.com/palmui/palmui.github.io/tree/755c8e010cea23573cde6e5c3e07320a0f5076a4). The component CSS is preserved byte-for-byte. The existing gallery and Vue components are unchanged in this step.

```ts
import { resolveVideoSource, mountNativeVideoPlayer } from '@palmui/media'
const source = resolveVideoSource('https://youtu.be/jNQXAC9IVRw')
if (source) {
  // Call only in response to activation, not when drawing a preview.
  const binding = mountNativeVideoPlayer(host, { source, title: 'Me at the zoo' })
  // binding.destroy() releases playback and removes only its owned element.
}
```

Source resolution supports recognized YouTube and Vimeo URLs and native video files, with explicit provider selection for extensionless or blob file URLs. YouTube embeds use the no-cookie host. Playlist helpers preserve the current selected-ID fallback and thumbnail precedence. The card helper retains the legacy outline/editorial aliases.

Import `@palmui/tokens/palm.css`, `@palmui/styles/index.css`, and `@palmui/media/styles.css` (or individual media CSS modules). Style dependencies are peers. No Vue runtime is required. Plyr and its CSS are loaded only upon activation in Plyr mode (use a bundler that handles CSS imports).

**Scope:** native VideoEmbed and the shared lazy Plyr/player lifecycle are now available. VideoPlaylist and VideoCard DOM renderers, Vue adapters and gallery integration remain subsequent work. Full cross-renderer visual parity is not yet verified.

## Development

Until registry publication, use pinned source or locally packed archives. For independent model tests (no style peers needed):

```sh
npm install --ignore-scripts --legacy-peer-deps
npm test
npm pack
```

## Native VideoEmbed and player

```ts
import { mountVideoEmbed } from '@palmui/media'
import '@palmui/media/styles.css'

const embed = mountVideoEmbed(host, {
  src: 'https://youtu.be/jNQXAC9IVRw',
  title: 'Me at the zoo',
  mode: 'plyr',
  showTitle: true,
  onPlay: console.log,
})
// embed.update({ ...nextOptions }) // replace options, no user event
// embed.setActive(false) // stop and restore the cover
// embed.destroy()
```

Source/provider/mode changes reset playback; supplying an explicit active value in an update overrides that reset. Title, ratio and labels update without rebuilding the active player. User activation emits onActiveChange(true) and onPlay; programmatic operations are silent. Autoplay is a request, subject to browser policy. The binding owns only its figure. Player creation, SDK loading, timeout/fallback and teardown are also exposed through mountVideoPlayer. Provider SDK requests share a document-scoped load and are abandoned when the last consumer cancels.

Browser tests: `npx playwright install chromium && npm run test:browser` after building the package.
