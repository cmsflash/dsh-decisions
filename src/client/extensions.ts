/** The four lists one area adds to and the two views render. */
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { ExtensionEntry, ExtensionPoint, ViewExtensions } from './contract.ts'

interface OrderedEntry<T> extends ExtensionEntry<T> {
  readonly order: number
}

/**
 * Create one extension point.
 * @returns an empty list whose snapshot changes identity only when an entry is added or removed.
 */
export function createExtensionPoint<T>(): ExtensionPoint<T> {
  let registered: readonly OrderedEntry<T>[] = []
  let snapshot: readonly ExtensionEntry<T>[] = []
  const listeners = new Set<() => void>()
  const publish = (next: readonly OrderedEntry<T>[]): void => {
    registered = next
    snapshot = next
    for (const listener of listeners) listener()
  }
  const entries: ObservableSnapshot<readonly ExtensionEntry<T>[]> = {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
  return {
    entries,
    register(id, order, value) {
      if (registered.some(entry => entry.id === id)) throw new Error(`decisions: an extension "${id}" is already registered`)
      const entry: OrderedEntry<T> = { id, order, value }
      const after = registered.findIndex(other => other.order > order)
      publish(after === -1 ? [...registered, entry] : [...registered.slice(0, after), entry, ...registered.slice(after)])
      return () => {
        if (registered.includes(entry)) publish(registered.filter(other => other !== entry))
      }
    },
  }
}

/**
 * Create the extension points of one plugin lifetime.
 * @returns the four empty extension points of the Decisions and Q&A views.
 */
export function createViewExtensions(): ViewExtensions {
  return {
    toolbar: createExtensionPoint(),
    panels: createExtensionPoint(),
  }
}
