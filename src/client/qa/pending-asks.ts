/** Transient bottom-composer Q&A asks held in memory until the owning thread records a new question family. */
import { createSnapshotStore, type ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { Instant } from '../../host/types.ts'
import type { CatalogState } from '../contract.ts'

/** One question sent from the Q&A view's bottom composer that the thread has not yet recorded as a Q# family. */
export interface PendingAsk {
  readonly id: string
  readonly text: string
  readonly askedAt: Instant
  /** Highest live Q&A family number present in the thread when this ask was admitted. */
  readonly baselineMaxNumber: number
}

const NO_PENDING_ASKS: readonly PendingAsk[] = []

/** Highest live Q&A family number currently known for a thread in the catalog. */
export function maxLiveQaNumber(catalog: CatalogState, sessionId: SessionId): number {
  let max = 0
  for (const item of catalog.itemsBySession.get(sessionId) ?? []) {
    if (item.kind === 'qa' && item.state === 'live' && item.number > max) max = item.number
  }
  return max
}

/** Per-plugin store holding unrecorded bottom-composer asks by thread. */
export interface PendingAsksStore {
  /** Return an identity-stable observable of one thread's pending asks. */
  of(sessionId: SessionId): ObservableSnapshot<readonly PendingAsk[]>
  /** Append one admitted ask for a thread. */
  add(sessionId: SessionId, text: string, baselineMaxNumber: number, askedAt?: Instant): void
  /** Drop asks fulfilled by a newly recorded live Q&A family in the catalog. */
  reconcile(catalog: CatalogState): void
}

/**
 * Create a scoped store for pending bottom-composer Q&A asks.
 * @returns store methods bound to one mount lifetime (no module-level singleton).
 */
export function createPendingAsksStore(): PendingAsksStore {
  let sequence = 0
  const bySession = new Map<SessionId, ReturnType<typeof createSnapshotStore<readonly PendingAsk[]>>>()
  const sourceOf = (sessionId: SessionId) => {
    let source = bySession.get(sessionId)
    if (source === undefined) {
      source = createSnapshotStore<readonly PendingAsk[]>(NO_PENDING_ASKS)
      bySession.set(sessionId, source)
    }
    return source
  }
  return {
    of: sessionId => sourceOf(sessionId),
    add(sessionId, text, baselineMaxNumber, askedAt = new Date().toISOString()) {
      const trimmed = text.trim()
      if (trimmed === '') return
      sequence += 1
      const source = sourceOf(sessionId)
      source.set([...source.getSnapshot(), { id: `pending-ask:${sequence}`, text: trimmed, askedAt, baselineMaxNumber }])
    },
    reconcile(catalog) {
      for (const [sessionId, source] of bySession) {
        const current = source.getSnapshot()
        if (current.length === 0) continue
        const latest = maxLiveQaNumber(catalog, sessionId)
        const remaining = current.filter(ask => latest <= ask.baselineMaxNumber)
        if (remaining.length !== current.length) source.set(remaining.length === 0 ? NO_PENDING_ASKS : remaining)
      }
    },
  }
}
