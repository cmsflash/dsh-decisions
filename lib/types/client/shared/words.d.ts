/** The localized words the views write an item's Markdown with. */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { QaEntry } from '../../host/types.ts';
import { type ItemWords } from '../../host/markdown.ts';
/**
 * Build the words of a decision's Markdown.
 * @param t - the `decisions` namespace translator.
 * @returns the words. An unanswered follow-up has no answer line: see {@link answeredEntries}.
 */
export declare function decisionWords(t: TranslateNS<'decisions'>): ItemWords;
/**
 * Build the words of a Q&A family's Markdown.
 * @param t - the `decisions` namespace translator.
 * @returns the words. An unanswered question has no answer line: see {@link answeredEntries}.
 */
export declare function qaWords(t: TranslateNS<'decisions'>): ItemWords;
/**
 * Find the questions that have an answer line.
 * @param entries - the questions of a decision or a family.
 * @returns the indexes of those the thread answered or dispatched. The old files wrote no `A.` line before that, so a
 * view draws none.
 */
export declare function answeredEntries(entries: readonly QaEntry[]): ReadonlySet<number>;
//# sourceMappingURL=words.d.ts.map