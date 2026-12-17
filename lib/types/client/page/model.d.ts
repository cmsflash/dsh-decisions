/** Pure catalog derivations for the page across threads. */
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client';
import type { ArchivedItemRecord, ItemSummary, QaFamilyRecord } from '../../host/types.ts';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { CatalogState } from '../contract.ts';
/** Which open decisions the page lists. */
export type DecisionFilter = 'waiting' | 'all';
/** One thread heading and the open decisions below it. */
export interface DecisionGroup {
    readonly sessionId: SessionId;
    readonly title: string;
    readonly depth: number;
    readonly items: readonly ItemSummary[];
}
/** Loaded archived records grouped under the same thread nesting as live rows. */
export interface ArchiveRecordGroup {
    readonly sessionId: SessionId;
    readonly title: string;
    readonly depth: number;
    readonly items: readonly ArchivedItemRecord[];
}
/** Exact open-decision totals for the page heading. */
export interface OpenTotals {
    readonly decisions: number;
    readonly threads: number;
    readonly reports: number;
}
/**
 * Add the listed items to what a visit has seen.
 * @param seen - ids seen so far.
 * @param groups - the groups now listed.
 * @returns `seen` itself when nothing is new, so a caller can store the result without looping.
 */
export declare function seenWith(seen: ReadonlySet<string>, groups: readonly DecisionGroup[]): ReadonlySet<string>;
/**
 * Count every non-archived open decision and how many wait on a Report.
 * @param state - the shared catalog.
 * @param archived - archived thread ids.
 * @returns totals independently of the current list filter.
 */
export declare function openTotals(state: CatalogState, archived: ReadonlySet<SessionId>): OpenTotals;
/**
 * Count non-archived open decisions waiting on the user across every thread.
 * @param state - the shared catalog.
 * @param archived - archived thread ids.
 * @returns individual decisions whose move is `user` outside archived threads.
 */
export declare function waitingOnUserCount(state: CatalogState, archived: ReadonlySet<SessionId>): number;
/**
 * Resolve one thread's display title without inventing a stored value.
 * @param sessions - session list snapshot.
 * @param sessionId - the thread.
 * @returns explicit title, fallback display title, then the id.
 */
export declare function pageThreadTitle(sessions: SessionListState, sessionId: SessionId): string;
/**
 * Group loaded archive pages by thread without changing their within-thread order.
 * @param records - the loaded records, newest first.
 * @param sessions - sidebar order and titles.
 * @param parents - sidebar child-to-parent links.
 * @returns one group per thread, nested whenever its parent also has loaded records.
 */
export declare function archivedItemGroups(records: readonly ArchivedItemRecord[], sessions: SessionListState, parents: Readonly<Record<SessionId, SessionId>>): ArchiveRecordGroup[];
/**
 * Group open decisions under their threads, retaining sidebar order and parent nesting where both rows have items.
 * @param state - the shared catalog.
 * @param sessions - session order and titles.
 * @param parents - sidebar child-to-parent links.
 * @param archived - archived thread ids.
 * @param filter - user-move items only, or every open item.
 * @param seen - ids of the decisions this visit already listed under the filter; they keep their rows once answered,
 *   dropped or handed to the thread.
 * @returns groups in flattened depth-first display order; cycles and missing parents stay at the top level.
 */
export declare function decisionGroups(state: CatalogState, sessions: SessionListState, parents: Readonly<Record<SessionId, SessionId>>, archived: ReadonlySet<SessionId>, filter: DecisionFilter, seen?: ReadonlySet<string>): DecisionGroup[];
/**
 * Find every descendant of one Manager in child-to-parent links, with cycles bounded.
 * @param parents - sidebar child-to-parent links.
 * @param sessionId - Manager whose descendants are wanted.
 * @returns descendants in link order, each once.
 */
export declare function nestedSessionIds(parents: Readonly<Record<SessionId, SessionId>>, sessionId: SessionId): SessionId[];
/**
 * Build the open-decision groups a Manager's Include Reports panel renders.
 * @param state - the shared catalog.
 * @param sessions - thread titles.
 * @param parents - sidebar child-to-parent links.
 * @param archived - archived thread ids excluded from the panel.
 * @param sessionId - the Manager.
 * @param seen - ids of the decisions this visit already listed; they keep their places once answered or dropped.
 * @returns one group per Report holding listed decisions.
 */
export declare function reportGroups(state: CatalogState, sessions: SessionListState, parents: Readonly<Record<SessionId, SessionId>>, archived: ReadonlySet<SessionId>, sessionId: SessionId, seen?: ReadonlySet<string>): DecisionGroup[];
/**
 * List archived threads' open decisions and live Q&A summaries.
 * @param state - the shared catalog.
 * @param archived - archived thread ids.
 * @param seen - ids of the items this visit already listed; they keep their rows once dropped.
 * @returns archived open items grouped under their thread heading in catalog order.
 */
export declare function archivedGroups(state: CatalogState, archived: ReadonlySet<SessionId>, seen?: ReadonlySet<string>): DecisionGroup[];
/**
 * List non-archived threads holding live question families.
 * @param state - the shared catalog.
 * @param archived - archived thread ids.
 * @returns session ids in catalog order.
 */
export declare function qaSessionIds(state: CatalogState, archived: ReadonlySet<SessionId>): SessionId[];
/** Exact live-question totals for the Q&A page heading. */
export interface QaTotals {
    readonly questions: number;
    readonly threads: number;
    readonly withNewAnswers: number;
}
/**
 * Count all non-archived live families and those with an answer the user has not opened, independently of text filtering.
 * @param state - the shared catalog.
 * @param archived - archived thread ids.
 * @returns one entry per thread with live families, with families counted once rather than their follow-ups.
 */
export declare function qaTotals(state: CatalogState, archived: ReadonlySet<SessionId>): QaTotals;
/**
 * Test a whole Q&A family against the page's text filter.
 * @param item - one live family.
 * @param query - user-entered text; surrounding whitespace and case are ignored.
 * @returns whether any question or answer contains the query.
 */
export declare function qaMatches(item: QaFamilyRecord, query: string): boolean;
/**
 * Summarize how long an item has been open in the units shown beside its row.
 * @param raisedAt - item creation instant.
 * @param now - current epoch milliseconds.
 * @returns a whole-compact-unit age; negative intervals read as zero minutes.
 */
export declare function openAge(raisedAt: string, now: number): {
    readonly unit: 'minutes' | 'hours' | 'days';
    readonly count: number;
};
//# sourceMappingURL=model.d.ts.map