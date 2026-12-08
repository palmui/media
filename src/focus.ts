/** Read focus in the component's own tree rather than its retargeted document host. */
export function localActiveElement(host: HTMLElement): Element | null {
  return (host.getRootNode() as Document | ShadowRoot).activeElement ?? null
}

/** Do not recover lost focus over a newer focus in an enclosing tree. */
export function focusIsLost(host: HTMLElement): boolean {
  if (!host.isConnected) return false
  let tree = host.getRootNode() as Document | ShadowRoot
  for (;;) {
    const active = tree.activeElement
    if (active && active !== host.ownerDocument.body && active !== host.ownerDocument.documentElement) return false
    if (!('host' in tree)) return true
    tree = tree.host.getRootNode() as Document | ShadowRoot
  }
}

/** Detached hosts are allowed by the media bindings. */
export function localIdExists(host: HTMLElement, id: string): boolean {
  const tree = host.getRootNode() as Partial<Document | ShadowRoot>
  return Boolean(tree.getElementById?.(id) ?? host.ownerDocument.getElementById(id))
}
