/** The catalog source over `decisions/follow`. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {} from '../../host/remote-contribution.ts'
import type { DecisionsFollowFrame, ItemRecord, ItemSummary, ThreadSummary, UrgencyTier } from '../../host/types.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { CatalogSource, CatalogState } from '../contract.ts'

const EMPTY: CatalogState = { status: 'loading', threads: new Map(), itemsBySession: new Map() }

const NO_ITEMS: readonly ItemSummary[] = []

const URGENCY_RANK: Readonly<Record<UrgencyTier, number>> = { now: 0, soon: 1, no_clock: 2, low: 3 }

const NO_URGENCY_RANK = 4

const REOPEN_BASE_MS = 1_000
const REOPEN_MAX_MS = 5_000

/**
 * Rank an urgency tier for sorting.
 * @param tier - the tier, or `undefined` for an item without one.
 * @returns 0 for the most urgent tier; an item without a tier sorts last.
 */
export function urgencyRank(tier: UrgencyTier | undefined): number {
  return tier === undefined ? NO_URGENCY_RANK : URGENCY_RANK[tier]
}

/**
 * Check the Host-supplied archive fields rather than infer them from a summary's move.
 * @param item - a readable record or catalog summary.
 * @returns whether actual archive fields are present.
 */
export function isArchived(item: ItemRecord | ItemSummary): boolean {
  return 'archivedAt' in item && 'archivedReason' in item
}

function withItems(
  state: CatalogState, sessionId: SessionId, change: (items: readonly ItemSummary[]) => readonly ItemSummary[],
): CatalogState {
  const itemsBySession = new Map(state.itemsBySession)
  const next = change(state.itemsBySession.get(sessionId) ?? NO_ITEMS)
  if (next.length === 0) itemsBySession.delete(sessionId)
  else itemsBySession.set(sessionId, next)
  return { ...state, itemsBySession }
}

/**
 * Apply one frame of `decisions/follow`.
 * @param state - the catalog before the frame.
 * @param frame - the frame.
 * @returns the catalog after the frame; `state` itself when the frame removes something the catalog does not hold.
 */
export function applyFrame(state: CatalogState, frame: DecisionsFollowFrame): CatalogState {
  switch (frame.type) {
    case 'baseline': {
      const threads = new Map<SessionId, ThreadSummary>(frame.threads.map(thread => [thread.sessionId, thread]))
      const liveIds = new Set(frame.items.map(item => item.id))
      const itemsBySession = new Map<SessionId, ItemSummary[]>()
      for (const item of frame.items) {
        const items = itemsBySession.get(item.sessionId)
        if (items === undefined) itemsBySession.set(item.sessionId, [item])
        else items.push(item)
      }
      for (const [sessionId, rows] of state.itemsBySession) {
        // Holding the visit's finished projection does not infer that the Host archived it.
        const held = rows.filter(item => item.move === 'none' && !liveIds.has(item.id))
        if (held.length > 0) itemsBySession.set(sessionId, [...(itemsBySession.get(sessionId) ?? []), ...held])
      }
      return { status: 'ready', threads, itemsBySession }
    }
    case 'item': {
      const { item } = frame
      return withItems(state, item.sessionId, (items) => {
        const at = items.findIndex(other => other.id === item.id)
        return at === -1 ? [...items, item] : items.with(at, item)
      })
    }
    case 'item-removed':
      if (state.itemsBySession.get(frame.sessionId)?.some(item => item.id === frame.id) !== true) return state
      return withItems(state, frame.sessionId, items => items.filter(item => item.id !== frame.id))
    case 'thread':
      return { ...state, threads: new Map(state.threads).set(frame.thread.sessionId, frame.thread) }
    case 'thread-removed': {
      if (!state.threads.has(frame.sessionId)) return state
      const threads = new Map(state.threads)
      threads.delete(frame.sessionId)
      return { ...state, threads }
    }
    /* v8 ignore next 2 -- closed union guard */
    default:
      return frame satisfies never
  }
}

/**
 * List the decisions of one thread that wait on the user.
 * @param state - the catalog.
 * @param sessionId - the thread.
 * @returns its decisions whose move is the user's, most urgent first, then by number.
 */
