/** What stands in a decision's place: the full item, the one line of its answer, or nothing. */
import type { DecisionAnswer, DecisionRecord } from '../../host/types.ts'

/** The state of a decision's marker. */
export type MarkerState =
  /** The full item: not answered, or its answer was retracted. Also every state other than answered. */
  | { readonly kind: 'open' }
  /** Answered; a click on the marker retracts the answer. */
  | { readonly kind: 'answered'; readonly answer: DecisionAnswer }
  /** Answered, and the answer can no longer be retracted: the thread declared `acting` or `done`. Nothing is shown. */
  | { readonly kind: 'settled' }

/**
 * Derive what the view shows in a decision's place.
 * @param item - the decision.
 * @returns the marker state. A decision whose answer the user retracted is open again at once, whether or not the
 * thread has yet stopped.
 */
export function markerOf(item: DecisionRecord): MarkerState {
  const answer = standingAnswer(item)
  if (item.state !== 'answered' || answer === undefined) return { kind: 'open' }
  if (answer.cancel !== undefined || item.consequence !== undefined) return { kind: 'settled' }
  return { kind: 'answered', answer }
}

/**
 * Find the answer in force.
 * @param item - the decision.
 * @returns the latest answer the user has not cancelled, if any.
 */
export function standingAnswer(item: DecisionRecord): DecisionAnswer | undefined {
  return item.answers.findLast(answer => answer.cancel === undefined || answer.cancel.kind === 'too_late')
}
