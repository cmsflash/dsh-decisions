/** The follow-up questions under a decision, and the box that asks another. */
import type { ReactElement } from 'react'
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DecisionMarkdown } from '../../host/markdown.ts'
import type { AttachedImage, DecisionRecord } from '../../host/types.ts'
import { ArchivedFollowUps, type RestoreFollowUpResult } from '../archive/ArchivedFollowUps.tsx'
import { useFollowUpFocus } from '../shared/archive-focus.ts'
import { ArchiveButton } from '../shared/ArchiveButton.tsx'
import { ReadAloudButton } from '../shared/read-aloud.tsx'
import { ItemMarkdown } from '../shared/ItemMarkdown.tsx'
import { EntryText } from '../shared/images.tsx'
import { shouldShowWaitingStatus, WaitingStatus } from '../shared/WaitingStatus.tsx'
import { answeredEntries } from '../shared/words.ts'
import css from './decisions.module.css'
import { OptionBox } from './OptionBox.tsx'

/** Props of the follow-ups of a decision. */
export interface FollowUpsProps {
  readonly item: DecisionRecord
  /** The decision's label, for example `D8`. */
  readonly label: string
  /** The decision's Markdown; its follow-ups are the ones shown. */
  readonly markdown: DecisionMarkdown
  readonly t: TranslateNS<'decisions'>
  readonly labels: MarkdownLabels
  readonly draft: string
  readonly onDraft: (value: string) => void
  /** Storage suffix of the box's saved images. */
  readonly imagesKey: string
  /** A request of the item is in flight. */
  readonly busy: boolean
  /** The follow-up box's own request is in flight. */
  readonly sending?: boolean | undefined
  /** Whether the owning thread is currently running. */
  readonly threadRunning?: boolean | undefined
  /** Whether the owning thread is archived. */
  readonly threadArchived?: boolean | undefined
  /** Resolves whether the question was recorded. */
  readonly onAsk: (text: string, images: readonly AttachedImage[]) => Promise<boolean>
  /** Archive/restore callbacks when the Host supports follow-up archiving and the thread is live. */
  readonly archive?: {
    readonly pendingIndex: number | undefined
    readonly onArchive: (entryIndex: number, entryLabel: string) => Promise<boolean>
    readonly onRestore: (entryIndex: number) => Promise<RestoreFollowUpResult>
  } | undefined
}

/**
 * Render the follow-ups of a decision and the box that asks another.
 * @param props - the decision, its Markdown, the copy, the box's text and the ask callback.
 * @returns the label when there is a follow-up, each question and its answer as the file writes them, the box and any
 * archived follow-ups disclosure. A question the thread has not answered or dispatched has no answer line.
 */
export function FollowUps(props: FollowUpsProps): ReactElement {
  const { item, label, markdown, t, archive } = props
  const answered = answeredEntries(item.followUps)
  const focus = useFollowUpFocus(item.id)
  const running = props.threadRunning === true
  return (
    <section data-follow-ups="">
      {markdown.followUps.length > 0 && <ItemMarkdown text={markdown.followUpsLabel} labels={props.labels} />}
      {markdown.followUps.map((entry) => {
        const entryLabel = `${label}.${entry.index}`
        const source = item.followUps.find(candidate => candidate.index === entry.index)!
        const hasAnswer = answered.has(entry.index)
        const speakable = source.answer !== undefined
        return (
          <div key={entry.index} className={archive !== undefined || speakable ? css.followUpWithControl : css.followUp}
            data-follow-up={entry.index} data-follow-up-item={`${item.id}:${entry.index}`}>
            {(archive !== undefined || speakable) && (
              <div className={css.entryControls}>
                {speakable && <ReadAloudButton sessionId={item.sessionId} itemId={item.id} entryIndex={entry.index} label={entryLabel} />}
                {archive !== undefined && (
                  <ArchiveButton itemId={item.id} entryIndex={entry.index} label={entryLabel} t={t}
                    pending={archive.pendingIndex === entry.index}
                    onArchive={() => archive.onArchive(entry.index, entryLabel)}
                    onEmpty={focus.focusArchive} />
                )}
              </div>
            )}
            <EntryText question={entry.question} sessionId={item.sessionId} labels={props.labels}
              images={source.images} answerImages={source.answerImages}
              answer={hasAnswer ? entry.answer : undefined} />
            {shouldShowWaitingStatus(hasAnswer, source.delivery, running, props.threadArchived === true) && (
              <WaitingStatus stage={source.delivery?.stage} running={running} t={t} />
            )}
          </div>
        )
      })}
      <OptionBox box="follow-up" value={props.draft} onChange={props.onDraft} imagesKey={props.imagesKey} sessionId={item.sessionId} placeholder={t('decisions.followUpBox')} sendLabel={t('decisions.send')}
        busy={props.busy} sending={props.sending === true} dimmed={props.busy && props.sending !== true} onSend={props.onAsk} />
      <ArchivedFollowUps item={item} label={label} t={t} labels={props.labels}
        onRestore={archive?.onRestore} onRestored={focus.focusRestored} />
    </section>
  )
}
