/** Structural adapter for the independent Audio player view. */
export interface AudioViewEngine {
  destroy(): void
}
export interface PalmAudioBinding<T extends AudioViewEngine> {
  readonly view: T
  destroy(): void
}

const mounted = new WeakSet<HTMLElement>()
/** Owns the view only. The caller retains ownership of the player and its sources. */
export function mountPalmAudioPlayer<P, O, T extends AudioViewEngine>(
  holder: HTMLElement,
  player: P,
  mount: (holder: HTMLElement, player: P, options: O) => T,
  options: O,
): PalmAudioBinding<T> {
  if (mounted.has(holder)) throw new Error('Audio view is already mounted')
  const ownClass = !holder.classList.contains('palm-ui-audio-player')
  mounted.add(holder)
  let view: T
  try {
    holder.classList.add('palm-ui-audio-player')
    view = mount(holder, player, options)
  } catch (error) {
    mounted.delete(holder)
    if (ownClass) holder.classList.remove('palm-ui-audio-player')
    throw error
  }
  let active = true
  return {
    view,
    destroy() {
      if (!active) return
      active = false
      try { view.destroy() }
      finally {
        mounted.delete(holder)
        if (ownClass) holder.classList.remove('palm-ui-audio-player')
      }
    },
  }
}
