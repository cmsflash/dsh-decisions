/** An on-demand disclosure of archived decisions or Q&A families, with one Restore action per record. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react'
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SnapshotSelectorHook, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { decisionMarkdown, joined, withoutHeadings } from '../../host/markdown.ts'
import type {
  ArchivedDecisionRecord, ArchivedItemRecord, ArchivedQaFamilyRecord, DecisionItemId,
} from '../../host/types.ts'
import type { ArchiveListState, ArchiveScope } from '../contract.ts'
import { formatTime } from '../decisions/format.ts'
import { markerText } from '../decisions/AnswerMarker.tsx'
import { standingAnswer } from '../decisions/marker-state.ts'
import { ItemDocument, ItemMarkdown, itemMarkdownLabels, ItemMarkdownScope, labelledMarkdown, presentedEntryAnswer } from '../shared/ItemMarkdown.tsx'
import { QaEntries } from '../qa/QaEntries.tsx'
import { ArchivedFollowUps } from './ArchivedFollowUps.tsx'
import { focusRestoredHeading } from '../shared/archive-focus.ts'
import { swallowClicks } from '../shared/swallowClicks.ts'
import { archiveRootOf } from '../shared/ArchiveButton.tsx'
import { archiveFailureMessage } from '../shared/archive-failure.ts'
import { answeredEntries, decisionWords } from '../shared/words.ts'
import { EntryText, ImageStrip, withImages } from '../shared/images.tsx'
import css from './archive.module.css'
import { EMPTY } from './state.ts'

const REASON_KEY = {
  done: 'archive.reason.done', closed: 'archive.reason.closed', dropped: 'archive.reason.dropped', user: 'archive.reason.user',
} as const satisfies Record<ArchivedItemRecord['archivedReason'], string>

/** One thread's loaded archived records in a global group. */
export interface ArchiveGroup {
  readonly sessionId: SessionId
  readonly title: string
  readonly depth: number
  readonly items: readonly ArchivedItemRecord[]
}

/** Props of one archive disclosure. */
export interface ArchivedItemsProps {
  readonly scope: ArchiveScope
  readonly useArchive: SnapshotSelectorHook<ArchiveListState | undefined>
  readonly open: () => void
  readonly close: () => void
  readonly more: () => void
  readonly restore: (itemId: DecisionItemId) => Promise<boolean>
  readonly focusRestored?: ((itemId: DecisionItemId) => void) | undefined
  readonly t: TranslateNS<'decisions'>
  readonly letterFor: (sessionId: SessionId) => string
  readonly groups?: (items: readonly ArchivedItemRecord[]) => readonly ArchiveGroup[]
  readonly openItem?: ((sessionId: SessionId) => void) | undefined
  readonly openFile?: ((sessionId: SessionId, path: string, options?: { line?: number }) => void) | undefined
  readonly openExternalLink: (url: string) => void
}

function reasonLine(record: ArchivedItemRecord, t: TranslateNS<'decisions'>): string {
  return t(REASON_KEY[record.archivedReason], { time: formatTime(record.archivedAt) })
}

function DecisionBody({ record, label, t, labels }: {
  readonly record: ArchivedDecisionRecord
  readonly label: string
  readonly t: TranslateNS<'decisions'>
  readonly labels: MarkdownLabels
}): ReactElement {
  const words = useMemo(() => decisionWords(t), [t])
  const written = decisionMarkdown(record, label, words)
  const answered = answeredEntries(record.followUps)
  const answer = record.state === 'answered' ? standingAnswer(record) : undefined
  return (
    <>
      {withImages(record.followUps) ? (
        <>
          <ItemMarkdown labels={labels} headed text={joined([
            written.heading, written.comment, labelledMarkdown(words.context, withoutHeadings(record.context)), written.options, written.drafts,
            written.followUpsLabel,
          ])} />
          {written.followUps.map((entry) => {
            const source = record.followUps.find(candidate => candidate.index === entry.index)!
            return (
              <EntryText key={entry.index} question={entry.question} images={source.images} answerImages={source.answerImages}
                sessionId={record.sessionId} labels={labels}
                answer={answered.has(entry.index) ? presentedEntryAnswer(entry, source) : undefined} />
            )
          })}
          <ItemMarkdown labels={labels} text={written.recommendation} />
        </>
      ) : (
        <ItemMarkdown labels={labels} headed text={joined([
          written.heading, written.comment, labelledMarkdown(words.context, withoutHeadings(record.context)), written.options, written.drafts,
          written.followUps.length === 0 ? undefined : written.followUpsLabel,
          ...written.followUps.flatMap(entry => [entry.question, answered.has(entry.index) ? presentedEntryAnswer(entry, record.followUps.find(source => source.index === entry.index)!) : undefined]),
          written.recommendation,
        ])} />
      )}
      <ArchivedFollowUps item={record} label={label} t={t} labels={labels} />
      {answer !== undefined && <div className={css.answerLine}>{markerText(answer, label, t, record.consequence?.text)}</div>}
      {answer !== undefined && <ImageStrip sessionId={record.sessionId} images={answer.images} />}
    </>
  )
}

