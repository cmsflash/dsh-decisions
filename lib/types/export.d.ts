import type { DecisionStore } from './store.ts';
import type { ExportRequest, HistoryRequest, HistoryView, Instant } from './types.ts';
/**
 * The body behind `decisions/export`.
 * @param store - the store.
 * @param request - which thread and which part; its `title` heads the text, and without one the neutral `Decisions` or `Q&A` does.
 * @param timeZone - IANA zone of the times in the text.
 * @param now - the instant an empty history table takes its zone abbreviation from.
 * @returns the Markdown in the old files' layout; a missing or other-thread item is a bad request.
 */
export declare function exportMarkdown(store: DecisionStore, request: ExportRequest, timeZone: string, now?: Instant): string;
/**
 * The body behind `decisions/history`.
 * @param store - the store.
 * @param request - the thread, the page size and the cursor of the previous page; the default page is 20, capped at 50.
 * @returns answered, dropped and closed decisions, dropped questions and log entries, newest first.
 */
export declare function historyView(store: DecisionStore, request: HistoryRequest): HistoryView;
//# sourceMappingURL=export.d.ts.map