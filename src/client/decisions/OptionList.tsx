/**
 * The options of a decision: one bordered list of rows, each a button that sends its letter, and a last row with the
 * box for an answer in the user's own words.
 */
import type { KeyboardEvent, MouseEvent, ReactElement } from 'react'
import { StateDot, type MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { verbatim, withoutHeadings } from '../../host/markdown.ts'
import type { AttachedImage, DecisionRecord } from '../../host/types.ts'
import { ItemMarkdown } from '../shared/ItemMarkdown.tsx'
import { useDelayedPending } from '../shared/WaitingStatus.tsx'
import css from './decisions.module.css'
import { OptionBox } from './OptionBox.tsx'

/** Props of the option list. */
export interface OptionListProps {
  readonly item: DecisionRecord
  readonly t: TranslateNS<'decisions'>
  readonly labels: MarkdownLabels
  /** The request of the item in flight, for example `option:A`. */
  readonly pending: string | null
  readonly onOption: (letter: string) => void
  readonly draft: string
  readonly onDraft: (value: string) => void
  /** Storage suffix of the box's saved images. */
  readonly imagesKey: string
  /** Resolves whether the answer was recorded. */
  readonly onText: (text: string, images: readonly AttachedImage[]) => Promise<boolean>
}

/**
 * Render the options of a decision.
 * @param props - the decision, the copy and the answer callbacks.
 * @returns the bordered list. A click, a tap, Enter or Space on a row sends its letter at once; the second click of a
 * double-click sends nothing, and a click on a link inside a row opens the link. A row's text cannot be selected.
 */
export function OptionList(props: OptionListProps): ReactElement {
  const { item, t } = props
  const busy = props.pending !== null
  const showSpinner = useDelayedPending(props.pending?.startsWith('option:') === true)
  return (
    <ul className={css.options}>
      {item.options.map((option) => {
        const selected = props.pending === `option:${option.letter}`
        const onClick = (event: MouseEvent<HTMLDivElement>): void => {
          if (busy || event.detail > 1) return
          if (event.target instanceof Element && event.target.closest('a, button') !== null) return
          props.onOption(option.letter)
        }
        const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
          if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return
          event.preventDefault()
          if (!busy) props.onOption(option.letter)
        }
        return (
          <li key={option.letter} className={css.optionRow}>
            <div role="button" tabIndex={0} className={css.option} data-option={option.letter} aria-disabled={busy}
              aria-busy={selected} data-dimmed={busy && !selected ? 'true' : undefined} onClick={onClick} onKeyDown={onKeyDown}>
              <span className={css.letter}>(<span data-option-char="">{option.letter}</span>)</span>
              <div className={css.optionText}><ItemMarkdown text={/^[ \t]{0,3}(?:`{3}|~{3})/mu.test(option.text) ? verbatim(option.text) : withoutHeadings(option.text)} labels={props.labels} /></div>
              {selected && showSpinner && <span className={css.optionSpinner} data-pending-spinner=""><StateDot state="ongoing" size={14} /></span>}
            </div>
          </li>
        )
      })}
      <li className={css.optionRow}>
        <OptionBox box="answer" value={props.draft} onChange={props.onDraft} imagesKey={props.imagesKey} sessionId={item.sessionId} placeholder={t('decisions.optionBox')} sendLabel={t('decisions.send')}
          busy={busy} sending={props.pending === 'text'} dimmed={busy && props.pending !== 'text'} onSend={props.onText} />
      </li>
    </ul>
  )
}
