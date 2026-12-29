/** Word-count and ≤10-word summary rules shared by tools, the store, and On the Go display. */
/** Maximum words allowed in an On the Go summary headline. */
export declare const MAX_SUMMARY_WORDS = 10;
/** Collapse runs of whitespace and trim surrounding space. */
export declare function normalizeSummaryText(text: string): string;
/** Count whitespace-delimited words in normalized text. */
export declare function summaryWordCount(text: string): number;
/** Outcome of checking a caller-supplied summary against its source title or question. */
export type SummaryCheck = {
    readonly ok: true;
    readonly summary: string | undefined;
} | {
    readonly ok: false;
    readonly message: string;
};
/**
 * Validate an explicit `summary` or derive one verbatim when the source text is already ≤10 words.
 * @param sourceText - decision title or question text.
 * @param given - optional summary supplied by the caller.
 * @param fieldLabel - human-readable field name for refusal messages (e.g. `title`, `question`).
 * @param options - `allowPending` permits omitting summary for UI-submitted >10-word follow-ups until answered.
 * @returns resolved summary or a clear refusal message.
 */
export declare function checkSummary(sourceText: string, given: string | undefined, fieldLabel: string, options?: {
    readonly allowPending?: boolean;
}): SummaryCheck;
/**
 * Fallback display headline for On the Go cards when a legacy or unanswered >10-word record has no stored summary yet.
 * @param sourceText - decision title or question text.
 * @param stored - stored summary when present.
 * @returns non-empty display headline of at most 10 words.
 */
export declare function displaySummaryOf(sourceText: string, stored?: string): string;
//# sourceMappingURL=text-summary.d.ts.map