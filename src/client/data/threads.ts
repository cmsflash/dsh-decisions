/** Item bodies per thread over `decisions/thread`. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type {} from '../../host/remote-contribution.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ArchivedItemRecord, DecisionItemId, ItemRecord } from '../../host/types.ts'
import type { CatalogSource, CatalogState, DecisionsActions, ThreadBodies, ThreadBodiesState } from '../contract.ts'
import { stopRemovedItemAudio } from './read-aloud.ts'

const EMPTY: ThreadBodiesState = { status: 'loading', view: undefined }
const MAX_CACHED_THREADS = 32

interface Entry {
  state: ThreadBodiesState
  /** What the catalog said about the thread when the latest fetch started. */
  fetched: string
  fetches: number
  readonly listeners: Set<() => void>
  unfollow: (() => void) | undefined
}

function signatureOf(catalog: CatalogState, sessionId: SessionId): string {
  const enabled = catalog.threads.get(sessionId)?.enabled === true
  const items = (catalog.itemsBySession.get(sessionId) ?? []).map(item => `${item.id}@${item.updatedAt}:${item.state}:${item.move}`)
  return [String(enabled), ...items].join('\n')
}

function mergeBodies(
  live: readonly ItemRecord[], previous: readonly ItemRecord[], archived: readonly (ItemRecord | ArchivedItemRecord | null)[],
): ItemRecord[] {
  const records = new Map<DecisionItemId, ItemRecord>(live.map(item => [item.id, item]))
  for (const item of archived) if (item != null) records.set(item.id, item)
  const oldIds = new Set(previous.map(item => item.id))
  return [
    ...previous.flatMap((item): ItemRecord[] => {
      const current = records.get(item.id)
      return current === undefined ? [] : [current]
    }),
    ...live.filter(item => !oldIds.has(item.id)),
  ]
}

/**
 * Create the per-thread body cache.
 * @param ctx - a context in which `remote.decisions` is mounted.
 * @param catalog - the catalog whose summaries say when a thread's bodies are stale.
 * @returns the bodies of threads whose view or page row is open.
 */
export function createThreadBodies(ctx: Context, catalog: CatalogSource, actions?: DecisionsActions): ThreadBodies {
  const entries = new Map<SessionId, Entry>()
  const publish = (entry: Entry, state: ThreadBodiesState): void => {
    entry.state = state
    for (const listener of [...entry.listeners]) listener()
  }
  const fetch = (sessionId: SessionId, entry: Entry): void => {
    const fetchNumber = ++entry.fetches
    const snapshot = catalog.state.getSnapshot()
    entry.fetched = signatureOf(snapshot, sessionId)
    const previous = entry.state.view?.items ?? []
    const reading = (snapshot.itemsBySession.get(sessionId) ?? []).filter(item => item.kind !== 'log')
    // Only finished decisions and dropped items can be absent from `decisions/thread`; live open decisions and live Q&A families come back in full from `decisions/thread`.
    const prefetchedIds = reading
      .filter(item => item.state === 'dropped' || (item.kind === 'decision' && item.move === 'none'))
      .map(item => item.id)
    const prefetchedSet = new Set(prefetchedIds)
    if (entry.state.status !== 'loading') publish(entry, { status: 'loading', view: entry.state.view })
    const readItem = (id: DecisionItemId) => {
      if (actions?.archiveSupported !== true) return ctx.remote.decisions.item(id)
      return ctx.remote.decisions.item({ id, withArchive: true }).then((result) => {
        if (result?.ok === true || result?.error?.code !== 'gateway/bad-request') return result
        return ctx.remote.decisions.item(id)
      })
    }
    void Promise.all([
      ctx.remote.decisions.thread(sessionId),
      ...prefetchedIds.map(readItem),
    ]).then(async ([result, ...prefetched]) => {
      if (entries.get(sessionId) !== entry || entry.fetches !== fetchNumber) return
      if (!result.ok) {
        publish(entry, { status: 'error', view: entry.state.view })
        return
      }
      const liveIds = new Set(result.value.items.map(item => item.id))
      const extraIds = reading.map(item => item.id).filter(id => !liveIds.has(id) && !prefetchedSet.has(id))
      const extra = extraIds.length === 0 ? [] : await Promise.all(extraIds.map(readItem))
      if (entries.get(sessionId) !== entry || entry.fetches !== fetchNumber) return
      const fetchedIds = [...prefetchedIds, ...extraIds]
      const archived = [...prefetched, ...extra]
      const failed = archived.some(item => item?.ok !== true)
      const records = archived.map((item, index) => item?.ok === true ? item.value : previous.find(record => record.id === fetchedIds[index]) ?? null)
      const merged = mergeBodies(result.value.items, previous, records)
      if (actions?.readAloud !== undefined) stopRemovedItemAudio(sessionId, previous, merged, actions.readAloud)
      publish(entry, {
        status: failed ? 'error' : 'ready',
        view: { ...result.value, items: merged },
      })
    }).catch(() => {
      if (entries.get(sessionId) !== entry || entry.fetches !== fetchNumber) return
      publish(entry, { status: 'error', view: entry.state.view })
    })
  }
  const follow = (sessionId: SessionId, entry: Entry): void => {
    entry.unfollow = catalog.state.subscribe(() => {
      const snapshot = catalog.state.getSnapshot()
      if (signatureOf(snapshot, sessionId) !== entry.fetched || (snapshot.status === 'ready' && entry.state.status === 'error')) {
        fetch(sessionId, entry)
      }
    })
  }
  const touch = (sessionId: SessionId, entry: Entry): void => {
    entries.delete(sessionId)
    entries.set(sessionId, entry)
  }
  const evict = (): void => {
    if (entries.size <= MAX_CACHED_THREADS) return
    for (const [id, candidate] of entries) {
      if (entries.size <= MAX_CACHED_THREADS) break
      if (candidate.listeners.size === 0) entries.delete(id)
    }
  }
  const open = (sessionId: SessionId): Entry => {
    const existing = entries.get(sessionId)
    if (existing !== undefined) {
      touch(sessionId, existing)
      if (existing.unfollow === undefined) {
        follow(sessionId, existing)
        if (signatureOf(catalog.state.getSnapshot(), sessionId) !== existing.fetched) fetch(sessionId, existing)
      }
      return existing
    }
    const entry: Entry = { state: EMPTY, fetched: '', fetches: 0, listeners: new Set(), unfollow: undefined }
    entries.set(sessionId, entry)
    follow(sessionId, entry)
    fetch(sessionId, entry)
    return entry
  }
  const sources = new Map<SessionId, ObservableSnapshot<ThreadBodiesState>>()
  return {
    of(sessionId) {
      let source = sources.get(sessionId)
      if (source === undefined) {
        source = {
          getSnapshot: () => entries.get(sessionId)?.state ?? EMPTY,
          subscribe: (listener) => {
            const entry = open(sessionId)
            entry.listeners.add(listener)
            return () => {
              entry.listeners.delete(listener)
              if (entry.listeners.size > 0 || entries.get(sessionId) !== entry) return
              entry.unfollow?.()
              entry.unfollow = undefined
              if (entry.state.status === 'ready' && entry.state.view !== undefined) {
                touch(sessionId, entry)
                evict()
              } else {
                entries.delete(sessionId)
              }
            }
          },
        }
        sources.set(sessionId, source)
      }
      return source
    },
    refresh(sessionId) {
      const entry = entries.get(sessionId)
      if (entry !== undefined && entry.listeners.size > 0) fetch(sessionId, entry)
    },
  }
}
