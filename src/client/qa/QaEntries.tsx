/** The questions and answers of one family, with optional archive controls on its root and follow-up lines. */
import { useMemo, type ReactElement } from 'react'
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { familyMarkdown } from '../../host/markdown.ts'
import type { QaFamilyRecord } from '../../host/types.ts'
import { ArchiveButton } from '../shared/ArchiveButton.tsx'
import { ReadAloudButton, useReadAloudSupport } from '../shared/read-aloud.tsx'
import { ItemMarkdown } from '../shared/ItemMarkdown.tsx'
import { EntryText, ImageStrip } from '../shared/images.tsx'
import { shouldShowWaitingStatus, WaitingStatus } from '../shared/WaitingStatus.tsx'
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
  readonly threadRunning?: boolean | undefined
  readonly threadArchived?: boolean | undefined
  readonly inArchive?: boolean
  readonly archive?: ({
    readonly pending: boolean
    readonly run: () => Promise<boolean>
    readonly onEmpty: () => void
  }) | undefined
  readonly archiveEntry?: ({
    readonly pendingIndex: number | undefined
    readonly run: (entryIndex: number, entryLabel: string) => Promise<boolean>
    readonly onEmpty: () => void
  }) | undefined
}

/**
 * Render the same entry bodies in a thread and on the global page.
 * @param props - the family, labels and optional archive actions.
 * @returns question and answered lines, with family archive on the first line and follow-up archive on each follow-up.
 */
export function QaEntries(props: QaEntriesProps): ReactElement {
  const words = useMemo(() => qaWords(props.t), [props.t])
  const answered = answeredEntries(props.item.entries)
  const readAloud = useReadAloudSupport()
  const running = props.threadRunning === true
  const entries = familyMarkdown(props.item, props.label, words)
  const hasFollowUps = entries.some(entry => entry.index >= 1)
  return (
    <>
      {entries.map((entry, index) => {
        const source = props.item.entries.find(record => record.index === entry.index)!
        const entryLabel = entry.index === 0 ? props.label : `${props.label}.${entry.index}`
        const showFamilyArchive = props.archive !== undefined && index === 0
        const showEntryArchive = props.archiveEntry !== undefined && entry.index >= 1
        const hasAnswer = answered.has(entry.index)
        const visible = hasAnswer && (!entry.answerHidden || props.inArchive)
        const speakable = visible && source.answer !== undefined
        const answerLabel = entry.index === 0 && hasFollowUps && visible && source.answer !== undefined && props.archiveEntry !== undefined
          ? props.t('archive.answer', { label: props.label }) : undefined
        return (
          <section key={entry.index} className={showFamilyArchive || showEntryArchive || speakable ? css.qaEntryWithControl : css.qaEntry}
            data-qa-entry={props.entryIds === 'index' ? entry.index : entryLabel}
            data-follow-up-item={entry.index >= 1 ? `${props.item.id}:${entry.index}` : undefined}>
            {(showFamilyArchive || showEntryArchive || speakable) && (
              <div className={css.qaEntryControls}>
                {speakable && <ReadAloudButton sessionId={props.item.sessionId} itemId={props.item.id} entryIndex={entry.index} label={entryLabel} />}
                {showFamilyArchive && (
                  <ArchiveButton itemId={props.item.id} label={props.label} t={props.t} pending={props.archive!.pending}
                    onArchive={async () => {
                      const ok = await props.archive!.run()
                      if (ok) readAloud?.stopItem(props.item.sessionId, props.item.id, props.item.entries.map(record => record.index))
                      return ok
                    }} onEmpty={props.archive!.onEmpty} />
                )}
                {showEntryArchive && (
                  <ArchiveButton itemId={props.item.id} entryIndex={entry.index} label={entryLabel} t={props.t}
                    pending={props.archiveEntry!.pendingIndex === entry.index}
                    onArchive={async () => {
                      const ok = await props.archiveEntry!.run(entry.index, entryLabel)
                      if (ok) readAloud?.stopEntry(props.item.sessionId, props.item.id, entry.index)
                      return ok
                    }}
                    onEmpty={props.archiveEntry!.onEmpty} />
                )}
              </div>
            )}
            <EntryText question={entry.question} images={source.images}
              answerImages={visible && answerLabel === undefined ? source.answerImages : undefined}
              sessionId={props.item.sessionId} labels={props.labels}
              answer={visible && answerLabel === undefined ? entry.answer : undefined} />
            {answerLabel !== undefined && (
              <div className={css.qaEntryWithControl}>
                <ArchiveButton itemId={props.item.id} entryIndex={0} label={answerLabel} t={props.t}
                  pending={props.archiveEntry!.pendingIndex === 0} onArchive={async () => {
                    const ok = await props.archiveEntry!.run(0, answerLabel)
                    if (ok) readAloud?.stopEntry(props.item.sessionId, props.item.id, 0)
                    return ok
                  }}
                  onEmpty={props.archiveEntry!.onEmpty} />
                <ItemMarkdown text={entry.answer} labels={props.labels} />
                <ImageStrip sessionId={props.item.sessionId} images={source.answerImages} />
              </div>
            )}
            {shouldShowWaitingStatus(hasAnswer, source.delivery, running, props.threadArchived === true) && (
              <WaitingStatus stage={source.delivery?.stage} running={running} t={props.t} />
            )}
          </section>
        )
      })}
    </>
  )
}