function QaBody({ record, label, t, labels }: {
  readonly record: ArchivedQaFamilyRecord
  readonly label: string
  readonly t: TranslateNS<'decisions'>
  readonly labels: MarkdownLabels
}): ReactElement {
  return (
    <>
      <QaEntries item={record} label={label} t={t} labels={labels} inArchive />
      <ArchivedFollowUps item={record} label={label} t={t} labels={labels} />
    </>
  )
}

function titleOf(record: ArchivedItemRecord, label: string): string {
  if (record.kind === 'decision') return record.title
  if (record.kind === 'qa') return record.entries[0]?.question ?? record.about ?? label
  /* v8 ignore next 2 -- archive disclosures request only decision or qa */
  return record.title
}

function ArchivedRow({ record, letter, page, t, labels, openItem, openFile, openExternalLink, state, onRestore }: {
  readonly record: ArchivedItemRecord
  readonly letter: string
  readonly page: boolean
  readonly t: TranslateNS<'decisions'>
  readonly labels: MarkdownLabels
  readonly openItem?: ((sessionId: SessionId) => void) | undefined
  readonly openFile?: ((sessionId: SessionId, path: string, options?: { line?: number }) => void) | undefined
  readonly openExternalLink: (url: string) => void
  readonly state: ArchiveListState
  readonly onRestore: (itemId: DecisionItemId, anchor: HTMLElement) => void
}): ReactElement | null {
  const [expanded, setExpanded] = useState(false)
  const label = `${letter}${record.number}`
  const rowLabel = record.answerOnly ? t('archive.answer', { label }) : label
  const title = titleOf(record, label)
  const error = state.restoreErrors.get(record.id)
  const openItemFile = openFile === undefined ? undefined : (path: string, options?: { line?: number }): void => {
    openFile(record.sessionId, path, options)
  }
  if (record.kind === 'log') {
    /* v8 ignore next 2 -- only decision and qa disclosures create this row */
    return null
  }
  return (
    <article className={css.archiveRecord} data-archive-item={record.id}>
      <div className={css.recordHeading}>
        <button type="button" className={css.recordToggle} aria-label={`${rowLabel}. ${title}`} aria-expanded={expanded}
          onClick={() => { setExpanded(!expanded) }}>
          <span className={css.itemLabel}>{rowLabel}</span>
          {!expanded && <span className={css.itemTitle}>{title}</span>}
        </button>
        {page && openItem !== undefined && (
          <button type="button" className={css.action} onClick={() => { openItem(record.sessionId) }}>{t('page.openThread')}</button>
        )}
        <button type="button" className={css.action} aria-label={t('archive.restore', { label: rowLabel })}
          aria-busy={state.restoring.has(record.id)} disabled={state.restoring.has(record.id)} onClick={(event) => { onRestore(record.id, event.currentTarget) }}>
          {t('archive.restoreShort')}
        </button>
      </div>
      <div className={css.reason}>{reasonLine(record, t)}</div>
      {error !== undefined && <div className={css.notice} role="alert">{archiveFailureMessage(t, error, label, 'restore')}</div>}
      {expanded && (
        <ItemMarkdownScope openFile={openItemFile} openExternalLink={openExternalLink}>
          <div className={css.expanded}>
            <ItemDocument>
              {record.kind === 'decision'
                ? <DecisionBody record={record} label={label} t={t} labels={labels} />
                : <QaBody record={record} label={label} t={t} labels={labels} />}
            </ItemDocument>
          </div>
        </ItemMarkdownScope>
      )}
    </article>
  )
}

function depthStyle(depth: number): CSSProperties {
  return { '--archive-depth': depth } as CSSProperties
}

