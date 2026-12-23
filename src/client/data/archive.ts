/** On-demand archived item pages, cheap archive counts, and restore operations. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type {} from '../../host/remote-contribution.ts'
import type { ArchivedItemRecord } from '../../host/types.ts'
import type { ArchiveListState, ArchiveScope, ArchiveSource, CatalogSource, CatalogState } from '../contract.ts'
import { EMPTY } from '../archive/state.ts'
import { archiveFailureCode } from '../shared/archive-failure.ts'

interface Entry {
  readonly scope: ArchiveScope
  state: ArchiveListState
  opened: boolean
  watchers: number
  countRequest: ArchiveScope | undefined
  signature: string | undefined
  readonly listeners: Set<() => void>
}

function keyOf(scope: ArchiveScope): string {
  return `${scope.kind}:${scope.sessionId ?? ''}`
}

function liveSignature(state: CatalogState, scope: ArchiveScope): string {
  if (scope.sessionId !== undefined) {
    return (state.itemsBySession.get(scope.sessionId) ?? [])
      .map(item => `${item.id}@${item.updatedAt}:${item.state}:${item.move}`).join('|')
  }
  return [...state.itemsBySession].map(([sessionId, items]) =>
    `${sessionId}:${items.map(item => `${item.id}@${item.updatedAt}:${item.state}:${item.move}`).join('|')}`).join('\n')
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
  let enabled = false
  let probing = false
  let probeQueued = false
  let connection = 0
  let stop: (() => void) | undefined
  let lastStatus: CatalogState['status'] = catalog.state.getSnapshot().status
  const entryOf = (scope: ArchiveScope): Entry => {
    const key = keyOf(scope)
    let entry = entries.get(key)
    if (entry === undefined) {
      entry = {
        scope, state: { ...EMPTY, supported: enabled }, opened: false, watchers: 0,
        countRequest: undefined, signature: undefined, listeners: new Set(),
      }
      entries.set(key, entry)
    }
    return entry
  }
  const publish = (entry: Entry, state: ArchiveListState): void => {
    entry.state = state
    for (const listener of [...entry.listeners]) listener()
  }
  const support = (supported: boolean): void => {
    enabled = supported
    for (const entry of entries.values()) {
      if (!supported) {
        entry.countRequest = undefined
        entry.signature = undefined
        publish(entry, { ...entry.state, supported, status: 'ready', total: 0 })
      } else publish(entry, { ...entry.state, supported })
    }
  }
  const probe = (): void => {
    if (probing) {
      probeQueued = true
      return
    }
    probing = true
    const currentConnection = connection
    void Promise.resolve().then(() => ctx.remote.decisions.archivedCount({ kind: 'decision' })).then((result) => {
      if (currentConnection !== connection) return
      support(result.ok)
      if (result.ok) {
        for (const entry of entries.values()) {
          if (entry.watchers > 0) loadCount(entry.scope)
          if (entry.opened) refresh(entry.scope)
        }
      }
    }).catch(() => { if (currentConnection === connection) support(false) }).finally(() => {
      probing = false
      if (probeQueued) {
        probeQueued = false
        probe()
      }
    })
  }
  const loadCount = (scope: ArchiveScope): void => {
    const entry = entryOf(scope)
    if (entry.countRequest !== undefined || !enabled) return
    const request = { ...scope }
    const signature = liveSignature(catalog.state.getSnapshot(), scope)
    entry.countRequest = request
    entry.signature = signature
    void Promise.resolve().then(() => ctx.remote.decisions.archivedCount(request))
      .catch((error: unknown) => ({ ok: false as const, error }))
      .then((result) => {
        if (entry.countRequest !== request) return
        entry.countRequest = undefined
        if (result.ok) publish(entry, { ...entry.state, total: result.value[scope.kind] })
        else if (archiveFailureCode(result.error) === 'gateway/invocation-unavailable') {
          support(false)
          return
        } else entry.signature = undefined
        // A failed count is stale for the next visit, but only a newer catalog warrants another request now.
        if (entry.watchers > 0 && signature !== liveSignature(catalog.state.getSnapshot(), scope)) {
          loadCount(scope)
          if (entry.opened) load(scope)
        }
      })
  }
  const load = (scope: ArchiveScope, cursor?: string): void => {
    const entry = entryOf(scope)
    if (!enabled || entry.state.status === 'loading' || entry.state.loadingMore) return
    const first = cursor === undefined
    const signature = liveSignature(catalog.state.getSnapshot(), scope)
    const limit = Math.max(20, entry.state.items.length)
    publish(entry, {
      ...entry.state, status: first ? 'loading' : entry.state.status, loadingMore: !first,
      loadError: null, errorPage: null,
    })
    const request = cursor === undefined ? { ...scope, ...entry.state.items.length === 0 ? {} : { limit } } : { ...scope, cursor }
    void Promise.resolve().then(() => ctx.remote.decisions.archived(request)).then((result) => {
      if (!result.ok) {
        if (result.error.code === 'gateway/invocation-unavailable') {
          entry.countRequest = undefined
          publish(entry, { ...entry.state, status: 'ready', total: 0, items: [], loadingMore: false })
          return
        }
        publish(entry, {
          ...entry.state, status: first ? 'error' : 'ready', loadingMore: false,
          loadError: result.error.code, errorPage: first ? 'first' : 'next',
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
        loadError: archiveFailureCode(error), errorPage: first ? 'first' : 'next',
      })
      if (first && entry.opened && signature !== liveSignature(catalog.state.getSnapshot(), scope)) load(scope)
    })
  }
  const refresh = (scope: ArchiveScope): void => {
    const entry = entryOf(scope)
    if (!enabled || entry.state.status === 'loading' || entry.state.loadingMore) return
    const wanted = entry.state.items.length
    if (wanted === 0) {
      load(scope)
      return
    }
    publish(entry, { ...entry.state, status: 'loading' })
    void (async () => {
      const items: ArchivedItemRecord[] = []
      let cursor: string | undefined
      let total = wanted
      let nextCursor: string | undefined
      do {
        const request = {
          ...scope, limit: Math.min(50, Math.max(20, wanted)),
          ...(cursor === undefined ? {} : { cursor }),
        }
        const result = await ctx.remote.decisions.archived(request)
        if (!result.ok) throw new Error(result.error.code)
        items.push(...result.value.items)
        total = result.value.total
        nextCursor = result.value.nextCursor
        cursor = nextCursor
      } while (nextCursor !== undefined && items.length < wanted)
      const { nextCursor: _previousCursor, ...current } = entry.state
      publish(entry, {
        ...current, status: 'ready', total, items,
        ...(nextCursor === undefined ? {} : { nextCursor }), loadingMore: false, loadError: null, errorPage: null,
      })
    })().catch((error: unknown) => {
      publish(entry, { ...entry.state, status: 'error', loadingMore: false, loadError: archiveFailureCode(error), errorPage: 'first' })
    })
  }
  const ensureStarted = (): (() => void) => {
    if (stop !== undefined) return stop
    probe()
    stop = catalog.state.subscribe(() => {
      const snapshot = catalog.state.getSnapshot()
      if (snapshot.status === 'error') {
        if (lastStatus !== 'error') {
          connection += 1
          support(false)
        }
        lastStatus = snapshot.status
        return
      }
      if (snapshot.status === 'ready' && lastStatus === 'error') probe()
      lastStatus = snapshot.status
      if (!enabled) return
      for (const entry of entries.values()) {
        if (entry.watchers === 0 || entry.signature === liveSignature(snapshot, entry.scope)) continue
        loadCount(entry.scope)
        if (entry.opened) refresh(entry.scope)
      }
    })
    return stop
  }
  const source: ArchiveSource = {
    get supported() { return enabled },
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
            ensureStarted()
            if (entry.watchers === 1 && entry.signature !== liveSignature(catalog.state.getSnapshot(), scope)) {
              loadCount(scope)
            }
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
      ensureStarted()
      entryOf(scope).opened = true
      if (!enabled) return
      loadCount(scope)
      load(scope)
    },
    close(scope) {
      entryOf(scope).opened = false
    },
    more(scope) {
      if (!enabled) return
      const cursor = entryOf(scope).state.nextCursor
      if (cursor !== undefined) load(scope, cursor)
    },
    async restore(scope, itemId) {
      if (!enabled) return false
      const entry = entryOf(scope)
      if (entry.state.restoring.has(itemId)) return false
      const restoring = new Set(entry.state.restoring).add(itemId)
      const restoreErrors = new Map(entry.state.restoreErrors)
      restoreErrors.delete(itemId)
      publish(entry, { ...entry.state, restoring, restoreErrors })
      let message: string | undefined
      try {
        const answerOnly = entry.state.items.find(item => item.id === itemId)?.answerOnly
        const result = await ctx.remote.decisions.restore({ itemId, ...answerOnly ? { answerOnly } : {} })
        if (!result.ok) message = result.error.code ?? 'gateway/internal'
      } catch (error: unknown) {
        message = archiveFailureCode(error) ?? 'gateway/internal'
      }
      const pending = new Set(entry.state.restoring)
      pending.delete(itemId)
      const errors = new Map(entry.state.restoreErrors)
      if (message === undefined) errors.delete(itemId)
      else errors.set(itemId, message)
      publish(entry, {
        ...entry.state,
        items: message === undefined ? entry.state.items.filter(item => item.id !== itemId) : entry.state.items,
        restoring: pending, restoreErrors: errors,
      })
      if (message === undefined) loadCount(scope)
      return message === undefined
    },
    start() {
      return ensureStarted()
    },
  }
  return source
}
