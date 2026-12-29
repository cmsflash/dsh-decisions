/** Pure derivations for On the Go topic pages and the global Quiet threads list. */
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { DecisionRecord, ItemRecord, QaEntry, QaFamilyRecord, ThreadRecord } from '../../host/types.ts';
import type { CatalogState } from '../contract.ts';
/** One unified topic page in On the Go mode. */
export type OnTheGoPage = {
    readonly kind: 'decision';
    readonly key: string;
    readonly sessionId: SessionId;
    readonly label: string;
    readonly summary: string;
    readonly item: DecisionRecord;
} | {
    readonly kind: 'decision-followup';
    readonly key: string;
    readonly sessionId: SessionId;
    readonly label: string;
    readonly parentLabel: string;
    readonly summary: string;
    readonly item: DecisionRecord;
    readonly entry: QaEntry;
} | {
    readonly kind: 'qa-root';
    readonly key: string;
    readonly sessionId: SessionId;
    readonly label: string;
    readonly summary: string;
    readonly item: QaFamilyRecord;
    readonly entry: QaEntry;
} | {
    readonly kind: 'qa-followup';
    readonly key: string;
    readonly sessionId: SessionId;
    readonly label: string;
    readonly parentLabel: string;
    readonly summary: string;
    readonly item: QaFamilyRecord;
    readonly entry: QaEntry;
};
/** One active root thread or detached report with zero open decisions and zero live Q&A. */
export interface QuietThreadRow {
    readonly sessionId: SessionId;
    readonly title: string;
    readonly detached: boolean;
    readonly updatedAt: number;
}
/**
 * Flatten one thread's live items into On the Go topic pages.
 * @param items - full item bodies of the thread.
 * @param letters - thread label letters; defaults to D/Q/S.
 * @param category - optional filter (`decisions` includes decisions + their follow-ups; `qa` includes root + follow-up Q&As).
 * @returns ordered topic pages for the thread.
 */
export declare function threadOnTheGoPages(items: readonly ItemRecord[], letters?: ThreadRecord['letters'], category?: 'all' | 'decisions' | 'qa'): OnTheGoPage[];
/**
 * Extract a short 2–3 word hint for a Cockpit Split letter tile from option Markdown.
 * @param text - option Markdown text.
 * @returns concise plain-text hint.
 */
export declare function shortOptionHint(text: string): string;
/**
 * Format elapsed recording seconds as `m:ss`.
 * @param seconds - whole elapsed seconds.
 * @returns formatted clock string.
 */
export declare function formatElapsed(seconds: number): string;
/**
 * List active root-level threads and detached reports that currently have zero open decisions and zero live Q&A.
 * @param catalog - shared decision catalog.
 * @param sessions - session list snapshot.
 * @param parents - child-to-parent workspace links.
 * @param detachedIds - detached report ids.
 * @param archived - archived session ids.
 * @returns flat list sorted newest-updated first.
 */
export declare function quietThreads(catalog: CatalogState, sessions: SessionListState, parents: Readonly<Record<SessionId, SessionId>>, detachedIds: readonly SessionId[], archived: ReadonlySet<SessionId>): QuietThreadRow[];
//# sourceMappingURL=model.d.ts.map