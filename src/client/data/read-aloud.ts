/** Optional client bridge to `@dsh-external/dsh-read-aloud`'s `ctx.readAloudClient` service. */
import type { Context } from '@deepseek-ai/cordis'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { DecisionItemId } from '../../host/types.ts'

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

/** Structural subset of `@dsh-external/dsh-read-aloud`'s `readAloudClient` service. */
export interface ReadAloudClientLink {
  state(sessionId: string): ObservableSnapshot<ReadAloudPlaybackView>
  sourceKey(source: string, key: string): string
  toggleSource(sessionId: string, source: string, key: string): void
  stopSource(sessionId: string, source: string, key: string): void
}

/** Reactive read-aloud handle passed through view actions and `ReadAloudProvider`. */
export interface ReadAloudSupport {
  readonly client: ObservableSnapshot<ReadAloudClientLink | undefined>
  stopItem(sessionId: SessionId, itemId: DecisionItemId, entryIndices?: readonly number[]): void
  stopEntry(sessionId: SessionId, itemId: DecisionItemId, entryIndex: number): void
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
      current?.stopSource(sessionId, READ_ALOUD_SOURCE, decisionReadAloudKey(itemId))
      for (const index of entryIndices) {
        current?.stopSource(sessionId, READ_ALOUD_SOURCE, decisionReadAloudKey(itemId, index))
      }
    },
    stopEntry(sessionId, itemId, entryIndex) {
      current?.stopSource(sessionId, READ_ALOUD_SOURCE, decisionReadAloudKey(itemId, entryIndex))
    },
  }
}
