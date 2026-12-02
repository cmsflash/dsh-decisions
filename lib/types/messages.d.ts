import type { DecisionAnswer, DecisionRecord, QaEntry, QaFamilyRecord, ThreadRecord } from './types.ts';
/**
 * Put the user's text between straight double quotes, exactly as entered: nothing inside is escaped or trimmed.
 * @param text - the user's text.
 * @returns the text in quotes.
 */
export declare function entered(text: string): string;
/**
 * Write the message that carries an answer given in a view.
 * @param item - the answered decision.
 * @param answer - the answer given in a view.
 * @param thread - the owning thread's record, for its letters.
 * @returns `D13: A` for a clicked option; `D14: "<text>"` for typed text, which the store keeps without the quotes.
 */
export declare function answerMessage(item: DecisionRecord, answer: DecisionAnswer, thread: ThreadRecord): string;
/**
 * Write the message that carries a follow-up question. It names the parent, not the follow-up's own number.
 * @param item - the decision or family the follow-up was asked under.
 * @param entry - the recorded follow-up.
 * @param thread - the owning thread's record, for its letters.
 * @returns `D15 follow-up: "<text>"` or `Q4 follow-up: "<text>"`.
 */
export declare function followUpMessage(item: DecisionRecord | QaFamilyRecord, entry: QaEntry, thread: ThreadRecord): string;
/**
 * Write the message that carries what the user typed in the Q&A input. The Host records nothing for it: the thread
 * records each question the text holds.
 * @param text - the user's text.
 * @returns `QA: "<text>"`.
 */
export declare function askMessage(text: string): string;
/**
 * Write the message that retracts an answer the thread has read.
 * @param item - the decision whose answer the user retracted.
 * @param answer - the retracted answer.
 * @param thread - the owning thread's record, for its letters.
 * @returns `D13 retracted from A`, `D13 retracted from A + D` for several letters, or `D14 retracted from "<text>"`.
 */
export declare function stopMessage(item: DecisionRecord, answer: DecisionAnswer, thread: ThreadRecord): string;
//# sourceMappingURL=messages.d.ts.map