/** The one line that stands in an answered decision's place while the answer can be retracted. */
import type { ReactElement } from 'react'
import { StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DecisionAnswer } from '../../host/types.ts'
import { useDelayedPending } from '../shared/WaitingStatus.tsx'
import css from './decisions.module.css'
import { UndoIcon } from './UndoIcon.tsx'

const QUOTED_ANSWER_LENGTH = 40

function shownAnswer(answer: DecisionAnswer, t: TranslateNS<'decisions'>): string {
  if (answer.options.length > 0) return answer.options.join(', ')
  const words = answer.words.length > QUOTED_ANSWER_LENGTH ? `${answer.words.slice(0, QUOTED_ANSWER_LENGTH)}…` : answer.words
  return t('decisions.quoted', { text: words })
}

/**
 * Write an answer line.
 * @param answer - the answer in force.
 * @param label - the item's label, for example `D3`.
 * @param t - the copy.
 * @param consequence - what the thread said it did about the answer, if anything.
 * @returns `D3 · A`, or `D3 · "his words…"`, followed by the consequence when it is not empty.
 */
export function markerText(answer: DecisionAnswer, label: string, t: TranslateNS<'decisions'>, consequence = ''): string {
  const values = { label, answer: shownAnswer(answer, t) }
  if (consequence !== '') return t('decisions.marker.carriedOut', { ...values, text: consequence })
  return t('decisions.marker.answered', values)
}

/** Props of the marker. */
export interface AnswerMarkerProps {
  readonly answer: DecisionAnswer
  readonly label: string
  readonly t: TranslateNS<'decisions'>
  /** A request of the item is in flight. */
  readonly busy: boolean
  /** Keep the moving label and answer in the button when the global page animates them. */
  readonly separateParts: boolean
  readonly onRetract: (answer: DecisionAnswer) => void
}

/**
 * Render the marker.
 * @param props - the answer, the label and the retract callback.
 * @returns one line: a button led by the undo arrow that retracts the answer.
 */
export function AnswerMarker(props: AnswerMarkerProps): ReactElement {
  const { answer, label, t } = props
  const value = shownAnswer(answer, t)
  const showSpinner = useDelayedPending(props.busy)
  return (
    <button type="button" className={css.markerButton} data-marker="answered"
      aria-busy={props.busy} disabled={props.busy} data-retracting={props.busy ? 'true' : undefined}
      aria-label={t('decisions.marker.retract', { label, answer: value })}
      onClick={() => { props.onRetract(answer) }}>
      {showSpinner ? <span className={css.undo} data-pending-spinner=""><StateDot state="ongoing" size={14} /></span> : <UndoIcon />}
      {props.separateParts ? (
        <span>
          <span data-marker-part="label">{label}</span>
          <span data-marker-part="separator">{t('decisions.marker.answered', { label: '', answer: '' })}</span>
          <span data-marker-part="answer">{value}</span>
        </span>
      ) : markerText(answer, label, t)}
    </button>
  )
}
