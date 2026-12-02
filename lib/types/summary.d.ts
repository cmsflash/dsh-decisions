/** Catalog rows and whose move an item is, derived from stored records. */
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { DecisionStore } from './store.ts';
import type { ItemRecord, ItemSummary, Move, ThreadRecord, ThreadSummary, ThreadView } from './types.ts';
/**
 * Decide whose move an item is.
 * @param item - a stored item.
 * @returns whose move it is.
 */
export declare function moveOf(item: ItemRecord): Move;
/**
 * Project an item to its catalog row.
 * @param item - a stored item.
 * @param thread - the owning thread's record, for its letters and `qaSeenAt`.
 * @returns the item's catalog row.
 */
export declare function summaryOf(item: ItemRecord, thread: ThreadRecord): ItemSummary;
/**
 * Project a thread record to its catalog row.
 * @param thread - a stored thread record.
 * @returns the thread's catalog row.
 */
export declare function threadSummaryOf(thread: ThreadRecord): ThreadSummary;
/**
 * The body behind `decisions/thread`.
 * @param store - the store.
 * @param sessionId - the thread.
 * @returns the thread's catalog row, `null` when it has no record, and every item body in number order per kind.
 */
export declare function threadView(store: DecisionStore, sessionId: SessionId): ThreadView;
//# sourceMappingURL=summary.d.ts.map