/** The follow-up questions under a decision, and the box that asks another. */
import type { ReactElement } from 'react'
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { joined, type DecisionMarkdown } from '../../host/markdown.ts'
import type { DecisionRecord } from '../../host/types.ts'
import { ItemMarkdown, presentedEntryAnswer } from '../shared/ItemMarkdown.tsx'
import { answeredEntries } from '../shared/words.ts'
import { OptionBox } from './OptionBox.tsx'

/** Props of the follow-ups of a decision. */
export interface FollowUpsProps {
  readonly item: DecisionRecord
  /** The decision's Markdown; its follow-ups are the ones shown. */
  readonly markdown: DecisionMarkdown
  readonly t: TranslateNS<'decisions'>
  readonly labels: MarkdownLabels
  readonly draft: string
  readonly onDraft: (value: string) => void
  /** A request of the item is in flight. */
  readonly busy: boolean
  readonly onAsk: (text: string) => void
}

/**
 * Render the follow-ups of a decision and the box that asks another.
 * @param props - the decision, its Markdown, the copy, the box's text and the ask callback.
 * @returns the label when there is a follow-up, each question and its answer as the file writes them, and the box. A
 * question the thread has not answered or dispatched has no answer line.
 */
export function FollowUps(props: FollowUpsProps): ReactElement {
  const { item, markdown, t } = props
  const answered = answeredEntries(item.followUps)
  return (
    <section data-follow-ups="">
      {markdown.followUps.length > 0 && <ItemMarkdown text={markdown.followUpsLabel} labels={props.labels} />}
      {markdown.followUps.map(entry => (
        <div key={entry.index} data-follow-up={entry.index}>
          <ItemMarkdown text={joined([entry.question,
            answered.has(entry.index) ? presentedEntryAnswer(entry, item.followUps.find(source => source.index === entry.index)!) : undefined])} labels={props.labels} />
        </div>
      ))}
      <OptionBox value={props.draft} onChange={props.onDraft} placeholder={t('decisions.followUpBox')} sendLabel={t('decisions.send')}
        busy={props.busy} onSend={props.onAsk} />
    </section>
  )
}
