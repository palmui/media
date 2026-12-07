export type ExternalVideoProvider = 'youtube' | 'vimeo'
type ProviderWindow = Window & {
  YT?: { Player?: unknown }
  Vimeo?: { Player?: unknown }
}
const urls = {
  youtube: 'https://www.youtube.com/iframe_api',
  vimeo: 'https://player.vimeo.com/api/player.js',
} satisfies Record<ExternalVideoProvider, string>
interface Request {
  promise: Promise<boolean>
  finish(loaded: boolean): void
  consumers: number
}
const pending = new WeakMap<Document, Map<ExternalVideoProvider, Request>>()

/** Share concurrent SDK loads within a document; release failed or abandoned requests. */
export function loadProviderSdk(provider: ExternalVideoProvider, document: Document, signal?: AbortSignal): Promise<boolean> {
  const view = document.defaultView as ProviderWindow | null
  if (!view || signal?.aborted) return Promise.resolve(false)
  const ready = () => typeof (provider === 'youtube' ? view.YT?.Player : view.Vimeo?.Player) === 'function'
  if (ready()) return Promise.resolve(true)
  let requests = pending.get(document)
  if (!requests) {
    requests = new Map()
    pending.set(document, requests)
  }
  let request = requests.get(provider)
  if (!request) {
    const script = document.createElement('script')
    let resolve!: (loaded: boolean) => void
    const promise = new Promise<boolean>(done => { resolve = done })
    let finished = false
    const finish = (loaded: boolean) => {
      if (finished) return
      finished = true
      view.clearInterval(check)
      view.clearTimeout(timeout)
      script.onerror = null
      if (!loaded) script.remove()
      requests.delete(provider)
      resolve(loaded)
    }
    const check = view.setInterval(() => { if (ready()) finish(true) }, 50)
    const timeout = view.setTimeout(() => finish(ready()), 5000)
    request = { promise, finish, consumers: 0 }
    requests.set(provider, request)
    script.src = urls[provider]
    script.async = true
    script.onerror = () => finish(false)
    try { document.head.append(script) }
    catch { finish(false) }
  }
  const current = request
  current.consumers++
  return new Promise<boolean>(resolve => {
    let done = false
    const finish = (loaded: boolean) => {
      if (done) return
      done = true
      signal?.removeEventListener('abort', abort)
      current.consumers--
      if (current.consumers === 0) current.finish(false)
      resolve(loaded)
    }
    const abort = () => finish(false)
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) abort()
    void current.promise.then(finish)
  })
}
