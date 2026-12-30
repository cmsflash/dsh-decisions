/** Optional client bridge to `@dsh-external/dsh-read-aloud`'s `ctx.readAloudClient` service. */
import type { Context } from '@deepseek-ai/cordis'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { DecisionItemId, ItemRecord, ItemSummary, QaEntry } from '../../host/types.ts'
import type { CatalogSource } from '../contract.ts'

/** Source name registered by the Host on `ctx.readAloud`. */
export const READ_ALOUD_SOURCE = 'decisions'

/** Playback status reported by `dsh-read-aloud`. */
export type ReadAloudStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error'

/** Per-session playback snapshot shared by every read-aloud button in that session. */
export interface ReadAloudPlaybackView {
  readonly activeMessageId: string | undefined
  readonly status: ReadAloudStatus
  readonly truncated: boolean
  readonly partLabel?: string
}

/** Natural playback completion event emitted by `dsh-read-aloud`. */
export interface ReadAloudEndedEvent {
  readonly sessionId: string
  readonly key: string
}

/** Structural subset of `@dsh-external/dsh-read-aloud`'s `readAloudClient` service. */
export interface ReadAloudClientLink {
  state(sessionId: string): ObservableSnapshot<ReadAloudPlaybackView>
  sourceKey(source: string, key: string): string
  toggleSource(sessionId: string, source: string, key: string): void
  stopSource(sessionId: string, source: string, key: string): void
  pauseAll?(): void
  stopAll?(): void
  onEnded?(listener: (event: ReadAloudEndedEvent) => void): () => void
}

/** Reactive read-aloud handle passed through view actions and `ReadAloudProvider`. */
export interface ReadAloudSupport {
  readonly client: ObservableSnapshot<ReadAloudClientLink | undefined>
  stopItem(sessionId: SessionId, itemId: DecisionItemId, entryIndices?: readonly number[]): void
  stopEntry(sessionId: SessionId, itemId: DecisionItemId, entryIndex: number): void
  pauseAll?(sessionId?: SessionId): void
  stopKey?(sessionId: SessionId, key: string): void
}

/** Encode one decision core or follow-up/Q&A entry key for the `'decisions'` read-aloud source. */
export function decisionReadAloudKey(itemId: DecisionItemId, entryIndex?: number): string {
  return entryIndex === undefined ? `${itemId}:core` : `${itemId}:entry:${entryIndex}`
}

/** Encode one single-option read-aloud key for the `'decisions'` source. */
export function decisionOptionReadAloudKey(itemId: DecisionItemId, letter: string): string {
  return `${itemId}:option:${letter}`
}

function isReadAloudClient(value: unknown): value is ReadAloudClientLink {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  return typeof candidate.state === 'function'
    && typeof candidate.sourceKey === 'function'
    && typeof candidate.toggleSource === 'function'
    && typeof candidate.stopSource === 'function'
}

/**
 * Subscribe reactively to `ctx.readAloudClient` when `@dsh-external/dsh-read-aloud` is present.
 * @param ctx - Client plugin context.
 * @returns reactive support whose `client` snapshot is `undefined` while read-aloud is absent.
 */
