/** On-demand archived item pages, cheap archive counts, and restore operations. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type {} from '../../host/remote-contribution.ts'
import type { ArchiveCountRequest } from '../../host/types.ts'
import type { ArchiveListState, ArchiveScope, ArchiveSource, CatalogSource, CatalogState } from '../contract.ts'
import { EMPTY } from '../archive/state.ts'

interface Entry {
  readonly scope: ArchiveScope
  state: ArchiveListState
  opened: boolean
  watchers: number
  counting: boolean
  signature: string
  readonly listeners: Set<() => void>
}

function keyOf(scope: ArchiveScope): string {
  return `${scope.kind}:${scope.sessionId ?? ''}`
}

function requestOf(scope: ArchiveScope): ArchiveCountRequest {
  return scope
}

function liveSignature(state: CatalogState, scope: ArchiveScope): string {
  if (scope.sessionId !== undefined) {
    return (state.itemsBySession.get(scope.sessionId) ?? [])
      .map(item => `${item.id}@${item.updatedAt}:${item.state}:${item.move}`).join('|')
  }
  return [...state.itemsBySession].map(([sessionId, items]) =>
    `${sessionId}:${items.map(item => `${item.id}@${item.updatedAt}:${item.state}:${item.move}`).join('|')}`).join('\n')
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Create archive pages. Counts use a separate cheap request; bodies first load only after `open`.
 * @param ctx - a context with the `decisions` Remote mounted.
 * @param catalog - live changes that refresh mounted counts and any opened disclosure.
 * @returns one source per kind and optional thread id.
 */
