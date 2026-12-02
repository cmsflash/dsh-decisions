/** The frames of `decisions/follow`. */
import { isDeepStrictEqual } from 'node:util'
import type { DecisionStore, StoreChange } from './store.ts'
import { summaryOf, threadSummaryOf } from './summary.ts'
import type { DecisionItemId, DecisionsFollowFrame, ItemRecord, ItemSummary } from './types.ts'

/**
 * Follow every stored change as catalog frames.
 * @param store - the store whose changes are followed.
 * @param signal - ends the stream when aborted.
 * @returns one baseline frame, then one frame per stored change in write order.
 */
export async function* followFrames(store: DecisionStore, signal: AbortSignal): AsyncIterable<DecisionsFollowFrame> {
  if (signal.aborted) return
  const sent = new Map<DecisionItemId, ItemSummary>()
  const queue: DecisionsFollowFrame[] = []
  let wake = Promise.withResolvers<undefined>()
  const summarize = (item: ItemRecord): ItemSummary => {
    const summary = summaryOf(item, store.threadOrDefault(item.sessionId))
    sent.set(item.id, summary)
    return summary
  }
  const onChange = (change: StoreChange): void => {
    if (change.thread !== undefined) {
      queue.push({ type: 'thread', thread: threadSummaryOf(change.thread) })
      // A thread's letters and `qaSeenAt` are part of its items' rows.
      for (const item of store.items(change.thread.sessionId)) {
        const before = sent.get(item.id)
        const after = summarize(item)
        if (!isDeepStrictEqual(before, after)) queue.push({ type: 'item', item: after })
      }
    }
    if (change.item !== undefined) queue.push({ type: 'item', item: summarize(change.item) })
    if (change.archivedItem !== undefined) {
      if (change.archivedItem.archivedReason === 'user') {
        sent.delete(change.archivedItem.id)
        queue.push({ type: 'item-removed', id: change.archivedItem.id, sessionId: change.archivedItem.sessionId })
      } else {
        queue.push({ type: 'item', item: summarize(change.archivedItem) })
      }
    }
    if (change.removedItem !== undefined) {
      sent.delete(change.removedItem.id)
      queue.push({ type: 'item-removed', id: change.removedItem.id, sessionId: change.removedItem.sessionId })
    }
    wake.resolve(undefined)
  }
  const onAbort = (): void => { wake.resolve(undefined) }
  const unsubscribe = store.onChange(onChange)
  signal.addEventListener('abort', onAbort, { once: true })
  try {
    yield { type: 'baseline', threads: store.threads().map(threadSummaryOf), items: store.allItems().map(summarize) }
    while (!signal.aborted) {
      const frame = queue.shift()
      if (frame === undefined) {
        wake = Promise.withResolvers<undefined>()
        await wake.promise
      } else {
        yield frame
      }
    }
  } finally {
    unsubscribe()
    signal.removeEventListener('abort', onAbort)
  }
}
