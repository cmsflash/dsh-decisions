/** Item bodies per thread over `decisions/thread`. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type {} from '../../host/remote-contribution.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ArchivedItemRecord, DecisionItemId, ItemRecord } from '../../host/types.ts'
import type { CatalogSource, CatalogState, DecisionsActions, ThreadBodies, ThreadBodiesState } from '../contract.ts'

const EMPTY: ThreadBodiesState = { status: 'loading', view: undefined }

interface Entry {
  state: ThreadBodiesState
  /** What the catalog said about the thread when the latest fetch started. */
  fetched: string
  fetches: number
  readonly listeners: Set<() => void>
  readonly unfollow: () => void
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
    const readingIds = (snapshot.itemsBySession.get(sessionId) ?? [])
      .filter(item => item.kind !== 'log').map(item => item.id)
    if (entry.state.status !== 'loading') publish(entry, { status: 'loading', view: entry.state.view })
    void Promise.all([
      ctx.remote.decisions.thread(sessionId),
      ...readingIds.map((id) => {
        if (actions?.archiveSupported !== true) return ctx.remote.decisions.item(id)
        return ctx.remote.decisions.item({ id, withArchive: true }).then((result) => {
          if (result?.ok === true || result?.error?.code !== 'gateway/bad-request') return result
          return ctx.remote.decisions.item(id)
        })
      }),
    ]).then(([result, ...archived]) => {
      if (entries.get(sessionId) !== entry || entry.fetches !== fetchNumber) return
      if (!result.ok) {
        publish(entry, { status: 'error', view: entry.state.view })
        return
      }
      const failed = archived.some(item => item?.ok !== true)
      const records = archived.map((item, index) => item?.ok === true ? item.value : previous.find(record => record.id === readingIds[index]) ?? null)
      publish(entry, {
        status: failed ? 'error' : 'ready',
        view: { ...result.value, items: mergeBodies(result.value.items, previous, records) },
      })
    }).catch(() => {
      if (entries.get(sessionId) !== entry || entry.fetches !== fetchNumber) return
      publish(entry, { status: 'error', view: entry.state.view })
    })
  }
  const open = (sessionId: SessionId): Entry => {
    const entry: Entry = {
      state: EMPTY, fetched: '', fetches: 0, listeners: new Set(),
      unfollow: catalog.state.subscribe(() => {
        const snapshot = catalog.state.getSnapshot()
        if (signatureOf(snapshot, sessionId) !== entry.fetched || (snapshot.status === 'ready' && entry.state.status === 'error')) {
          fetch(sessionId, entry)
        }
      }),
    }
    entries.set(sessionId, entry)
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
            const entry = entries.get(sessionId) ?? open(sessionId)
            entry.listeners.add(listener)
            return () => {
              entry.listeners.delete(listener)
              if (entry.listeners.size > 0 || entries.get(sessionId) !== entry) return
              entry.unfollow()
              entries.delete(sessionId)
            }
          },
        }
        sources.set(sessionId, source)
      }
      return source
    },
    refresh(sessionId) {
      const entry = entries.get(sessionId)
      if (entry !== undefined) fetch(sessionId, entry)
    },
  }
}
