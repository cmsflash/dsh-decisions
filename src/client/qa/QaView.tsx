/** The Q&A view of one thread: question families and their follow-up inputs. */
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { questionVisible, verbatim } from '../../host/markdown.ts'
import type { ItemRecord, QaFamilyRecord } from '../../host/types.ts'
import type { ThreadBodiesState } from '../contract.ts'
import { formatTime } from '../decisions/format.ts'
import type { DecisionsViewInjected } from '../decisions/DecisionsView.tsx'
import { DictationProvider } from '../shared/dictation.tsx'
import { ImagesProvider } from '../shared/images.tsx'
import { ReadAloudProvider } from '../shared/read-aloud.tsx'
import { ItemDocument, ItemMarkdown, ItemMarkdownScope } from '../shared/ItemMarkdown.tsx'
import { WaitingStatus } from '../shared/WaitingStatus.tsx'
import { liveQuestions } from '../data/catalog.ts'
import { ArchivedItems } from '../archive/ArchivedItems.tsx'
import { hasArchivedItems } from '../archive/state.ts'
import { useArchiveFocus } from '../shared/archive-focus.ts'
import { ViewCount } from '../shared/ViewCount.tsx'
import { qaMarkdownLabels } from './markdown.ts'
import type { PendingAsk } from './pending-asks.ts'
import { QaFamily } from './QaFamily.tsx'
import css from './qa.module.css'

const SKELETON_ROWS = [0, 1, 2]
const NO_PENDING_ASKS: readonly PendingAsk[] = []

function identity<T>(value: T): T {
  return value
}

/** What the Q&A area injects into its view for one thread. */
export interface QaViewInjected extends DecisionsViewInjected {
  hooks: DecisionsViewInjected['hooks'] & {
    pendingAsks: ObservableSnapshot<readonly PendingAsk[]>
  }
}

/** Full props of the Q&A view. */
export type QaViewProps = ConvViewProps & InjectFace<QaViewInjected> & PropsLocale<'decisions'>

/** The families the view lists: those not dropped that still have a question, by number. */
function listed(items: readonly ItemRecord[]): QaFamilyRecord[] {
  return items
    .filter((item): item is QaFamilyRecord => item.kind === 'qa' && item.state === 'live' && item.entries.some(questionVisible))
    .sort((a, b) => a.number - b.number)
}

function answerReceipt(view: ThreadBodiesState['view']): string {
  if (view === undefined) return ''
  return view.items.flatMap(item => item.kind === 'qa'
    ? item.entries.flatMap(entry => entry.answeredAt === undefined ? [] : [`${item.id}:${entry.index}:${entry.answeredAt}`])
    : []).join('|')
}

/**
 * Render the Q&A view of the current thread.
 * @param props - the thread's bodies and catalog hooks, requests, extension lists and locale seat.
 * @returns the families, or the empty, loading or error state.
 */
