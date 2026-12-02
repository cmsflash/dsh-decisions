/** The catalog source over `decisions/follow`. */
import type { Context } from '@deepseek-ai/cordis';
import type { DecisionsFollowFrame, ItemRecord, ItemSummary, UrgencyTier } from '../../host/types.ts';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { CatalogSource, CatalogState } from '../contract.ts';
/**
 * Rank an urgency tier for sorting.
 * @param tier - the tier, or `undefined` for an item without one.
 * @returns 0 for the most urgent tier; an item without a tier sorts last.
 */
export declare function urgencyRank(tier: UrgencyTier | undefined): number;
/**
 * Tell whether a summary or body is on its final frame out of the live table.
 * @param item - a live row or the final archived copy of one already listed.
 * @returns whether archive fields are present; fresh baselines never carry such a row.
 */
export declare function isArchived(item: ItemRecord | ItemSummary): boolean;
/**
 * Apply one frame of `decisions/follow`.
 * @param state - the catalog before the frame.
 * @param frame - the frame.
 * @returns the catalog after the frame; `state` itself when the frame removes something the catalog does not hold.
 */
export declare function applyFrame(state: CatalogState, frame: DecisionsFollowFrame): CatalogState;
/**
 * List the decisions of one thread that wait on the user.
 * @param state - the catalog.
 * @param sessionId - the thread.
 * @returns its decisions whose move is the user's, most urgent first, then by number.
 */
export declare function waitingOnUser(state: CatalogState, sessionId: SessionId): ItemSummary[];
/**
 * List the open decisions listed for one thread, whether the user or the thread owes the next step.
 * @param state - the catalog.
 * @param sessionId - the thread.
 * @returns its open decisions, most urgent first, then by number.
 */
export declare function listedOpenDecisions(state: CatalogState, sessionId: SessionId): ItemSummary[];
/**
 * List one thread's live question families.
 * @param state - the catalog.
 * @param sessionId - the thread.
 * @param archived - whether the thread is archived; an archived thread has no live families for these counts.
 * @returns each live family once, never its individual follow-ups.
 */
export declare function liveQuestions(state: CatalogState, sessionId: SessionId, archived?: boolean): readonly ItemSummary[];
/**
 * Count one thread's live families with an answer the user has not opened.
 * @param state - the catalog.
 * @param sessionId - the thread.
 * @param archived - whether the thread is archived.
 * @returns the number of live families whose `unseenAnswer` flag is set.
 */
export declare function newAnswerCount(state: CatalogState, sessionId: SessionId, archived?: boolean): number;
/**
 * Tell whether a thread holds an answer the user has not opened.
 * @param state - the catalog.
 * @param sessionId - the thread.
 * @returns whether any question family of the thread has an answer newer than the user's last visit to its Q&A view.
 */
export declare function hasUnseenAnswer(state: CatalogState, sessionId: SessionId): boolean;
/**
 * Create the catalog source.
 * @param ctx - a context in which `remote.decisions` is mounted.
 * @returns the one catalog every surface of the page reads.
 */
export declare function createCatalogSource(ctx: Context): CatalogSource;
//# sourceMappingURL=catalog.d.ts.map