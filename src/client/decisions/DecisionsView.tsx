/** The Decisions view of one thread: its open decisions, and the markers of answers that can still be retracted. */
import { useMemo, useState, type ComponentType, type ReactElement } from 'react'
import type { ObservableSnapshot, PropsStore } from '@deepseek-ai/dsh-client-store'
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { verbatim } from '../../host/markdown.ts'
import type { DecisionItemId } from '../../host/types.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {
  AreaDeps, ArchiveListState, CatalogState, DecisionsActions, ExtensionEntry, ThreadBodiesState, ViewExtensionProps,
} from '../contract.ts'
import { DictationProvider } from '../shared/dictation.tsx'
import { ImagesProvider } from '../shared/images.tsx'
import { ReadAloudProvider } from '../shared/read-aloud.tsx'
import { ItemDocument, ItemMarkdown, itemMarkdownLabels, ItemMarkdownScope } from '../shared/ItemMarkdown.tsx'
import { listedOpenDecisions } from '../data/catalog.ts'
import { ArchivedItems } from '../archive/ArchivedItems.tsx'
import { hasArchivedItems } from '../archive/state.ts'
import { useArchiveFocus } from '../shared/archive-focus.ts'
import { ViewCount } from '../shared/ViewCount.tsx'
import { DecisionItem } from './DecisionItem.tsx'
import css from './decisions.module.css'
import { listedDecisions } from './format.ts'
import { IDLE_ITEM, latestRecord, type createDecisionsViewStore } from './view-store.ts'

const SKELETON_ROWS = [0, 1, 2]

/** What the decisions area injects into its view for one thread. */
export interface DecisionsViewInjected {
  hooks: {
    catalog: ObservableSnapshot<CatalogState>
    bodies: ObservableSnapshot<ThreadBodiesState>
    /** The thread's title; empty until it has one. */
    title: ObservableSnapshot<string>
    toolbar: ObservableSnapshot<readonly ExtensionEntry<ComponentType<ViewExtensionProps>>[]>
    panels: ObservableSnapshot<readonly ExtensionEntry<ComponentType<ViewExtensionProps>>[]>
    archive: ObservableSnapshot<ArchiveListState>
  }
  /** Open a local file link of an item; while absent, local links stay text. */
  openFile: ((path: string, options?: { line?: number }) => void) | undefined
  /** Open an HTTP(S) link of an item. */
  openExternalLink: (url: string) => void
  /** The requests of the `decisions` Remote. */
  requests: DecisionsActions
  /** Fetch this thread's item bodies again. */
  refresh: () => void
  openArchive: () => void
  closeArchive: () => void
  moreArchive: () => void
  restoreArchive: (itemId: DecisionItemId) => Promise<boolean>
}

/** Additional sources the Decisions view supplies to page extensions. */
export interface DecisionsViewRuntimeInjected extends DecisionsViewInjected {
  hooks: DecisionsViewInjected['hooks'] & {
    reportPreferences: ObservableSnapshot<Readonly<Record<string, boolean>>>
  }
  keyedHooks: {
    threadBodies: (key: string) => ObservableSnapshot<ThreadBodiesState>
    archives: (key: string) => ObservableSnapshot<ArchiveListState>
  }
  setIncludeReports: (included: boolean) => void
  openFileThread: (sessionId: SessionId, path: string, options?: { line?: number }) => void
  openThreadArchive: (sessionId: SessionId) => void
  closeThreadArchive: (sessionId: SessionId) => void
  moreThreadArchive: (sessionId: SessionId) => void
  restoreThreadArchive: (sessionId: SessionId, itemId: DecisionItemId) => Promise<boolean>
  openItem: AreaDeps['openItem']
  refreshThread: (sessionId: SessionId) => void
}

/** Full props of the Decisions view. */
export type DecisionsViewProps = ConvViewProps & InjectFace<DecisionsViewRuntimeInjected> & PropsLocale<'decisions'>
  & PropsStore<ReturnType<typeof createDecisionsViewStore>>

/**
 * Render the Decisions view of the current thread.
 * @param props - the thread's bodies and catalog hooks, the requests, the view store, the extension lists and the locale seat.
 * @returns the item list, or the empty, unused, loading or error state.
 */
