/** One Q&A family: its questions and answers as the file writes them, and the line that asks a follow-up. */
import { useMemo, useState, type ReactElement } from 'react'
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { familyMarkdown, joined } from '../../host/markdown.ts'
import type { QaFamilyRecord } from '../../host/types.ts'
import type { DecisionsActions } from '../contract.ts'
import { InlineInput } from '../shared/InlineInput.tsx'
import { ItemMarkdown, presentedEntryAnswer } from '../shared/ItemMarkdown.tsx'
import { browserTimeZone } from '../shared/timeZone.ts'
import { answeredEntries, qaWords } from '../shared/words.ts'
import css from './qa.module.css'

/** Props of one Q&A family. */
export interface QaFamilyProps {
  readonly item: QaFamilyRecord
  readonly label: string
  readonly t: TranslateNS<'decisions'>
  readonly labels: MarkdownLabels
  readonly actions: DecisionsActions
}

type Failure = 'qa.archived' | 'qa.sendFailed' | null

/**
 * Render one Q&A family.
 * @param props - the stored family, its thread-specific label, actions and Markdown chrome.
 * @returns each question that was not dropped with its answer, and the follow-up line. A question the thread has not
 * answered or dispatched has no answer line.
 */
export function QaFamily(props: QaFamilyProps): ReactElement {
  const { item, label, t, labels, actions } = props
  const [failure, setFailure] = useState<Failure>(null)
  const words = useMemo(() => qaWords(t), [t])
  const answered = answeredEntries(item.entries)
  const followUp = async (text: string): Promise<void> => {
    setFailure(null)
    try {
      const result = await actions.followUp({ itemId: item.id, text, from: 'view', clientTimeZone: browserTimeZone() })
      if (result.ok && result.value.outcome === 'recorded') return
      setFailure(result.ok && result.value.outcome === 'archived' ? 'qa.archived' : 'qa.sendFailed')
    } catch {
      setFailure('qa.sendFailed')
    }
    throw new Error('the follow-up was not recorded')
  }
  return (
    <article className={css.item} data-qa={label} data-item-id={item.id}>
      {familyMarkdown(item, label, words).map(entry => {
        const source = item.entries.find(record => record.index === entry.index)!
        return (
          <section key={entry.index} data-qa-entry={entry.index === 0 ? label : `${label}.${entry.index}`}>
            <ItemMarkdown text={joined([entry.question, answered.has(entry.index) ? presentedEntryAnswer(entry, source) : undefined])} labels={labels} />
          </section>
        )
      })}
      <InlineInput placeholder={t('qa.followUp.placeholder', { label })} sendLabel={t('qa.followUp.send', { label })} onSend={followUp} />
      {failure !== null && <div className={css.notice} role="alert">{t(failure)}</div>}
    </article>
  )
}
