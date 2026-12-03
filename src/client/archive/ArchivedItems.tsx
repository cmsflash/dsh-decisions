/** An on-demand disclosure of archived decisions or Q&A families, with one Restore action per record. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react'
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SnapshotSelectorHook, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { decisionMarkdown, familyMarkdown, joined } from '../../host/markdown.ts'
import type {
  ArchivedDecisionRecord, ArchivedItemRecord, ArchivedQaFamilyRecord, DecisionItemId,
} from '../../host/types.ts'
import type { ArchiveListState, ArchiveScope } from '../contract.ts'
import { formatTime } from '../decisions/format.ts'
import { markerText } from '../decisions/AnswerMarker.tsx'
import { markerOf } from '../decisions/marker-state.ts'
import { ItemDocument, ItemMarkdown, itemMarkdownLabels, ItemMarkdownScope } from '../shared/ItemMarkdown.tsx'
import { focusRestoredHeading } from '../shared/archive-focus.ts'
import { swallowClicks } from '../shared/swallowClicks.ts'
import { answeredEntries, decisionWords, qaWords } from '../shared/words.ts'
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
  readonly supported: boolean
  readonly useArchive: SnapshotSelectorHook<ArchiveListState | undefined>
  readonly open: () => void
  readonly close: () => void
  readonly more: () => void
  readonly restore: (itemId: DecisionItemId) => Promise<boolean>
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
  const marker = markerOf(record)
  return (
    <>
      <ItemMarkdown labels={labels} headed text={joined([
        written.heading, written.comment, written.context, written.options, written.drafts,
        written.followUps.length === 0 ? undefined : written.followUpsLabel,
        ...written.followUps.flatMap(entry => [entry.question, answered.has(entry.index) ? entry.answer : undefined]),
        written.recommendation,
      ])} />
      {marker.kind !== 'open' && <div className={css.answerLine}>{markerText(marker, label, t)}</div>}
    </>
  )
}

function QaBody({ record, label, t, labels }: {
  readonly record: ArchivedQaFamilyRecord
  readonly label: string
  readonly t: TranslateNS<'decisions'>
  readonly labels: MarkdownLabels
}): ReactElement {
  const words = useMemo(() => qaWords(t), [t])
  const answered = answeredEntries(record.entries)
  return (
    <>
      {familyMarkdown(record, label, words).map(entry => (
        <section key={entry.index} data-qa-entry={entry.index === 0 ? label : `${label}.${entry.index}`}>
          <ItemMarkdown text={joined([entry.question, answered.has(entry.index) ? entry.answer : undefined])} labels={labels} />
        </section>
      ))}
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
  readonly onRestore: (itemId: DecisionItemId) => void
}): ReactElement | null {
  const [expanded, setExpanded] = useState(false)
  const row = useRef<HTMLElement>(null)
  const label = `${letter}${record.number}`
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
    <article ref={row} className={css.archiveRecord} data-archive-item={record.id}>
      <div className={css.recordHeading}>
        <button type="button" className={css.recordToggle} aria-label={`${label}. ${title}`} aria-expanded={expanded}
          onClick={() => { setExpanded(!expanded) }}>
          <span className={css.itemLabel}>{label}</span>
          {!expanded && <span className={css.itemTitle}>{title}</span>}
        </button>
        {page && openItem !== undefined && (
          <button type="button" className={css.action} onClick={() => { openItem(record.sessionId) }}>{t('page.openThread')}</button>
        )}
          <button type="button" className={css.action} aria-label={t('archive.restore', { label })}
          aria-busy={state.restoring.has(record.id)} disabled={state.restoring.has(record.id)}
          onClick={() => {
            /* v8 ignore next 3 -- a mounted restore button cannot be clicked after its row is detached */
            if (row.current === null) return
            const root = row.current.closest<HTMLElement>('[data-decisions-view], [data-qa-view], [data-decisions-page]') ?? row.current
            swallowClicks(root, 'archive')
            onRestore(record.id)
            swallowClicks(root, 'archive')
          }}>
          {t('archive.restoreShort')}
        </button>
      </div>
      <div className={css.reason}>{reasonLine(record, t)}</div>
      {error !== undefined && <div className={css.notice} role="alert">{t('archive.restoreFailed', { label })}</div>}
      {expanded && (
        <ItemMarkdownScope openFile={openItemFile} openExternalLink={openExternalLink}>
          <div className={css.expanded}><ItemDocument>
            {record.kind === 'decision'
              ? <DecisionBody record={record} label={label} t={t} labels={labels} />
              : <QaBody record={record} label={label} t={t} labels={labels} />}
          </ItemDocument></div>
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
  if (!props.supported || (state.total === 0 && state.items.length === 0) || exhaustedEmpty) return null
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
  const restore = (itemId: DecisionItemId): void => {
    void props.restore(itemId).then((restored) => { if (restored) setPendingFocus(itemId) })
  }
  const notice = state.loadError === null ? null : (
    <div className={css.notice} role="alert">{props.t('archive.loadError')} <button type="button" className={css.action} onClick={retry}>{props.t('archive.retry')}</button></div>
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
