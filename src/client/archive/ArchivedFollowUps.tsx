/** Inline disclosure of archived follow-ups under a decision or Q&A family, with per-entry Restore. */
import { useMemo, useState, type ReactElement } from 'react'
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { entryMarkdown } from '../../host/markdown.ts'
import type { DecisionRecord, QaEntry, QaFamilyRecord } from '../../host/types.ts'
import { formatTime } from '../decisions/format.ts'
import { archiveFailureMessage } from '../shared/archive-failure.ts'
import { archiveRootOf } from '../shared/ArchiveButton.tsx'
import { EntryText } from '../shared/images.tsx'
import { ReadAloudButton } from '../shared/read-aloud.tsx'
import { swallowClicks } from '../shared/swallowClicks.ts'
import { decisionWords, qaWords } from '../shared/words.ts'
import css from './archive.module.css'

/** Outcome of restoring one archived follow-up. */
export type RestoreFollowUpResult = { readonly ok: true } | { readonly ok: false; readonly code?: string | undefined }

/** Props of the inline archived follow-ups disclosure. */
export interface ArchivedFollowUpsProps {
  readonly item: DecisionRecord | QaFamilyRecord
  readonly label: string
  readonly t: TranslateNS<'decisions'>
  readonly labels: MarkdownLabels
  /** Omit to render read-only rows (inside an archived parent item or an archived thread). */
  readonly onRestore?: ((entryIndex: number) => Promise<RestoreFollowUpResult>) | undefined
  readonly onRestored?: ((entryIndex: number) => void) | undefined
}

type ArchivedEntry = QaEntry & { readonly archivedAt: string }

function archivedEntriesOf(item: DecisionRecord | QaFamilyRecord): ArchivedEntry[] {
  const entries = item.kind === 'decision' ? item.followUps : item.entries
  return entries
    .filter((entry): entry is ArchivedEntry => entry.index >= 1 && entry.dropped === undefined && entry.archivedAt !== undefined)
    .sort((a, b) => b.archivedAt.localeCompare(a.archivedAt) || b.index - a.index)
}

function ArchivedFollowUpRow({ item, entry, label, t, labels, restoring, error, onRestore }: {
  readonly item: DecisionRecord | QaFamilyRecord
  readonly entry: ArchivedEntry
  readonly label: string
  readonly t: TranslateNS<'decisions'>
  readonly labels: MarkdownLabels
  readonly restoring: boolean
  readonly error: string | null | undefined
  readonly onRestore?: ((entryIndex: number, anchor: HTMLElement) => void) | undefined
}): ReactElement {
  const [expanded, setExpanded] = useState(false)
  const words = useMemo(() => item.kind === 'decision' ? decisionWords(t) : qaWords(t), [item.kind, t])
  const entryLabel = `${label}.${entry.index}`
  const written = useMemo(
    () => entryMarkdown(entry, item.kind === 'decision' ? undefined : entryLabel, words),
    [entry, entryLabel, item.kind, words],
  )
  const hasAnswer = entry.answer !== undefined || entry.dispatchedTo !== undefined
  return (
    <article className={css.followUpRecord} data-archived-follow-up={entryLabel}>
      <div className={css.recordHeading}>
        <button type="button" className={css.recordToggle} aria-label={`${entryLabel}. ${entry.question}`} aria-expanded={expanded}
          onClick={() => { setExpanded(!expanded) }}>
          <span className={css.itemLabel}>{entryLabel}</span>
          {!expanded && <span className={css.itemTitle}>{entry.question}</span>}
        </button>
        {onRestore !== undefined && (
          <button type="button" className={css.action} aria-label={t('archive.restore', { label: entryLabel })}
            aria-busy={restoring} disabled={restoring} onClick={(event) => { onRestore(entry.index, event.currentTarget) }}>
            {t('archive.restoreShort')}
          </button>
        )}
      </div>
      <div className={css.reason}>{t('archive.reason.user', { time: formatTime(entry.archivedAt) })}</div>
      {error !== null && <div className={css.notice} role="alert">{archiveFailureMessage(t, error, entryLabel, 'restore')}</div>}
      {expanded && (
        <div className={css.expanded}>
          {entry.answer !== undefined && (
            <div className={css.itemControls}>
              <ReadAloudButton sessionId={item.sessionId} itemId={item.id} entryIndex={entry.index} label={entryLabel} />
            </div>
          )}
          <EntryText question={written.question} images={entry.images} answerImages={entry.answerImages}
            sessionId={item.sessionId} labels={labels}
            answer={hasAnswer ? written.answer : undefined} />
        </div>
      )}
    </article>
  )
}

/**
 * Render an inline disclosure of archived follow-ups under a decision or Q&A family.
 * @param props - owning item, label, localization, Markdown chrome and optional restore handler.
 * @returns the disclosure, or nothing when no follow-up is archived.
 */
export function ArchivedFollowUps(props: ArchivedFollowUpsProps): ReactElement | null {
  const { item, label, t, labels, onRestore, onRestored } = props
  const [expanded, setExpanded] = useState(false)
  const [restoring, setRestoring] = useState<ReadonlySet<number>>(new Set())
  const [errors, setErrors] = useState<ReadonlyMap<number, string | undefined>>(new Map())
  const entries = useMemo(() => archivedEntriesOf(item), [item])
  if (entries.length === 0) return null
  const restore = onRestore === undefined ? undefined : (entryIndex: number, anchor: HTMLElement): void => {
    const root = archiveRootOf(anchor)
    const { left, right, top, bottom } = anchor.getBoundingClientRect()
    setRestoring(current => new Set(current).add(entryIndex))
    setErrors((current) => {
      const next = new Map(current)
      next.delete(entryIndex)
      return next
    })
    void onRestore(entryIndex).then((result) => {
      setRestoring((current) => {
        const next = new Set(current)
        next.delete(entryIndex)
        return next
      })
      if (!result.ok) {
        setErrors(current => new Map(current).set(entryIndex, result.code))
        return
      }
      swallowClicks(root, { left, right, top, bottom })
      onRestored?.(entryIndex)
    })
  }
  return (
    <section className={css.followUpArchive} aria-label={t('archive.followUpsLabel')}>
      <button type="button" className={css.disclosure} data-archive-followups={item.id}
        aria-expanded={expanded} onClick={() => { setExpanded(!expanded) }}>
        {t('archive.followUpsCounted', { count: entries.length })}
      </button>
      {expanded && (
        <div className={css.body}>
          {entries.map(entry => (
            <ArchivedFollowUpRow key={entry.index} item={item} entry={entry} label={label} t={t} labels={labels}
              restoring={restoring.has(entry.index)} error={errors.has(entry.index) ? errors.get(entry.index) : null}
              onRestore={restore} />
          ))}
        </div>
      )}
    </section>
  )
}
