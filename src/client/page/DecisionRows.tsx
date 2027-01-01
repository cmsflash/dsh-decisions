/** Decision rows and their expanded, interactive bodies on the global page and in Manager panels. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react'
import { StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { DecisionRecord, ItemSummary } from '../../host/types.ts'
import type { ThreadBodiesState } from '../contract.ts'
import { DecisionItem, type CollapseReveal } from '../decisions/DecisionItem.tsx'
import { formatTime } from '../decisions/format.ts'
import { markerOf } from '../decisions/marker-state.ts'
import { IDLE_ITEM, latestRecord, type ItemUi } from '../decisions/view-store.ts'
import { decisionMarkdown, joined } from '../../host/markdown.ts'
import { ArchivedFollowUps } from '../archive/ArchivedFollowUps.tsx'
import { ItemDocument, ItemMarkdown, ItemMarkdownScope } from '../shared/ItemMarkdown.tsx'
import { answeredEntries, decisionWords } from '../shared/words.ts'
import { EntryText, withImages } from '../shared/images.tsx'
import css from './page.module.css'
import { openAge } from './model.ts'
import { EMPTY_THREAD_BODIES, pageMarkdownLabels, type PageItemFace } from './shared.ts'
import { ArchiveButton } from '../shared/ArchiveButton.tsx'
import { ReadAloudButton } from '../shared/read-aloud.tsx'
import { archiveFailureCode, archiveFailureMessage } from '../shared/archive-failure.ts'
import { captureCollapseOrigin, playCollapseMotion, type CollapseMotionOrigin } from './collapse-motion.ts'

/** Props of one expanded decision body. */
export interface ExpandedDecisionProps extends PageItemFace {
  readonly summary: ItemSummary
  readonly archived?: boolean
  readonly onRemoved?: (() => void) | undefined
  readonly collapseReveal?: CollapseReveal | undefined
}

function verticalScroller(row: HTMLElement): HTMLElement | null {
  let scroller: HTMLElement | null = row.parentElement
  while (scroller !== null) {
    const overflow = getComputedStyle(scroller).overflowY
    if (overflow === 'auto' || overflow === 'scroll') return scroller
    scroller = scroller.parentElement
  }
  return null
}

function rowTopMargin(row: HTMLElement): number {
  return Number.parseFloat(getComputedStyle(row).scrollMarginTop) || 0
}

/**
 * Scroll the nearest vertical scroll container so a collapsed global row sits back in view.
 * @param row - the collapsed decision row element.
 * @param alignTop - align the row to the top edge even when scroll anchoring left it lower in the viewport.
 */
export function revealRow(row: HTMLElement, alignTop = false): void {
  const scroller = verticalScroller(row)
  if (scroller === null) return
  const view = scroller.getBoundingClientRect()
  const box = row.getBoundingClientRect()
  const top = view.top + rowTopMargin(row)
  if (alignTop || box.top < top || box.bottom > view.bottom) scroller.scrollTop += box.top - top
}

function threadBodies(state: ThreadBodiesState | undefined): ThreadBodiesState {
  return state ?? EMPTY_THREAD_BODIES
}

function decisionBody(state: ThreadBodiesState, summary: ItemSummary): DecisionRecord | undefined {
  return state.view?.items.find((item): item is DecisionRecord => item.id === summary.id && item.kind === 'decision')
}

/**
 * Mount one full decision body on demand, using the same component as the per-thread view.
 * @param props - summary, per-thread body hooks, actions and Markdown link handlers.
 * @returns the full interactive item, or the text alone of an archived thread's item.
 */
