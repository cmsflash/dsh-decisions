/**
 * The exact text of every message the Host delivers to a thread for the user: what the user would have typed in chat,
 * and nothing else. What the store recorded reaches the thread through its next tool result.
 */
import { formatLabel } from './labels.ts'
import type { DecisionAnswer, DecisionRecord, QaEntry, QaFamilyRecord, ThreadRecord } from './types.ts'

/**
 * Put the user's text between straight double quotes, exactly as entered: nothing inside is escaped or trimmed.
 * @param text - the user's text.
 * @returns the text in quotes.
 */
export function entered(text: string): string {
  return `"${text}"`
}

/**
 * Write the message that carries an answer given in a view.
 * @param item - the answered decision.
 * @param answer - the answer given in a view.
 * @param thread - the owning thread's record, for its letters.
 * @returns `D13: A` for a clicked option; `D14: "<text>"` for typed text, which the store keeps without the quotes.
 */
export function answerMessage(item: DecisionRecord, answer: DecisionAnswer, thread: ThreadRecord): string {
  const said = answer.options.length === 0 ? entered(answer.words) : answer.words
  return `${formatLabel(thread.letters.decision, item.number)}: ${said}`
}

/**
 * Write the message that carries a follow-up question. It names the parent, not the follow-up's own number.
 * @param item - the decision or family the follow-up was asked under.
 * @param entry - the recorded follow-up.
 * @param thread - the owning thread's record, for its letters.
 * @returns `D15 follow-up: "<text>"` or `Q4 follow-up: "<text>"`.
 */
export function followUpMessage(item: DecisionRecord | QaFamilyRecord, entry: QaEntry, thread: ThreadRecord): string {
  return `${formatLabel(thread.letters[item.kind], item.number)} follow-up: ${entered(entry.question)}`
}

/**
 * Write the message that carries what the user typed in the Q&A input. The Host records nothing for it: the thread
 * records each question the text holds.
 * @param text - the user's text.
 * @returns `QA: "<text>"`.
 */
export function askMessage(text: string): string {
  return `QA: ${entered(text)}`
}

/**
 * Write the message that retracts an answer the thread has read.
 * @param item - the decision whose answer the user retracted.
 * @param answer - the retracted answer.
 * @param thread - the owning thread's record, for its letters.
 * @returns `D13 retracted from A`, `D13 retracted from A + D` for several letters, or `D14 retracted from "<text>"`.
 */
export function stopMessage(item: DecisionRecord, answer: DecisionAnswer, thread: ThreadRecord): string {
  const from = answer.options.length === 0 ? entered(answer.words) : answer.options.join(' + ')
  return `${formatLabel(thread.letters.decision, item.number)} retracted from ${from}`
}