export function createArchiveSource(ctx: Context, catalog: CatalogSource): ArchiveSource {
  const entries = new Map<string, Entry>()
  const sources = new Map<string, ObservableSnapshot<ArchiveListState>>()
  const entryOf = (scope: ArchiveScope): Entry => {
    const key = keyOf(scope)
    let entry = entries.get(key)
    if (entry === undefined) {
      entry = { scope, state: EMPTY, opened: false, watchers: 0, counting: false, signature: '', listeners: new Set() }
      entries.set(key, entry)
    }
    return entry
  }
  const publish = (entry: Entry, state: ArchiveListState): void => {
    entry.state = state
    for (const listener of [...entry.listeners]) listener()
  }
  const loadCount = (scope: ArchiveScope): void => {
    const entry = entryOf(scope)
    if (entry.counting) return
    entry.counting = true
    entry.signature = liveSignature(catalog.state.getSnapshot(), scope)
    const request = requestOf(scope)
    const settle = (): void => {
      entry.counting = false
      const refresh = entry.watchers > 0 && entry.signature !== liveSignature(catalog.state.getSnapshot(), scope)
      if (refresh) {
        loadCount(scope)
        if (entry.opened) load(scope)
      }
    }
    void Promise.resolve().then(() => ctx.remote.decisions.archivedCount(request)).then((result) => {
      if (result.ok) publish(entry, { ...entry.state, total: result.value[scope.kind] })
      else if (result.error.code === 'gateway/invocation-unavailable') publish(entry, { ...entry.state, status: 'ready', total: 0, items: [] })
      settle()
    }).catch(() => {
      settle()
    })
  }
  const load = (scope: ArchiveScope, cursor?: string): void => {
    const entry = entryOf(scope)
    if (entry.state.status === 'loading' || entry.state.loadingMore) return
    const first = cursor === undefined
    const signature = liveSignature(catalog.state.getSnapshot(), scope)
    const limit = Math.max(20, entry.state.items.length)
    publish(entry, {
      ...entry.state, status: first ? 'loading' : entry.state.status, loadingMore: !first,
      loadError: null, errorPage: null,
    })
    const base = requestOf(scope)
    const request = cursor === undefined ? { ...base, ...entry.state.items.length === 0 ? {} : { limit } } : { ...base, cursor }
    void Promise.resolve().then(() => ctx.remote.decisions.archived(request)).then((result) => {
      if (!result.ok) {
        if (result.error.code === 'gateway/invocation-unavailable') {
          publish(entry, { ...entry.state, status: 'ready', total: 0, items: [], loadingMore: false })
          return
        }
        publish(entry, {
          ...entry.state, status: first ? 'error' : 'ready', loadingMore: false,
          loadError: result.error.message, errorPage: first ? 'first' : 'next',
        })
        if (first && entry.opened && signature !== liveSignature(catalog.state.getSnapshot(), scope)) load(scope)
        return
      }
      const items = first ? result.value.items : [
        ...entry.state.items,
        ...result.value.items.filter(item => !entry.state.items.some(other => other.id === item.id)),
      ]
      const { nextCursor: _previousCursor, ...current } = entry.state
      const ready: ArchiveListState = {
        ...current, status: 'ready', total: result.value.total, items,
        ...(result.value.nextCursor === undefined ? {} : { nextCursor: result.value.nextCursor }),
        loadingMore: false, loadError: null, errorPage: null,
      }
      publish(entry, ready)
      if (first && entry.opened && signature !== liveSignature(catalog.state.getSnapshot(), scope)) load(scope)
    }).catch((error: unknown) => {
      publish(entry, {
        ...entry.state, status: first ? 'error' : 'ready', loadingMore: false,
        loadError: messageOf(error), errorPage: first ? 'first' : 'next',
      })
      if (first && entry.opened && signature !== liveSignature(catalog.state.getSnapshot(), scope)) load(scope)
    })
  }
  return {
    of(scope) {
      const key = keyOf(scope)
      let source = sources.get(key)
      if (source === undefined) {
        source = {
          getSnapshot: () => entryOf(scope).state,
          subscribe: (listener) => {
            const entry = entryOf(scope)
            entry.listeners.add(listener)
            entry.watchers += 1
            if (entry.watchers === 1) loadCount(scope)
            return () => {
              entry.listeners.delete(listener)
              entry.watchers = Math.max(0, entry.watchers - 1)
            }
          },
        }
        sources.set(key, source)
      }
      return source
    },
    open(scope) {
      entryOf(scope).opened = true
      loadCount(scope)
      load(scope)
    },
    close(scope) {
      entryOf(scope).opened = false
    },
    more(scope) {
      const cursor = entryOf(scope).state.nextCursor
      if (cursor !== undefined) load(scope, cursor)
    },
    async restore(scope, itemId) {
      const entry = entryOf(scope)
      if (entry.state.restoring.has(itemId)) return false
      const restoring = new Set(entry.state.restoring).add(itemId)
      const restoreErrors = new Map(entry.state.restoreErrors)
      restoreErrors.delete(itemId)
      publish(entry, { ...entry.state, restoring, restoreErrors })
      let message: string | undefined
      try {
        const result = await ctx.remote.decisions.restore({ itemId })
        if (!result.ok) message = result.error.message
      } catch (error: unknown) {
        message = messageOf(error)
      }
      const pending = new Set(entry.state.restoring)
      pending.delete(itemId)
      const errors = new Map(entry.state.restoreErrors)
      if (message === undefined) errors.delete(itemId)
      else errors.set(itemId, message)
      publish(entry, {
        ...entry.state,
        total: message === undefined ? Math.max(0, entry.state.total - 1) : entry.state.total,
        items: message === undefined ? entry.state.items.filter(item => item.id !== itemId) : entry.state.items,
        restoring: pending, restoreErrors: errors,
      })
      return message === undefined
    },
    start() {
      return catalog.state.subscribe(() => {
        const snapshot = catalog.state.getSnapshot()
        for (const entry of entries.values()) {
          if (entry.watchers === 0 || entry.signature === liveSignature(snapshot, entry.scope)) continue
          loadCount(entry.scope)
          if (entry.opened) load(entry.scope)
        }
      })
    },
  }
}
