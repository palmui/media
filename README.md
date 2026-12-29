# Palm UI Media

Native VideoEmbed, VideoPlaylist, VideoCard, ImageColorReveal, ExpandingGallery and Audio playback views. Supports YouTube, Vimeo and native video, with lazy activation and explicit lifecycle cleanup.

## Setup

Source-package documentation for 0.1.0; registry availability is not assumed. Obtain compatible source-built archives of core, tokens, styles, modal and media; the [gallery bootstrap](https://github.com/palmui/palmui.github.io/blob/main/scripts/bootstrap.mjs) records the pinned dependency set and packaging order. Install the matching archives in the consumer application.

Use a CSS-aware bundler for Plyr mode. The built-in adapter resolves its control icons from the packaged `dist/plyr.svg` with `new URL(..., import.meta.url)`. Serve the sprite with the JavaScript assets on the same origin to avoid the default Plyr CDN request. Add `@palmui/modal/styles.css` for modal video playback and the independent Audio engine/styles for audio views.

Native consumers support Node 20.19 and later. Plyr 3.8.5 is an optional dependency and an optional peer so npm can omit it on unsupported engines and Vite can resolve a native-only build. To use the built-in Plyr integration, build on Node `^22.18.0 || >=24.11.0` with optional dependencies enabled. With Plyr absent, a rejected lazy import falls back to native playback. The `loadPlyr` adapter contract describes only the constructor, instance methods and SDK loader used by Media.

[Plyr 3.x](https://github.com/sampotts/plyr/security) receives security updates only. Track its replacement before January 2028 (MEDIA-011). A successor needs equivalent opt-in provider loading, native fallback, focus handling and disposal across files, Vimeo and YouTube.

```ts
import '@palmui/tokens/palm.css';
import '@palmui/styles/index.css';
import '@palmui/media/styles.css';
```

Source resolution (`resolveVideoSource`) accepts recognized YouTube/Vimeo URLs and native video files. Choose a provider explicitly for extensionless or blob file URLs. YouTube embeds use the no-cookie host. External provider requests and autoplay are subject to browser/network policies.

## API overview

### VideoEmbed and player

```ts
import { mountVideoEmbed } from '@palmui/media'
import '@palmui/media/styles.css'

// Given a connected host element in the application:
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

### VideoPlaylist

```ts
import { mountVideoPlaylist } from '@palmui/media'

// Given a connected host and the referenced video files:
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

With a modelValue the application owns selection; onChange proposes a new ID and the selected row changes only when the application updates the model. Otherwise selection is local, initialized from defaultValue. Missing selections fall back to the first item; an empty list has no player. Item IDs must be unique. Switching the selected ID destroys playback and shows the new cover; updates to an unchanged item preserve its active player unless the source/provider/mode changes. Keyed buttons retain focus during updates and reordering. The selected row is revealed within the list, including on resize, without scrolling the surrounding document. No caller-owned markup is removed on teardown.

### VideoCard

```ts
import '@palmui/modal/styles.css'
import { mountVideoCard } from '@palmui/media'

// Given a connected host and /spring.mp4:
const card = mountVideoCard(host, {
  title: 'Spring',
  src: '/spring.mp4',
  duration: 'PT7M44S',
  variant: 'feature',
  playback: 'dialog',
})
// card.play(); card.stop(); card.update(nextOptions); card.destroy()
```

Supports seven card variants, vertical/horizontal layouts and inline/dialog playback. The aliases outline/editorial resolve to feature/poster. A source-less card renders as a link for a valid HTTP(S), relative, mailto or tel destination, or a button otherwise. Invalid video sources display unavailable status without a playback action. Source/provider/mode/playback changes reset playback. Other updates preserve an active player. Card links and labels are assigned through DOM APIs, not HTML interpolation. The optional VideoEmbed onRequestPlay hook can veto a user activation so a composite card can delegate playback without briefly starting a second player.

### Interactive image panels

`mountImageColorReveal(host, options)` provides the two-layer color reveal with pointer modality, keyboard pinning, controlled/uncontrolled state and image fallback. `mountExpandingGallery(host, options)` owns keyed expandable panels, keyboard navigation, controlled selection, stale image-error protection and cleanup. Both expose `update`, `getSnapshot`, `focus`, and `destroy`, preserve caller-owned DOM and render text literally. Shared helpers include `imageRevealLabel`, `imagePreviewPointer`, `resolveImageSource`, `expandedGalleryId`, `validateGalleryItems`, and `galleryFocusIndex`. Import the media styles or the individual CSS modules. The caller owns image sources and must revoke its own object URLs.

### Audio player

The audio adapter uses the independent [Audio](https://github.com/Shelamkoff/audio) engine. Install it separately and import its view and stylesheet first. Media CI tests [revision f61067f](https://github.com/Shelamkoff/audio/tree/f61067fb9383dd2b0166c9e0db1396ffee2a7792), including duration and seeking when muting immediately after construction in the browser fixture.

```ts
import { createAudioPlayer, Playlist } from '@shelamkoff/audio'
import { mountAudioPlayer } from '@shelamkoff/audio/view'
import '@shelamkoff/audio/styles.css'
import '@palmui/media/audio-player.css'
import { mountPalmAudioPlayer } from '@palmui/media/audio'

// Given the application's connected holder and valid Audio track records:
const player = createAudioPlayer({ playlist: new Playlist(tracks) })
const binding = mountPalmAudioPlayer(holder, player, mountAudioPlayer, { layout: 'playlist' })
// Teardown in this order:
binding.destroy()
player.destroy()
```

The binding owns only the mounted view. The consumer owns the player, optional waveform binding and any object URLs. Multiple views can use one player. The CSS adapter maps public audio variables to Palm tokens and aligns the waveform with the progress rail, so loading peaks during a scrub preserves the target time. These styles are scoped to the Palm holder.

## Component guides

[video embed](https://github.com/palmui/palmui.github.io/blob/main/docs/components/video-embed.md) · [video playlist](https://github.com/palmui/palmui.github.io/blob/main/docs/components/video-playlist.md) · [video card](https://github.com/palmui/palmui.github.io/blob/main/docs/components/video-card.md) · [image color reveal](https://github.com/palmui/palmui.github.io/blob/main/docs/components/image-color-reveal.md) · [expanding gallery](https://github.com/palmui/palmui.github.io/blob/main/docs/components/expanding-gallery.md) · [audio player](https://github.com/palmui/palmui.github.io/blob/main/docs/components/audio-player.md). [Vue adapter](https://github.com/palmui/vue/tree/main/packages/media). The gallery uses pinned dependencies; its examples are not a complete reference for every source revision.

MIT — [license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md).