/**
 * Render a plain archive disclosure, closed on every visit and loading only after it is opened.
 * @param props - archive source, grouping, localization and link actions.
 * @returns the disclosure, or nothing when unsupported or no archived record remains.
 */
export function ArchivedItems(props: ArchivedItemsProps): ReactElement | null {
  const state = props.useArchive(current => current) ?? EMPTY
  const [expanded, setExpanded] = useState(false)
  const opened = useRef(false)
  const close = useRef(props.close)
  close.current = props.close
  const [pendingFocus, setPendingFocus] = useState<DecisionItemId | undefined>()
  const labels = useMemo(() => itemMarkdownLabels({
    copy: props.t('decisions.markdown.copy'), copied: props.t('decisions.markdown.copied'), code: props.t('decisions.markdown.code'),
    wrap: props.t('decisions.markdown.wrap'), unwrap: props.t('decisions.markdown.unwrap'), footnotes: props.t('decisions.markdown.footnotes'),
  }), [props.t])
  useEffect(() => () => { if (opened.current) close.current() }, [])
  useEffect(() => {
    if (pendingFocus !== undefined && focusRestoredHeading(pendingFocus)) setPendingFocus(undefined)
  })
  const page = props.groups !== undefined
  const groups = props.groups?.(state.items) ?? []
  const exhaustedEmpty = state.status === 'ready' && state.items.length === 0 && state.nextCursor === undefined
  if (!state.supported || (state.total === 0 && state.items.length === 0) || (exhaustedEmpty && opened.current)) return null
  const toggle = (): void => {
    if (expanded) {
      setExpanded(false)
      opened.current = false
      props.close()
      return
    }
    setExpanded(true)
    opened.current = true
    props.open()
  }
  const retry = (): void => {
    if (state.errorPage === 'next') props.more()
    else props.open()
  }
  const restore = (itemId: DecisionItemId, anchor: HTMLElement): void => {
    const root = archiveRootOf(anchor)
    const { left, right, top, bottom } = anchor.getBoundingClientRect()
    void props.restore(itemId).then((restored) => {
      if (!restored) return
      swallowClicks(root, { left, right, top, bottom })
      if (props.focusRestored === undefined) setPendingFocus(itemId)
      else props.focusRestored(itemId)
    })
  }
  const notice = state.loadError === null ? null : (
    <div className={css.notice} role="alert">{archiveFailureMessage(props.t, state.loadError, '', 'load')} <button type="button" className={css.action} onClick={retry}>{props.t('archive.retry')}</button></div>
  )
  return (
    <section className={css.archive} aria-label={page ? props.t('archive.pageLabel') : props.t('archive.label')}>
      <button type="button" className={css.disclosure} data-archive-disclosure={props.scope.kind}
        data-archive-scope={props.scope.sessionId ?? ''}
        aria-expanded={expanded} onClick={toggle}>
        {page ? props.t('archive.pageCounted', { count: state.total }) : props.t('archive.counted', { count: state.total })}
      </button>
      {expanded && (
        <div className={css.body}>
          {state.status === 'loading' && state.items.length === 0 && (
            <div role="status" aria-label={props.t('archive.loading')}><div className={css.skeleton} /><div className={css.skeleton} /></div>
          )}
          {notice}
          {groups.map(group => (
            <section key={group.sessionId} className={css.threadGroup} style={depthStyle(group.depth)}>
              {page && <h3 className={css.threadTitle}>{group.title}</h3>}
              {group.items.map(record => (
                <ArchivedRow key={record.id} record={record} letter={props.letterFor(record.sessionId)} page={page} t={props.t}
                  labels={labels} openItem={props.openItem} openFile={props.openFile} openExternalLink={props.openExternalLink}
                  state={state} onRestore={restore} />
              ))}
            </section>
          ))}
          {!page && state.items.map(record => (
            <ArchivedRow key={record.id} record={record} letter={props.letterFor(record.sessionId)} page={false} t={props.t}
              labels={labels} openFile={props.openFile} openExternalLink={props.openExternalLink} state={state} onRestore={restore} />
          ))}
          {state.status === 'loading' && state.items.length > 0 && <div role="status">{props.t('archive.loading')}</div>}
          {state.nextCursor !== undefined && (
            <button type="button" className={css.more} aria-busy={state.loadingMore} disabled={state.loadingMore} onClick={props.more}>
              {props.t('archive.more')}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