export function ExpandedDecision(props: ExpandedDecisionProps): ReactElement {
  const { summary, archived = false } = props
  const bodies = props.bodies(summary.sessionId, threadBodies)
  const threadRunning = props.statuses(state => state.get(summary.sessionId)?.running === true)
  const [ui, setUi] = useState<ItemUi>(IDLE_ITEM)
  const [lastState, setLastState] = useState(summary.state)
  if (lastState !== summary.state) {
    setLastState(summary.state)
    if (summary.state === 'open') setUi(IDLE_ITEM)
  }
  const labels = useMemo(() => pageMarkdownLabels(props.t), [props.t])
  const words = useMemo(() => decisionWords(props.t), [props.t])
  const fetched = decisionBody(bodies, summary)
  const record = fetched === undefined ? undefined : latestRecord(fetched, ui.record)
  const retry = <button type="button" className={css.button} onClick={() => { props.refresh(summary.sessionId) }}>{props.t('page.retry')}</button>
  let content: ReactElement
  if (bodies.view === undefined) {
    content = bodies.status === 'error'
      ? <div className={css.notice} role="alert">{props.t('page.loadError')} {retry}</div>
      : <div className={css.loading} role="status" aria-label={props.t('page.loading')}><StateDot state="ongoing" /></div>
  } else if (record === undefined) {
    content = <div className={css.notice} role="alert">{props.t('page.itemUnavailable')} {retry}</div>
  } else if (archived) {
    const written = decisionMarkdown(record, summary.label, words)
    const answered = answeredEntries(record.followUps)
    content = (
      <>
        <div className={css.archivedNotice}>{props.t('page.archivedAnswer')}</div>
        <div className={css.archivedItemControls}>
          <ReadAloudButton sessionId={record.sessionId} itemId={record.id} label={summary.label} />
        </div>
        {withImages(record.followUps) ? (
          <>
            <ItemMarkdown labels={labels} headed text={joined([
              written.heading, written.comment, written.context, written.options, written.drafts, written.followUpsLabel,
            ])} />
            {written.followUps.map((entry) => {
              const source = record.followUps.find(candidate => candidate.index === entry.index)!
              return (
                <EntryText key={entry.index} question={entry.question} sessionId={record.sessionId} labels={labels}
                  images={source.images} answerImages={source.answerImages}
                  answer={answered.has(entry.index) ? entry.answer : undefined} />
              )
            })}
            <ItemMarkdown labels={labels} text={written.recommendation} />
          </>
        ) : (
          <ItemMarkdown labels={labels} headed text={joined([
            written.heading, written.comment, written.context, written.options, written.drafts,
            written.followUps.length === 0 ? undefined : written.followUpsLabel,
            ...written.followUps.flatMap(entry => [entry.question, answered.has(entry.index) ? entry.answer : undefined]),
            written.recommendation,
          ])} />
        )}
        <ArchivedFollowUps item={record} label={summary.label} t={props.t} labels={labels} />
      </>
    )
  } else {
    content = (
      <DecisionItem item={record} label={summary.label} t={props.t} labels={labels} from="page" ui={ui}
        onUi={(patch) => { setUi(current => ({ ...current, ...patch })) }} requests={props.requests}
        onEmptyArchive={props.focusArchive} onRemoved={props.onRemoved} collapseReveal={props.collapseReveal}
        threadRunning={threadRunning} />
    )
  }
  const openFile = props.openFile === undefined ? undefined : (path: string, options?: { line?: number }): void => {
    props.openFile?.(summary.sessionId, path, options)
  }
  return (
    <ItemMarkdownScope openFile={openFile} openExternalLink={props.openExternalLink}>
      <div className={css.expanded}><ItemDocument>{content}</ItemDocument>{bodies.status === 'error' && bodies.view !== undefined && retry}</div>
    </ItemMarkdownScope>
  )
}

/**
 * Render a row whose decision was answered during the visit.
 * @param props - summary, its thread, and the shared item face.
 * @returns the answer's marker in the row's place; nothing once the answer can no longer be retracted.
 */
function AnsweredDecisionRow(props: ExpandedDecisionProps): ReactElement | null {
  const { summary } = props
  const record = props.bodies(summary.sessionId, state => decisionBody(threadBodies(state), summary))
  if (record !== undefined && markerOf(record).kind === 'settled') return null
  return (
    <article className={`${css.summaryRow} ${css.settled}`} data-page-item={summary.id}>
      <ExpandedDecision {...props} />
    </article>
  )
}

/**
 * Render one collapsible summary row on the global Decisions page.
 * @param props - summary, its thread, and the shared item face.
 * @returns the row and, while expanded, its complete item; once the item is answered, its marker alone, in the row's
 * place, until the answer can no longer be retracted.
 */
