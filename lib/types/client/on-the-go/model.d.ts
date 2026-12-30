/** Pure derivations for On the Go topic pages and the global Quiet threads list. */
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client';
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { AgentThreadSnapshot, DecisionRecord, ItemRecord, QaEntry, QaFamilyRecord, ThreadRecord } from '../../host/types.ts';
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
} | {
    readonly kind: 'agent';
    readonly key: string;
    readonly sessionId: SessionId;
    readonly label: string;
    readonly summary: string;
    readonly running: boolean;
    readonly detached: boolean;
    readonly sortAt: number;
    readonly question?: string | undefined;
    readonly answer?: string | undefined;
    readonly answerKey?: string | undefined;
    readonly errorType?: string | undefined;
};
/** One active root thread or detached report with zero open decisions and zero live Q&A. */
export interface QuietThreadRow {
    readonly sessionId: SessionId;
    readonly title: string;
    readonly detached: boolean;
    readonly updatedAt: number;
}
/** Localized labels used when building Agents-deck pages. */
export interface AgentPageLabels {
    readonly running: string;
    readonly stopped: string;
    readonly noQuestion: string;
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
 * Format a compact relative age label (`now`, `5m`, `2h`, `3d`) for an Agents card timestamp.
 * @param timestampMs - event epoch milliseconds; non-positive values produce an empty string.
 * @param nowMs - current epoch milliseconds.
 * @returns concise relative age label.
 */
export declare function formatRelativeAge(timestampMs: number, nowMs: number): string;
/**
 * List every active (non-archived, non-blank) top-level thread and detached Report.
 * @param sessions - session list snapshot.
 * @param parents - child-to-parent workspace links.
 * @param detachedIds - detached report ids.
 * @param archived - archived session ids.
 * @returns eligible active rows sorted newest-updated first.
 */
export declare function eligibleAgentSessions(sessions: SessionListState, parents: Readonly<Record<SessionId, SessionId>>, detachedIds: readonly SessionId[], archived: ReadonlySet<SessionId>): QuietThreadRow[];
/**
 * Build On the Go Agents-deck pages sorted most recent first by each thread's effective timestamp:
 * - stopped: arrival of last agent turn, falling back to `updatedAt` (D3: B);
 * - running: last non-agent-drafted human turn, falling back to `updatedAt` (D3: B).
 * @param eligible - active top-level threads and detached Reports.
 * @param snapshots - Host-extracted per-thread turn snapshots.
 * @param statuses - live session running states.
 * @param labels - localized status and empty-question labels.
 * @returns sorted `kind: 'agent'` pages.
 */
export declare function agentOnTheGoPages(eligible: readonly QuietThreadRow[], snapshots: ReadonlyMap<SessionId, AgentThreadSnapshot>, statuses: SessionStatusSnapshot, labels: AgentPageLabels): Extract<OnTheGoPage, {
    readonly kind: 'agent';
}>[];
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