# Palm UI Media

Framework-independent video and image models and native bindings for VideoEmbed, VideoPlaylist, VideoCard, ImageColorReveal and ExpandingGallery.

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

**Scope:** native VideoEmbed, VideoPlaylist, VideoCard and the shared lazy Plyr/player lifecycle are available. Vue adapters and gallery integration remain subsequent work. Full cross-renderer visual parity is not yet verified.

## Development

Until registry publication, use pinned source or locally packed archives. Install the matching source archives of core, tokens, styles and modal before building (see the pinned dependencies in CI):

```sh
npm install --ignore-scripts /path/to/palmui-core-0.1.0.tgz /path/to/palmui-tokens-0.1.0.tgz /path/to/palmui-styles-0.1.0.tgz /path/to/palmui-modal-0.1.0.tgz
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

## Native VideoPlaylist

```ts
import { mountVideoPlaylist } from '@palmui/media'

const playlist = mountVideoPlaylist(host, {
  items: [
    { id: 'one', title: 'First', src: '/one.mp4', duration: 120 },
    { id: 'two', title: 'Second', src: '/two.mp4' },
  ],
  defaultValue: 'one',
  layout: 'bottom',
  onChange: console.log,
})
// playlist.update(nextOptions) // full, silent replacement
// playlist.destroy()
```

With a modelValue the application owns selection; onChange proposes a new ID and the selected row changes only when the application updates the model. Otherwise selection is local, initialized from defaultValue. Missing selections fall back to the first item; an empty list has no player. Item IDs must be unique. Switching the selected ID destroys playback and shows the new cover; updates to an unchanged item preserve its active player unless the source/provider/mode changes. Keyed buttons retain focus during updates and reordering. The selected row is revealed within the list, including on resize, without scrolling the surrounding document. Images use the same thumbnail precedence, duration badges and Tabler glyphs as the gallery. No caller-owned markup is removed on teardown.

Browser tests use the pinned public token and style packages installed by CI. For local browser tests install matching source archives of both peers before running the browser suite.

## Native VideoCard

```ts
import '@palmui/modal/styles.css'
import { mountVideoCard } from '@palmui/media'

const card = mountVideoCard(host, {
  title: 'Spring',
  src: '/spring.mp4',
  duration: 'PT7M44S',
  variant: 'feature',
  playback: 'dialog',
})
// card.play(); card.stop(); card.update(nextOptions); card.destroy()
```

All seven card variants, vertical/horizontal layouts and both playback surfaces reuse the original CSS, the shared VideoEmbed and the independent Modal controller. The aliases outline/editorial resolve to feature/poster. A source-less card renders as a link for a valid HTTP(S), relative, mailto or tel destination, or a button otherwise. Invalid video sources display unavailable status without a playback action. Source/provider/mode/playback changes reset playback. Other updates preserve an active player. Card links and labels are assigned through DOM APIs, not HTML interpolation. The optional VideoEmbed onRequestPlay hook can veto a user activation so a composite card can delegate playback without briefly starting a second player.

## Interactive image panels

`mountImageColorReveal(host, options)` provides the two-layer color reveal with pointer modality, keyboard pinning, controlled/uncontrolled state and image fallback. `mountExpandingGallery(host, options)` owns keyed expandable panels, keyboard navigation, controlled selection, stale image-error protection and cleanup. Both expose `update`, `getSnapshot`, `focus`, and `destroy`, preserve caller-owned DOM and render text literally. Shared helpers include `imageRevealLabel`, `imagePreviewPointer`, `resolveImageSource`, `expandedGalleryId`, `validateGalleryItems`, and `galleryFocusIndex`. Import the media styles or the individual CSS modules. The caller owns image sources and must revoke its own object URLs.

## Audio player

The audio adapter uses the independent [Audio](https://github.com/Shelamkoff/audio) engine. Install that package separately; import its view and stylesheet first. Palm UI supplies design tokens, not another playback or waveform implementation.

```ts
import { createAudioPlayer, Playlist } from '@shelamkoff/audio'
import { mountAudioPlayer } from '@shelamkoff/audio/view'
import '@shelamkoff/audio/styles.css'
import '@palmui/media/audio-player.css'
import { mountPalmAudioPlayer } from '@palmui/media/audio'

const player = createAudioPlayer({ playlist: new Playlist(tracks) })
const binding = mountPalmAudioPlayer(holder, player, mountAudioPlayer, { layout: 'playlist' })
// Teardown in this order:
binding.destroy()
player.destroy()
```

The binding owns only the mounted view. The consumer owns the player, optional waveform binding and any object URLs. Multiple views can use one player. The CSS adapter maps public audio variables to Palm tokens; independent Audio instances are not affected.