export function waitingOnUser(state: CatalogState, sessionId: SessionId): ItemSummary[] {
  return (state.itemsBySession.get(sessionId) ?? NO_ITEMS)
    .filter(item => item.kind === 'decision' && item.move === 'user')
    .sort((a, b) => urgencyRank(a.urgency) - urgencyRank(b.urgency) || a.number - b.number)
}

/**
 * List the open decisions listed for one thread, whether the user or the thread owes the next step.
 * @param state - the catalog.
 * @param sessionId - the thread.
 * @returns its open decisions, most urgent first, then by number.
 */
export function listedOpenDecisions(state: CatalogState, sessionId: SessionId): ItemSummary[] {
  return (state.itemsBySession.get(sessionId) ?? NO_ITEMS)
    .filter(item => item.kind === 'decision' && item.state === 'open')
    .sort((a, b) => urgencyRank(a.urgency) - urgencyRank(b.urgency) || a.number - b.number)
}

/**
 * List one thread's live question families.
 * @param state - the catalog.
 * @param sessionId - the thread.
 * @param archived - whether the thread is archived; an archived thread has no live families for these counts.
 * @returns each live family once, never its individual follow-ups.
 */
export function liveQuestions(state: CatalogState, sessionId: SessionId, archived = false): readonly ItemSummary[] {
  if (archived) return NO_ITEMS
  return (state.itemsBySession.get(sessionId) ?? NO_ITEMS).filter(item => item.kind === 'qa' && item.state === 'live')
}

/**
 * Count one thread's live families with an answer the user has not opened.
 * @param state - the catalog.
 * @param sessionId - the thread.
 * @param archived - whether the thread is archived.
 * @returns the number of live families whose `unseenAnswer` flag is set.
 */
export function newAnswerCount(state: CatalogState, sessionId: SessionId, archived = false): number {
  return liveQuestions(state, sessionId, archived).filter(item => item.unseenAnswer === true).length
}

/**
 * Tell whether a thread holds an answer the user has not opened.
 * @param state - the catalog.
 * @param sessionId - the thread.
 * @returns whether any question family of the thread has an answer newer than the user's last visit to its Q&A view.
 */
export function hasUnseenAnswer(state: CatalogState, sessionId: SessionId): boolean {
  return newAnswerCount(state, sessionId) > 0
}

/**
 * Create the catalog source.
 * @param ctx - a context in which `remote.decisions` is mounted.
 * @returns the one catalog every surface of the page reads.
 */
export function createCatalogSource(ctx: Context): CatalogSource {
  const state = createSnapshotStore<CatalogState>(EMPTY)
  let active: { readonly stop: () => void; users: number } | undefined
  const follow = (): (() => void) => {
    let disposed = false
    let stream: { dispose(): Promise<void> } | undefined
    let cancelDelay: (() => void) | undefined
    const isDisposed = (): boolean => disposed
    const fail = (): void => { state.set({ ...state.getSnapshot(), status: 'error' }) }
    void (async () => {
      let failures = 0
      while (!isDisposed()) {
        const current = ctx.remote.$stream<DecisionsFollowFrame>({
          name: 'Decisions catalog',
          open: signal => ctx.remote.decisions.follow(signal),
          ended: () => new Error('Decisions catalog stream ended'),
          carrierFailed: fail,
        })
        stream = current
        try {
          for await (const item of current) {
            state.set(applyFrame(state.getSnapshot(), item.value))
            if (item.value.type === 'baseline') {
              item.accept()
              failures = 0
            }
          }
        } catch {
          if (!isDisposed()) fail()
        } finally {
          await current.dispose()
          stream = undefined
        }
        if (isDisposed()) break
        // The unrecorded offline stream fails twice before the Host returns. Retry every terminal failure, including
        // a disabled bundle's, with capped back-off so neither case spins.
        const delay = Math.min(REOPEN_BASE_MS * 2 ** failures++, REOPEN_MAX_MS)
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            cancelDelay = undefined
            resolve()
          }, delay)
          cancelDelay = () => {
            clearTimeout(timer)
            cancelDelay = undefined
            resolve()
          }
        })
      }
    })()
    return () => {
      disposed = true
      cancelDelay?.()
      void stream?.dispose()
    }
  }
  return {
    state,
    start: () => {
      const current = active ??= { stop: follow(), users: 0 }
      current.users += 1
      let released = false
      return () => {
        if (released) return
        released = true
        current.users -= 1
        if (current.users > 0) return
        active = undefined
        current.stop()
      }
    },
  }
}
