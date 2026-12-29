/** Word-count and ≤10-word summary rules shared by tools, the store, and On the Go display. */

/** Maximum words allowed in an On the Go summary headline. */
export const MAX_SUMMARY_WORDS = 10

/** Collapse runs of whitespace and trim surrounding space. */
export function normalizeSummaryText(text: string): string {
  return text.replaceAll(/\s+/gu, ' ').trim()
}

/** Count whitespace-delimited words in normalized text. */
export function summaryWordCount(text: string): number {
  const clean = normalizeSummaryText(text)
  return clean === '' ? 0 : clean.split(' ').length
}

/** Outcome of checking a caller-supplied summary against its source title or question. */
export type SummaryCheck =
  | { readonly ok: true; readonly summary: string | undefined }
  | { readonly ok: false; readonly message: string }

/**
 * Validate an explicit `summary` or derive one verbatim when the source text is already ≤10 words.
 * @param sourceText - decision title or question text.
 * @param given - optional summary supplied by the caller.
 * @param fieldLabel - human-readable field name for refusal messages (e.g. `title`, `question`).
 * @param options - `allowPending` permits omitting summary for UI-submitted >10-word follow-ups until answered.
 * @returns resolved summary or a clear refusal message.
 */
export function checkSummary(
  sourceText: string,
  given: string | undefined,
  fieldLabel: string,
  options?: { readonly allowPending?: boolean },
): SummaryCheck {
  if (given !== undefined) {
    const clean = normalizeSummaryText(given)
    if (clean === '') return { ok: false, message: 'summary cannot be empty.' }
    const words = summaryWordCount(clean)
    if (words > MAX_SUMMARY_WORDS) {
      return { ok: false, message: `summary has ${words} words; over-length summaries over ${MAX_SUMMARY_WORDS} words are rejected.` }
    }
    return { ok: true, summary: clean }
  }
  const cleanSource = normalizeSummaryText(sourceText)
  if (cleanSource === '') return { ok: true, summary: 'Image question' }
  const sourceWords = summaryWordCount(cleanSource)
  if (sourceWords <= MAX_SUMMARY_WORDS) return { ok: true, summary: cleanSource }
  if (options?.allowPending === true) return { ok: true, summary: undefined }
  return {
    ok: false,
    message: `${fieldLabel} has ${sourceWords} words (more than ${MAX_SUMMARY_WORDS}); provide a summary of ${MAX_SUMMARY_WORDS} words or fewer.`,
  }
}

/**
 * Fallback display headline for On the Go cards when a legacy or unanswered >10-word record has no stored summary yet.
 * @param sourceText - decision title or question text.
 * @param stored - stored summary when present.
 * @returns non-empty display headline of at most 10 words.
 */
export function displaySummaryOf(sourceText: string, stored?: string): string {
  if (stored !== undefined && stored.trim() !== '') return stored.trim()
  const clean = normalizeSummaryText(sourceText)
  if (clean === '') return 'Image question'
  const words = clean.split(' ')
  return words.length <= MAX_SUMMARY_WORDS ? clean : `${words.slice(0, MAX_SUMMARY_WORDS).join(' ')}…`
}
