/** What stands in a decision's place: the full item, or the one line of its answer. */
import type { DecisionAnswer, DecisionRecord } from '../../host/types.ts'
import { standingAnswer } from './format.ts'

/** The state of a decision's marker. */
export type MarkerState =
  /** The full item: not answered, or its answer was retracted. */
  | { readonly kind: 'open' }
  /** Answered; a click on the marker retracts the answer. */
  | { readonly kind: 'answered'; readonly answer: DecisionAnswer }
  /** The thread declared a step on the answer, which can no longer be retracted; `text` is what it said, possibly empty. */
  | { readonly kind: 'carried_out'; readonly answer: DecisionAnswer; readonly text: string }

/**
 * Derive what the view shows in a decision's place.
 * @param item - the decision.
 * @returns the marker state. A decision whose answer the user retracted is open again at once, whether or not the
 * thread has yet stopped.
 */
export function markerOf(item: DecisionRecord): MarkerState {
  const answer = standingAnswer(item)
  if (item.state !== 'answered' || answer === undefined) return { kind: 'open' }
  if (answer.cancel !== undefined || item.consequence !== undefined) return { kind: 'carried_out', answer, text: item.consequence?.text ?? '' }
  return { kind: 'answered', answer }
}