export function createReadAloudSupport(ctx: Context): ReadAloudSupport {
  let current: ReadAloudClientLink | undefined
  const listeners = new Set<() => void>()
  const set = (next: ReadAloudClientLink | undefined): void => {
    current = next
    for (const listener of listeners) listener()
  }
  ctx.inject(['readAloudClient' as never], (inner: Context) => {
    const candidate = inner.get('readAloudClient' as never)
    if (!isReadAloudClient(candidate)) return
    set(candidate)
    inner.effect(() => () => { set(undefined) }, 'decisions: read-aloud client')
  })
  const client: ObservableSnapshot<ReadAloudClientLink | undefined> = {
    getSnapshot: () => current,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
  return {
    client,
    stopItem(sessionId, itemId, entryIndices = []) {
      if (current !== undefined) {
        const prefix = current.sourceKey(READ_ALOUD_SOURCE, `${itemId}:`)
        const active = current.state(sessionId).getSnapshot().activeMessageId
        if (active !== undefined && active.startsWith(prefix)) {
          current.stopSource(sessionId, READ_ALOUD_SOURCE, active.slice(current.sourceKey(READ_ALOUD_SOURCE, '').length))
        }
      }
      current?.stopSource(sessionId, READ_ALOUD_SOURCE, decisionReadAloudKey(itemId))
      for (const index of entryIndices) {
        current?.stopSource(sessionId, READ_ALOUD_SOURCE, decisionReadAloudKey(itemId, index))
      }
    },
    stopEntry(sessionId, itemId, entryIndex) {
      current?.stopSource(sessionId, READ_ALOUD_SOURCE, decisionReadAloudKey(itemId, entryIndex))
    },
    pauseAll(sessionId) {
      if (current === undefined) return
      if (typeof current.pauseAll === 'function') {
        current.pauseAll()
        return
      }
      if (sessionId === undefined) return
      const view = current.state(sessionId).getSnapshot()
      if (view.status !== 'playing' && view.status !== 'loading') return
      const prefix = current.sourceKey(READ_ALOUD_SOURCE, '')
      if (view.activeMessageId !== undefined && view.activeMessageId.startsWith(prefix)) {
        current.toggleSource(sessionId, READ_ALOUD_SOURCE, view.activeMessageId.slice(prefix.length))
      }
    },
    stopKey(sessionId, key) {
      current?.stopSource(sessionId, READ_ALOUD_SOURCE, key)
    },
  }
}

function isLiveItem(item: ItemSummary | ItemRecord): boolean {
  return (item.kind === 'decision' && item.state === 'open')
    || (item.kind === 'qa' && item.state === 'live')
}

function isLiveEntry(entry: QaEntry): boolean {
  return entry.dropped === undefined && entry.archivedAt === undefined
}

function entriesOf(item: ItemRecord): readonly QaEntry[] {
  return item.kind === 'decision' ? item.followUps : item.kind === 'qa' ? item.entries : []
}

/**
 * Stop playback for any decision or Q&A family that leaves the open/live catalog state.
 * @param catalog - shared catalog source over `decisions/follow`.
 * @param readAloud - read-aloud support handle.
 * @returns unsubscribe function.
 */
export function watchCatalogReadAloud(catalog: CatalogSource, readAloud: ReadAloudSupport): () => void {
  let previous = catalog.state.getSnapshot()
  return catalog.state.subscribe(() => {
    const next = catalog.state.getSnapshot()
    for (const [sessionId, rows] of previous.itemsBySession) {
      const nextById = new Map((next.itemsBySession.get(sessionId) ?? []).map(row => [row.id, row]))
      for (const row of rows) {
        if (!isLiveItem(row)) continue
        const updated = nextById.get(row.id)
        if (updated === undefined || !isLiveItem(updated)) readAloud.stopItem(sessionId, row.id)
      }
    }
    previous = next
  })
}

/**
 * Stop playback for items or entries that ceased to be live between two snapshots of a thread's bodies.
 * @param sessionId - owning thread id.
 * @param previous - item bodies before the update.
 * @param next - item bodies after the update.
 * @param readAloud - read-aloud support handle.
 */
export function stopRemovedItemAudio(
  sessionId: SessionId,
  previous: readonly ItemRecord[],
  next: readonly ItemRecord[],
  readAloud: ReadAloudSupport,
): void {
  const nextById = new Map(next.map(item => [item.id, item]))
  for (const prev of previous) {
    const updated = nextById.get(prev.id)
    if (isLiveItem(prev) && (updated === undefined || !isLiveItem(updated))) {
      readAloud.stopItem(sessionId, prev.id)
      continue
    }
    if (updated === undefined) continue
    const nextEntries = new Map(entriesOf(updated).map(entry => [entry.index, entry]))
    for (const entry of entriesOf(prev)) {
      if (!isLiveEntry(entry)) continue
      const currentEntry = nextEntries.get(entry.index)
      if (currentEntry === undefined || !isLiveEntry(currentEntry)) {
        readAloud.stopEntry(sessionId, prev.id, entry.index)
      }
    }
  }
}