export function DecisionsView(props: DecisionsViewProps): ReactElement {
  const { t, sessionId, requests } = props
  const bodies = props.useBodies(state => state)
  const hasArchives = props.useArchive?.(hasArchivedItems)
  const openCount = props.useCatalog(state => listedOpenDecisions(state, sessionId).length)
  const stale = props.useCatalog(state => state.status === 'error')
  const threadArchived = props.useWorkspaces?.(state => state.archivedSessionIds.includes(sessionId)) ?? false
  const threadRunning = props.useSessionStatus(state => state.get(sessionId)?.running === true)
  const autoEnabled = props.useWorkspaces?.(state =>
    state.sessionParents?.[sessionId] === undefined || (state.detachedSessionIds ?? []).includes(sessionId),
  ) ?? false
  const title = props.useTitle(value => value)
  const toolbar = props.useToolbar(entries => entries)
  const panels = props.usePanels(entries => entries)
  const ui = props.useStore(state => state.items)
  const [enableFailed, setEnableFailed] = useState(false)
  const [titleHover, setTitleHover] = useState(false)
  const labels = useMemo(() => itemMarkdownLabels({
    copy: t('decisions.markdown.copy'), copied: t('decisions.markdown.copied'), code: t('decisions.markdown.code'),
    wrap: t('decisions.markdown.wrap'), unwrap: t('decisions.markdown.unwrap'), footnotes: t('decisions.markdown.footnotes'),
  }), [t])
  const archiveFocus = useArchiveFocus(sessionId)
  const view = bodies.view
  const all = useMemo(() => (view?.items ?? []).map(item => item.kind === 'decision' ? latestRecord(item, ui[item.id]?.record) : item), [view, ui])
  const items = listedDecisions(all)
  const retry = <button type="button" className={css.button} onClick={props.refresh}>{t('decisions.retry')}</button>
  const enable = (): void => {
    setEnableFailed(false)
    void requests.enable(sessionId).then((result) => { if (!result.ok) setEnableFailed(true) })
  }
  const list = (): ReactElement => {
    if (view === undefined) {
      if (bodies.status === 'error') return <div className={css.chrome}><div className={css.notice} role="alert">{t('decisions.loadError')} {retry}</div></div>
      return (
        <div className={css.chrome} role="status" aria-label={t('decisions.loading')}>
          {SKELETON_ROWS.map(row => <div key={row} className={css.skeleton} />)}
        </div>
      )
    }
    const letter = view.thread?.letters.decision ?? 'D'
    if (items.length === 0 && view.thread?.enabled !== true && !autoEnabled && view.items.length === 0) {
      return (
        <div className={`${css.chrome} ${css.unused}`}>
          <p>{t('decisions.notUsed')}</p>
          <button type="button" className={css.button} onClick={enable}>{t('decisions.enable')}</button>
          {enableFailed && <div className={css.notice} role="alert">{t('decisions.enableError')}</div>}
        </div>
      )
    }
    return (
      <>
        {bodies.status === 'error' && <div className={css.chrome}><div className={css.notice} role="alert">{t('decisions.loadError')} {retry}</div></div>}
        <ItemDocument>
          {title !== '' && (
            <div className={css.title} onPointerEnter={() => { setTitleHover(true) }} onPointerLeave={() => { setTitleHover(false) }}>
              <ItemMarkdown text={`# ${t('decisions.title', { title: verbatim(title) })}`} labels={labels} />
            </div>
          )}
          {items.length > 0 && <ViewCount kind="decisions">{t('decisions.openCount', { count: openCount })}</ViewCount>}
          {items.length === 0 && <ItemMarkdown text={t('decisions.empty')} labels={labels} />}
          {items.map(item => (
            <DecisionItem key={item.id} item={item} label={`${letter}${item.number}`} t={t} labels={labels} from="view"
              ui={ui[item.id] ?? IDLE_ITEM} onUi={(patch) => { props.actions.setItem(item.id, patch) }} requests={requests}
              onEmptyArchive={archiveFocus.focusArchive} threadArchived={threadArchived} threadRunning={threadRunning} />
          ))}
          {hasArchives && (
            <ArchivedItems scope={{ kind: 'decision', sessionId }} useArchive={props.useArchive}
              open={props.openArchive} close={props.closeArchive} more={props.moreArchive} restore={props.restoreArchive}
              t={t} letterFor={() => letter} openFile={props.openFileThread} openExternalLink={props.openExternalLink}
              focusRestored={archiveFocus.focusRestored} />
          )}
        </ItemDocument>
      </>
    )
  }
  const runtime = {
    catalog: props.useCatalog, sessions: props.useSessions, workspaces: props.useWorkspaces, statuses: props.useSessionStatus,
    bodies: props.useThreadBodies, includeReports: props.useReportPreferences,
    archives: props.useArchives,
    setIncludeReports: props.setIncludeReports, requests, refresh: props.refreshThread, openItem: props.openItem,
    focusArchive: archiveFocus.focusArchive,
    focusRestored: archiveFocus.focusRestored,
    openArchive: props.openThreadArchive, closeArchive: props.closeThreadArchive,
    moreArchive: props.moreThreadArchive, restoreArchive: props.restoreThreadArchive,
    openFile: props.openFileThread, openExternalLink: props.openExternalLink, t,
  }
  return (
    <ImagesProvider support={requests.images} t={t}>
      <ReadAloudProvider support={requests.readAloud} t={t}>
      <DictationProvider transcribe={requests.transcribe} t={t}>
      <ItemMarkdownScope openFile={props.openFile} openExternalLink={props.openExternalLink}>
        <div ref={archiveFocus.root} className={css.root} data-decisions-view="">
          <div className={css.scroll}>
            <div className={css.column} data-titled={title === '' ? undefined : ''} data-title-hover={titleHover ? 'true' : undefined}>
              {toolbar.length > 0 && (
                <div className={`${css.chrome} ${css.toolbar}`}>
                  {toolbar.map(({ id, value: Control }) => <Control key={id} sessionId={sessionId} view="decisions" runtime={runtime} />)}
                </div>
              )}
              {stale && <div className={css.chrome}><div className={css.notice} role="status">{t('decisions.stale')}</div></div>}
              {list()}
              <div className={css.chrome}>
                {panels.map(({ id, value: Panel }) => <Panel key={id} sessionId={sessionId} view="decisions" runtime={runtime} />)}
              </div>
            </div>
          </div>
        </div>
      </ItemMarkdownScope>
      </DictationProvider>
      </ReadAloudProvider>
    </ImagesProvider>
  )
}