export function DecisionSummaryRow(props: ExpandedDecisionProps): ReactElement | null {
  const { summary } = props
  const [expanded, setExpanded] = useState(false)
  const [archivePending, setArchivePending] = useState(false)
  const [archiveError, setArchiveError] = useState<string | null | undefined>(null)
  const [removed, setRemoved] = useState(false)
  const [locallyAnswered, setLocallyAnswered] = useState(false)
  const [carriedOut, setCarriedOut] = useState(false)
  const [animating, setAnimating] = useState(false)
  const age = openAge(summary.raisedAt, Date.now())
  const settled = props.archived !== true && summary.state !== 'open'
  const pendingReveal = useRef<{
    readonly alignTop: boolean
    readonly motion: CollapseMotionOrigin | undefined
    scrolled: boolean
    stopScroll: (() => void) | undefined
    row?: HTMLElement
  } | null>(null)
  const cancelMotion = useRef<(() => void) | undefined>(undefined)
  useEffect(() => () => {
    pendingReveal.current?.stopScroll?.()
    cancelMotion.current?.()
  }, [])
  const runReveal = (row: HTMLElement, pending: {
    readonly alignTop: boolean
    readonly motion: CollapseMotionOrigin | undefined
    readonly scrolled: boolean
    readonly stopScroll: (() => void) | undefined
  }): void => {
    pending.stopScroll?.()
    pendingReveal.current = null
    cancelMotion.current?.()
    revealRow(row, pending.alignTop)
    // Skip the spring if the user scrolled during a slow RPC so the ghost does not jump from a stale rect.
    if (pending.motion === undefined || pending.scrolled) return
    cancelMotion.current = playCollapseMotion(row, pending.motion, pending.alignTop, (active) => {
      if (!active) cancelMotion.current = undefined
      setAnimating(active)
    })
  }
  useLayoutEffect(() => {
    const pending = pendingReveal.current
    if (locallyAnswered && pending?.row !== undefined) runReveal(pending.row, pending)
  }, [locallyAnswered])
  const collapseReveal = useMemo<CollapseReveal>(() => ({
    start: (element, trigger) => {
      pendingReveal.current?.stopScroll?.()
      const row = element.closest<HTMLElement>('[data-page-item]') as HTMLElement
      const scroller = verticalScroller(row)
      const alignTop = scroller !== null
        && row.getBoundingClientRect().top < scroller.getBoundingClientRect().top + rowTopMargin(row)
      const motion = scroller === null ? undefined : captureCollapseOrigin(row, element, scroller, alignTop, trigger)
      const pending: NonNullable<typeof pendingReveal.current> = {
        alignTop, motion, scrolled: false, stopScroll: undefined,
      }
      if (motion !== undefined) {
        const onScroll = (): void => { pending.scrolled = true }
        motion.scroller.addEventListener('scroll', onScroll, { passive: true, once: true })
        pending.stopScroll = () => { motion.scroller.removeEventListener('scroll', onScroll) }
      }
      pendingReveal.current = pending
    },
    cancel: () => {
      pendingReveal.current?.stopScroll?.()
      pendingReveal.current = null
    },
    shown: (element) => {
      setCarriedOut(false)
      setLocallyAnswered(true)
      const pending = pendingReveal.current
      if (pending === null) return
      pending.row = element.closest<HTMLElement>('[data-page-item]') as HTMLElement
    },
    reopened: () => {
      cancelMotion.current?.()
      setCarriedOut(false)
      setLocallyAnswered(false)
    },
    settled: () => {
      cancelMotion.current?.()
      setCarriedOut(true)
    },
  }), [])
  if (removed || carriedOut) return null
  if (settled && !expanded) return <AnsweredDecisionRow {...props} />
  const archive = async (): Promise<boolean> => {
    setArchiveError(null)
    setArchivePending(true)
    try {
      const result = await props.requests.archive({ itemId: summary.id })
      if (!result.ok) {
        setArchiveError(result.error.code)
        return false
      }
    } catch (error: unknown) {
      setArchiveError(archiveFailureCode(error))
      return false
    } finally {
      setArchivePending(false)
    }
    props.requests.readAloud?.stopItem(summary.sessionId, summary.id)
    setRemoved(true)
    return true
  }
  return (
    <article className={locallyAnswered ? `${css.summaryRow} ${css.settled}` : css.summaryRow} data-page-item={summary.id}
      data-collapse-animating={animating ? '' : undefined}>
      {!locallyAnswered && (
        <div className={css.summaryHeading}>
          <button type="button" className={css.summaryToggle} aria-label={`${summary.label}. ${summary.title}`} aria-expanded={expanded} onClick={() => { setExpanded(!expanded) }}>
            <span className={css.summaryToggleBody}>
              <span className={css.itemLabel} data-page-label="">{summary.label}</span>
              {!expanded && <span className={css.itemTitle}>{summary.title}</span>}
            </span>
          </button>
          <button type="button" className={css.openThread} onClick={() => { props.openItem(summary.sessionId) }}>
            {props.t('page.openThread')}
          </button>
          {!expanded && props.archived !== true && props.requests.archiveSupported && (
            <ArchiveButton itemId={summary.id} label={summary.label} t={props.t} pending={archivePending}
              onArchive={archive} onEmpty={props.focusArchive} />
          )}
        </div>
      )}
      {!locallyAnswered && (
        <div className={css.summaryMeta}>
          <span>
            {summary.importedAt === undefined
              ? props.t(`page.age.${age.unit}`, { count: age.count })
              : props.t('page.imported', { date: formatTime(summary.importedAt) })}
          </span>
          <span>{props.t(`page.move.${summary.move}`)}</span>
        </div>
      )}
      {archiveError !== null && <div className={css.notice} role="alert">{archiveFailureMessage(props.t, archiveError, summary.label, 'archive')}</div>}
      {expanded && <ExpandedDecision {...props} collapseReveal={collapseReveal} onRemoved={() => { setRemoved(true) }} />}
    </article>
  )
}

/**
 * Give a nested thread group its relative indentation through one runtime layout value.
 * @param depth - nesting level, starting at zero.
 * @returns the custom property consumed by the page stylesheet.
 */
export function depthStyle(depth: number): CSSProperties {
  return { '--page-depth': depth } as CSSProperties
}
