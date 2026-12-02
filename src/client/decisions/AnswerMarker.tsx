/** The one line that stands in an answered decision's place. */
import type { ReactElement } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DecisionAnswer } from '../../host/types.ts'
import css from './decisions.module.css'
import type { MarkerState } from './marker-state.ts'
import { UndoIcon } from './UndoIcon.tsx'

const QUOTED_ANSWER_LENGTH = 40

/** A marker that is a line: every state but the full item. */
export type MarkerLine = Exclude<MarkerState, { kind: 'open' }>

function shownAnswer(answer: DecisionAnswer, t: TranslateNS<'decisions'>): string {
  if (answer.options.length > 0) return answer.options.join(', ')
  const words = answer.words.length > QUOTED_ANSWER_LENGTH ? `${answer.words.slice(0, QUOTED_ANSWER_LENGTH)}…` : answer.words
  return t('decisions.quoted', { text: words })
}

/**
 * Write the marker line.
 * @param marker - the marker state.
 * @param label - the item's label, for example `D3`.
 * @param t - the copy.
 * @returns `D3 · A`, or `D3 · "his words…"`; once the thread carried the answer out, followed by what the thread
 * said it did when it said anything.
 */
export function markerText(marker: MarkerLine, label: string, t: TranslateNS<'decisions'>): string {
  const values = { label, answer: shownAnswer(marker.answer, t) }
  if (marker.kind === 'carried_out' && marker.text !== '') return t('decisions.marker.carriedOut', { ...values, text: marker.text })
  return t('decisions.marker.answered', values)
}

/** Props of the marker. */
export interface AnswerMarkerProps {
  readonly marker: MarkerLine
  readonly label: string
  readonly t: TranslateNS<'decisions'>
  /** A request of the item is in flight. */
  readonly busy: boolean
  readonly onRetract: (answer: DecisionAnswer) => void
}

/**
 * Render the marker.
 * @param props - the marker state, the label and the retract callback.
 * @returns one line: a button led by the undo arrow that retracts the answer while it can be retracted, and plain
 * text with no glyph once the thread carried it out.
 */
export function AnswerMarker(props: AnswerMarkerProps): ReactElement {
  const { marker, t } = props
  const text = markerText(marker, props.label, t)
  if (marker.kind === 'carried_out') return <div className={css.marker} data-marker="carried_out">{text}</div>
  return (
    <button type="button" className={css.markerButton} data-marker="answered" aria-busy={props.busy} disabled={props.busy}
      aria-label={t('decisions.marker.retract', { label: props.label, answer: shownAnswer(marker.answer, t) })}
      onClick={() => { props.onRetract(marker.answer) }}>
      <UndoIcon />
      {text}
    </button>
  )
}
