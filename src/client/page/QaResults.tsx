/** Searchable Q&A bodies loaded twenty threads at a time on the global page. */
import { useMemo, useState, type ReactElement } from 'react'
import type { AttachedImage, QaFamilyRecord } from '../../host/types.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { ArchivedFollowUps } from '../archive/ArchivedFollowUps.tsx'
import { InlineInput } from '../shared/InlineInput.tsx'
import { ItemDocument, ItemMarkdownScope } from '../shared/ItemMarkdown.tsx'
import { useFollowUpFocus } from '../shared/archive-focus.ts'
import { ArchiveButton } from '../shared/ArchiveButton.tsx'
import { sendQaFollowUp, useQaFollowUpArchive } from '../qa/entry-actions.ts'
import { QaEntries } from '../qa/QaEntries.tsx'
import { archiveFailureCode, archiveFailureMessage } from '../shared/archive-failure.ts'
import css from './page.module.css'
import { qaMatches } from './model.ts'
import { EMPTY_THREAD_BODIES, pageMarkdownLabels, type PageItemFace } from './shared.ts'

const BATCH_SIZE = 20

function QaFamilyResult({ item, label, face }: {
  readonly item: QaFamilyRecord
  readonly label: string
  readonly face: PageItemFace
}): ReactElement | null {
  const [expanded, setExpanded] = useState(false)
  const [pending, setPending] = useState(false)
  const [removed, setRemoved] = useState(false)
  const [failure, setFailure] = useState<
    { readonly kind: 'followUp'; readonly text: string }
    | { readonly kind: 'archive'; readonly code: string | undefined; readonly label: string }
    | null
  >(null)
  const labels = useMemo(() => pageMarkdownLabels(face.t), [face.t])
  const focus = useFollowUpFocus(item.id)
  const threadRunning = face.statuses(state => state.get(item.sessionId)?.running === true)
  const followUpArchive = useQaFollowUpArchive(
    item, face.requests, (code, entryLabel) => { setFailure({ kind: 'archive', code, label: entryLabel }) }, () => { setFailure(null) },
  )
  const current = followUpArchive.current
  if (removed) return null
  const title = current.entries[0]?.question ?? current.about ?? label
  const heading = expanded ? label : `${label}. ${title}`
  const archive = async (): Promise<boolean> => {
    setFailure(null)
    setPending(true)
    try {
      const result = await face.requests.archive({ itemId: current.id })
      if (!result.ok) {
        setFailure({ kind: 'archive', code: result.error.code, label })
        return false
      }
    } catch (error: unknown) {
      setFailure({ kind: 'archive', code: archiveFailureCode(error), label })
      return false
    } finally {
      setPending(false)
    }
    face.requests.readAloud?.stopItem(current.sessionId, current.id, current.entries.map(entry => entry.index))
    setRemoved(true)
    return true
  }
  const followUp = (text: string, images: readonly AttachedImage[]): Promise<void> => sendQaFollowUp({
    itemId: current.id, text, images, from: 'page', actions: face.requests, t: face.t,
    onRecorded: followUpArchive.setLatest,
    onFailure: (message) => { setFailure({ kind: 'followUp', text: message }) },
    clearFailure: () => { setFailure(null) },
  })
  return (
    <article className={css.summaryRow} data-page-item={current.id}>
      <div className={css.summaryHeading}>
        <button type="button" className={css.summaryToggle} aria-label={heading} aria-expanded={expanded} onClick={() => { setExpanded(!expanded) }}>
          <span className={css.summaryToggleBody}>
            <span className={css.itemLabel}>{heading}</span>
          </span>
        </button>
        <button type="button" className={css.openThread} onClick={() => { face.openItem(current.sessionId) }}>{face.t('page.openThread')}</button>
        {!expanded && face.requests.archiveSupported && (
          <ArchiveButton itemId={current.id} label={label} t={face.t} pending={pending} onArchive={archive} onEmpty={face.focusArchive} />
        )}
      </div>
      {failure?.kind === 'archive' && <div className={css.notice} role="alert">{archiveFailureMessage(face.t, failure.code, failure.label, 'archive')}</div>}
      {expanded && (
        <div className={css.expanded}><ItemDocument>
          <QaEntries item={current} label={label} t={face.t} labels={labels}
            entryIds="index" threadRunning={threadRunning}
            archive={face.requests.archiveSupported ? { pending, run: archive, onEmpty: face.focusArchive } : undefined}
            archiveEntry={face.requests.archiveSupported
              ? { pendingIndex: followUpArchive.pendingIndex, run: followUpArchive.archiveEntry, onEmpty: focus.focusArchive }
              : undefined} />
          <InlineInput box="follow-up" draftKey={`qa.followUp.${current.id}`} sessionId={current.sessionId}
            placeholder={face.t('qa.followUp.placeholder', { label })} sendLabel={face.t('qa.followUp.send', { label })} onSend={followUp} />
          {failure?.kind === 'followUp' && <div className={css.notice} role="alert">{failure.text}</div>}
          <ArchivedFollowUps item={current} label={label} t={face.t} labels={labels}
            onRestore={face.requests.archiveSupported ? followUpArchive.restoreEntry : undefined} onRestored={focus.focusRestored} />
        </ItemDocument></div>
      )}
    </article>
  )
}

