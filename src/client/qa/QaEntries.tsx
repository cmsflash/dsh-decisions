/** The questions and answers of one family, with an optional archive control on its first line. */
import { useMemo, type ReactElement } from 'react'
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { familyMarkdown, joined } from '../../host/markdown.ts'
import type { QaFamilyRecord } from '../../host/types.ts'
import { ArchiveButton } from '../shared/ArchiveButton.tsx'
import { ItemMarkdown, presentedEntryAnswer } from '../shared/ItemMarkdown.tsx'
import { answeredEntries, qaWords } from '../shared/words.ts'
import css from './qa.module.css'

/** Props of the shared family entries. */
export interface QaEntriesProps {
  readonly item: QaFamilyRecord
  readonly label: string
  readonly t: TranslateNS<'decisions'>
  readonly labels: MarkdownLabels
  /** Global page results retain their original numeric entry ids. */
  readonly entryIds?: 'label' | 'index'
  readonly archive?: ({
    readonly pending: boolean
    readonly run: () => Promise<boolean>
    readonly onEmpty: () => void
  }) | undefined
}

/**
 * Render the same entry bodies in a thread and on the global page.
 * @param props - the family, labels and optional archive action.
 * @returns question and answered lines, with the control only on the first visible line.
 */
export function QaEntries(props: QaEntriesProps): ReactElement {
  const words = useMemo(() => qaWords(props.t), [props.t])
  const answered = answeredEntries(props.item.entries)
  return (
    <>
      {familyMarkdown(props.item, props.label, words).map((entry, index) => {
        const source = props.item.entries.find(record => record.index === entry.index)!
        return (
          <section key={entry.index} className={props.archive !== undefined && index === 0 ? css.qaEntryWithControl : css.qaEntry}
            data-qa-entry={props.entryIds === 'index' ? entry.index : entry.index === 0 ? props.label : `${props.label}.${entry.index}`}>
            {props.archive !== undefined && index === 0 && (
              <ArchiveButton itemId={props.item.id} label={props.label} t={props.t} pending={props.archive.pending}
                onArchive={props.archive.run} onEmpty={props.archive.onEmpty} />
            )}
            <ItemMarkdown text={joined([entry.question, answered.has(entry.index) ? presentedEntryAnswer(entry, source) : undefined])} labels={props.labels} />
          </section>
        )
      })}
    </>
  )
}
