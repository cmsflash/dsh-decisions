/** Item bodies per thread over `decisions/thread`. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type {} from '@dsh-external/dsh-decisions/remote'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { CatalogSource, CatalogState, ThreadBodies, ThreadBodiesState } from '../contract.ts'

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
  const items = (catalog.itemsBySession.get(sessionId) ?? []).map(item => `${item.id}@${item.updatedAt}`)
  return [String(enabled), ...items].join('\n')
}

/**
 * Create the per-thread body cache.
 * @param ctx - a context in which `remote.decisions` is mounted.
 * @param catalog - the catalog whose summaries say when a thread's bodies are stale.
 * @returns the bodies of threads whose view or page row is open.
 */
export function createThreadBodies(ctx: Context, catalog: CatalogSource): ThreadBodies {
  const entries = new Map<SessionId, Entry>()
  const publish = (entry: Entry, state: ThreadBodiesState): void => {
    entry.state = state
    for (const listener of [...entry.listeners]) listener()
  }
  const fetch = (sessionId: SessionId, entry: Entry): void => {
    const fetchNumber = ++entry.fetches
    entry.fetched = signatureOf(catalog.state.getSnapshot(), sessionId)
    if (entry.state.status !== 'loading') publish(entry, { status: 'loading', view: entry.state.view })
    void ctx.remote.decisions.thread(sessionId).then((result) => {
      if (entries.get(sessionId) !== entry || entry.fetches !== fetchNumber) return
      publish(entry, result.ok ? { status: 'ready', view: result.value } : { status: 'error', view: entry.state.view })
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
