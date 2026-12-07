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

Import `@palmui/tokens/palm.css`, `@palmui/styles/index.css`, and `@palmui/media/styles.css` (or individual media CSS modules). Style dependencies are peers. No Vue, Plyr or other runtime dependency is loaded by the current JavaScript modules.

**Scope:** native player creation and teardown are extracted, not the complete VideoEmbed cover, VideoPlaylist or VideoCard DOM renderers. Plyr and its lazy SDK lifecycle, full native rendering, Vue adapters and gallery integration are subsequent work. Browser behavior and visual parity must be verified during integration.

## Development

Until registry publication, use pinned source or locally packed archives. For independent model tests (no style peers needed):

```sh
npm install --ignore-scripts --legacy-peer-deps
npm test
npm pack
```

### Interactive image panels

`mountImageColorReveal(host, options)` provides the two-layer color reveal with pointer modality, keyboard pinning, controlled/uncontrolled state and image fallback. `mountExpandingGallery(host, options)` owns keyed expandable panels, keyboard navigation, controlled selection, stale image-error protection and cleanup. Both expose `update`, `getSnapshot`, `focus`, and `destroy`, preserve caller-owned DOM and render text literally. Shared helpers include `imageRevealLabel`, `imagePreviewPointer`, `resolveImageSource`, `expandedGalleryId`, `validateGalleryItems`, and `galleryFocusIndex`. Import the media styles or the individual CSS modules. The caller owns image sources and must revoke its own object URLs.
