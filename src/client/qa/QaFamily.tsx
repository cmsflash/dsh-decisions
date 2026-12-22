/** One Q&A family: its questions and answers as the file writes them, and the line that asks a follow-up. */
import { useState, type ReactElement } from 'react'
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AttachedImage, QaFamilyRecord } from '../../host/types.ts'
import { ArchivedFollowUps } from '../archive/ArchivedFollowUps.tsx'
import type { DecisionsActions } from '../contract.ts'
import { useFollowUpFocus } from '../shared/archive-focus.ts'
import { InlineInput } from '../shared/InlineInput.tsx'
import { sendFailureText } from '../shared/images.tsx'
import { browserTimeZone } from '../shared/timeZone.ts'
import { archiveFailureCode, archiveFailureMessage } from '../shared/archive-failure.ts'
import { useQaFollowUpArchive } from './entry-actions.ts'
import { QaEntries } from './QaEntries.tsx'
import css from './qa.module.css'

/** Props of one Q&A family. */
export interface QaFamilyProps {
  readonly item: QaFamilyRecord
  readonly label: string
  readonly t: TranslateNS<'decisions'>
  readonly labels: MarkdownLabels
  readonly actions: DecisionsActions
  readonly threadArchived?: boolean
  readonly threadRunning?: boolean
  readonly onEmptyArchive: () => void
}

/**
 * Render one Q&A family.
 * @param props - the stored family, its thread-specific label, actions and Markdown chrome.
 * @returns each question that was not dropped with its answer, and the follow-up line. A question the thread has not
 * answered or dispatched has no answer line.
 */
export function QaFamily(props: QaFamilyProps): ReactElement | null {
  const { item, label, t, labels, actions } = props
  const [failure, setFailure] = useState<
    { readonly kind: 'followUp'; readonly text: string }
    | { readonly kind: 'archive'; readonly code: string | undefined; readonly label: string }
    | null
  >(null)
  const [archiving, setArchiving] = useState(false)
  const [archived, setArchived] = useState(false)
  const focus = useFollowUpFocus(item.id)
  const followUpArchive = useQaFollowUpArchive(
    item, actions, (code, entryLabel) => { setFailure({ kind: 'archive', code, label: entryLabel }) }, () => { setFailure(null) },
  )
  const current = followUpArchive.current
  const archivable = actions.archiveSupported && props.threadArchived !== true
  const followUp = async (text: string, images: readonly AttachedImage[]): Promise<void> => {
    setFailure(null)
    try {
      const result = await actions.followUp({
        itemId: current.id, text, ...images.length === 0 ? {} : { images }, from: 'view', clientTimeZone: browserTimeZone(),
      })
      if (result.ok && result.value.outcome === 'recorded') {
        if (result.value.item?.kind === 'qa') followUpArchive.setLatest(result.value.item)
        return
      }
      const explained = result.ok ? undefined : sendFailureText(result.error, t)
      setFailure({ kind: 'followUp', text: explained ?? (result.ok && result.value.outcome === 'archived' ? t('qa.archived') : t('qa.sendFailed')) })
    } catch {
      setFailure({ kind: 'followUp', text: t('qa.sendFailed') })
    }
    throw new Error('the follow-up was not recorded')
  }
  if (archived) return null
  const archive = async (): Promise<boolean> => {
    setFailure(null)
    setArchiving(true)
    try {
      const result = await actions.archive({ itemId: current.id })
      if (!result.ok) {
        setFailure({ kind: 'archive', code: result.error.code, label })
        return false
      }
    } catch (error: unknown) {
      setFailure({ kind: 'archive', code: archiveFailureCode(error), label })
      return false
    } finally {
      setArchiving(false)
    }
    setArchived(true)
    return true
  }
  return (
    <article className={css.item} data-qa={label} data-item-id={current.id}>
      <QaEntries item={current} label={label} t={t} labels={labels}
        threadRunning={props.threadRunning} threadArchived={props.threadArchived}
        archive={archivable ? { pending: archiving, run: archive, onEmpty: props.onEmptyArchive } : undefined}
        archiveEntry={archivable ? { pendingIndex: followUpArchive.pendingIndex, run: followUpArchive.archiveEntry, onEmpty: focus.focusArchive } : undefined} />
      <InlineInput box="follow-up" draftKey={`qa.followUp.${current.id}`} sessionId={current.sessionId} placeholder={t('qa.followUp.placeholder', { label })} sendLabel={t('qa.followUp.send', { label })} onSend={followUp} />
      <ArchivedFollowUps item={current} label={label} t={t} labels={labels}
        onRestore={archivable ? followUpArchive.restoreEntry : undefined} onRestored={focus.focusRestored} />
      {failure !== null && <div className={css.notice} role="alert">{failure.kind === 'followUp' ? failure.text : archiveFailureMessage(t, failure.code, failure.label, 'archive')}</div>}
    </article>
  )
}