export function QaView(props: QaViewProps): ReactElement {
  const { t, sessionId, requests } = props
  const bodies = props.useBodies(identity)
  const archived = props.useWorkspaces(state => state.archivedSessionIds.includes(sessionId))
  const threadRunning = props.useSessionStatus?.(state => state.get(sessionId)?.running === true) ?? false
  const rawPendingAsks = props.usePendingAsks?.(identity) ?? NO_PENDING_ASKS
  const hasArchives = props.useArchive?.(hasArchivedItems)
  const liveCount = props.useCatalog(state => liveQuestions(state, sessionId, archived).length)
  const stale = props.useCatalog(state => state.status === 'error')
  const title = props.useTitle(identity)
  const toolbar = props.useToolbar(identity)
  const panels = props.usePanels(identity)
  const labels = useMemo(() => qaMarkdownLabels(t), [t])
  const archiveFocus = useArchiveFocus(sessionId)
  const view = bodies.view
  const [titleHover, setTitleHover] = useState(false)
  const receipt = answerReceipt(view)
  const previousReceipt = useRef(receipt)
  useEffect(() => {
    const previous = previousReceipt.current
    previousReceipt.current = receipt
    if (receipt === '' && previous !== '') return undefined
    const timer = window.setTimeout(() => { void requests.markSeen(sessionId) }, 1000)
    return () => { window.clearTimeout(timer) }
  }, [requests, receipt, sessionId])
  const retry = <button type="button" className={css.button} onClick={props.refresh}>{t('qa.retry')}</button>
  const extensionToolbar = toolbar.length === 0 ? null : (
    <div className={`${css.chrome} ${css.toolbar}`}>{toolbar.map(({ id, value: Control }) => <Control key={id} sessionId={sessionId} view="qa" />)}</div>
  )
  const list = (): ReactElement => {
    if (view === undefined) {
      if (bodies.status === 'error') return <div className={css.chrome}><div className={css.notice} role="alert">{t('qa.loadError')} {retry}</div></div>
      return (
        <div className={css.chrome} role="status" aria-label={t('qa.loading')}>
          {SKELETON_ROWS.map(row => <div key={row} className={css.skeleton} />)}
        </div>
      )
    }
    const items = listed(view.items)
    const letter = view.thread?.letters.qa ?? 'Q'
    const maxNumber = items.reduce((highest, item) => Math.max(highest, item.number), 0)
    const pendingAsks = archived ? NO_PENDING_ASKS : rawPendingAsks.filter(ask => maxNumber <= ask.baselineMaxNumber)
    return (
      <>
        {bodies.status === 'error' && <div className={css.chrome}><div className={css.notice} role="alert">{t('qa.loadError')} {retry}</div></div>}
        <ItemDocument>
          {title !== '' && (
            <div className={css.title} onPointerEnter={() => { setTitleHover(true) }} onPointerLeave={() => { setTitleHover(false) }}>
              <ItemMarkdown text={`# ${t('qa.title', { title: verbatim(title) })}`} labels={labels} />
            </div>
          )}
          {items.length > 0 && <ViewCount kind="qa">{t('qa.liveCount', { count: liveCount })}</ViewCount>}
          {items.length === 0 && pendingAsks.length === 0 && <ItemMarkdown text={t('qa.empty')} labels={labels} />}
          {items.map(item => (
            <QaFamily key={item.id} item={item} label={`${letter}${item.number}`} t={t} labels={labels} actions={requests}
              onEmptyArchive={archiveFocus.focusArchive} threadArchived={archived} threadRunning={threadRunning} />
          ))}
          {pendingAsks.map(ask => (
            <article key={ask.id} className={css.pendingAsk} data-pending-ask={ask.id}>
              <ItemMarkdown text={`**${t('decisions.followUp.question', { time: formatTime(ask.askedAt) })}** ${verbatim(ask.text)}`} labels={labels} />
              <WaitingStatus stage="sent" running={threadRunning} t={t} />
            </article>
          ))}
          {hasArchives && (
            <ArchivedItems scope={{ kind: 'qa', sessionId }} useArchive={props.useArchive}
              open={props.openArchive} close={props.closeArchive} more={props.moreArchive} restore={props.restoreArchive}
              t={t} letterFor={() => letter} openFile={(_id, path, options) => { props.openFile?.(path, options) }}
              openExternalLink={props.openExternalLink} focusRestored={archiveFocus.focusRestored} />
          )}
        </ItemDocument>
      </>
    )
  }
  return (
    <ImagesProvider support={requests.images} t={t}>
      <ReadAloudProvider support={requests.readAloud} t={t}>
      <DictationProvider transcribe={requests.transcribe} t={t}>
      <ItemMarkdownScope openFile={props.openFile} openExternalLink={props.openExternalLink}>
        <div ref={archiveFocus.root} className={css.root} data-qa-view="">
          <div className={css.scroll}>
            <div className={css.column} data-titled={title === '' ? undefined : ''} data-title-hover={titleHover ? 'true' : undefined}>
              {extensionToolbar}
              {stale && <div className={css.chrome}><div className={css.notice} role="status">{t('qa.stale')}</div></div>}
              {list()}
              <div className={css.chrome}>{panels.map(({ id, value: Panel }) => <Panel key={id} sessionId={sessionId} view="qa" />)}</div>
            </div>
          </div>
        </div>
      </ItemMarkdownScope>
      </DictationProvider>
      </ReadAloudProvider>
    </ImagesProvider>
  )
}