function QaThread({ sessionId, title, query, face }: {
  readonly sessionId: SessionId
  readonly title: string
  readonly query: string
  readonly face: PageItemFace
}): ReactElement | null {
  const bodies = face.bodies(sessionId, state => state ?? EMPTY_THREAD_BODIES)
  if (bodies.view === undefined) {
    return bodies.status === 'error'
      ? <div className={css.notice} role="alert">{face.t('page.loadError')} <button type="button" className={css.button} onClick={() => { face.refresh(sessionId) }}>{face.t('page.retry')}</button></div>
      : <div className={css.qaLoading} role="status">{face.t('page.qaThreadLoading', { thread: title })}</div>
  }
  const letter = bodies.view.thread?.letters.qa ?? 'Q'
  const families = bodies.view.items.filter((item): item is QaFamilyRecord => item.kind === 'qa' && item.state === 'live' && qaMatches(item, query))
    .sort((a, b) => a.number - b.number)
  if (families.length === 0) return null
  const openFile = face.openFile === undefined ? undefined : (path: string, options?: { line?: number }): void => {
    face.openFile?.(sessionId, path, options)
  }
  return (
    <ItemMarkdownScope openFile={openFile} openExternalLink={face.openExternalLink}>
      <section className={css.threadGroup}>
        <h3 className={css.threadTitle}>{title}</h3>
        {families.map(item => <QaFamilyResult key={item.id} item={item} label={`${letter}${item.number}`} face={face} />)}
      </section>
    </ItemMarkdownScope>
  )
}

/** Q&A browser props. */
export interface QaResultsProps {
  readonly sessionIds: readonly SessionId[]
  readonly query: string
  readonly titleOf: (sessionId: SessionId) => string
  readonly face: PageItemFace
}

/**
 * Render every live Q&A family matching a text query, fetching bodies in batches of twenty threads.
 * @param props - live threads, the active search query, their titles and the shared item face.
 * @returns the families and loading/error states.
 */
export function QaResults({ sessionIds, query, titleOf, face }: QaResultsProps): ReactElement {
  const [limit, setLimit] = useState(BATCH_SIZE)
  const shown = sessionIds.slice(0, limit)
  return (
    <div>
      {sessionIds.length === 0 && <div className={css.empty} role="status">{face.t('page.qaEmpty')}</div>}
      {shown.length > 0 && <div className={css.loadingNote} role="status">{face.t('page.qaLoadingCount', { count: shown.length })}</div>}
      {shown.map(sessionId => <QaThread key={sessionId} sessionId={sessionId} title={titleOf(sessionId)} query={query} face={face} />)}
      {shown.length < sessionIds.length && (
        <button type="button" className={css.button} onClick={() => { setLimit(current => current + BATCH_SIZE) }}>
          {face.t('page.qaLoadMore', { count: Math.min(BATCH_SIZE, sessionIds.length - shown.length) })}
        </button>
      )}
    </div>
  )
}
