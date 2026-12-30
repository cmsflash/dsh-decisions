/** The page of open decisions and live Q&A across every thread. */
import { useMemo, useRef, useState, type ReactElement } from 'react'
import { IconSearchOutlineRegular, Input, SegmentedControl, StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ArchiveKind, ArchiveListState, CatalogState, DecisionsActions, ThreadBodiesState, AreaDeps } from '../contract.ts'
import type { DecisionItemId } from '../../host/types.ts'
import { DecisionSummaryRow, depthStyle } from './DecisionRows.tsx'
import {
  archivedGroups, archivedItemGroups, decisionGroups, openTotals, pageThreadTitle, qaSessionIds, qaTotals, seenWith,
  type DecisionFilter, type DecisionGroup,
} from './model.ts'
import css from './page.module.css'
import { GlobalOnTheGo } from './GlobalOnTheGo.tsx'
import { QaResults } from './QaResults.tsx'
import { QuietThreads } from './QuietThreads.tsx'
import type { PageItemFace } from './shared.ts'
import { ArchivedItems } from '../archive/ArchivedItems.tsx'
import { hasArchivedItems } from '../archive/state.ts'
import { eligibleAgentSessions, quietThreads } from '../on-the-go/model.ts'
import { useArchiveFocus } from '../shared/archive-focus.ts'
import { usePersistedDraft } from '../shared/drafts.ts'
import { DictationProvider } from '../shared/dictation.tsx'
import { ImagesProvider } from '../shared/images.tsx'
import { ReadAloudProvider } from '../shared/read-aloud.tsx'

/** What the page area injects into its root panel. */
export interface DecisionsPageInjected {
  readonly hooks: {
    readonly catalog: ObservableSnapshot<CatalogState>
  }
  readonly keyedHooks: {
    readonly bodies: (key: string) => ObservableSnapshot<ThreadBodiesState>
    readonly archive: (key: string) => ObservableSnapshot<ArchiveListState>
  }
  readonly requests: DecisionsActions
  readonly refresh: (sessionId: SessionId) => void
  readonly openArchive: (kind: ArchiveKind) => void
  readonly closeArchive: (kind: ArchiveKind) => void
  readonly moreArchive: (kind: ArchiveKind) => void
  readonly restoreArchive: (kind: ArchiveKind, itemId: DecisionItemId) => Promise<boolean>
  readonly openItem: AreaDeps['openItem']
  readonly openFile: ((sessionId: SessionId, path: string, options?: { line?: number }) => void) | undefined
  readonly openExternalLink: (url: string) => void
}

/** Root and injected props of the global Decisions page. */
export type DecisionsPageProps = PropsRuntime<'main'> & InjectFace<DecisionsPageInjected> & PropsLocale<'decisions'>

type PageView = 'decisions' | 'qa' | 'on-the-go' | 'quiet'
const PAGE_VIEW_STORAGE_KEY = 'dsh.decisions.page.view.v1'
const PAGE_VIEWS: ReadonlySet<string> = new Set<PageView>(['decisions', 'qa', 'on-the-go', 'quiet'])

function readPageView(): PageView {
  try {
    const saved = sessionStorage.getItem(PAGE_VIEW_STORAGE_KEY)
    return saved !== null && PAGE_VIEWS.has(saved) ? saved as PageView : 'decisions'
  } catch {
    return 'decisions'
  }
}

function writePageView(next: PageView): void {
  try {
    sessionStorage.setItem(PAGE_VIEW_STORAGE_KEY, next)
  } catch {
    // Storage refusal only drops cross-reload tab persistence; in-memory state stays updated.
  }
}

function namedGroups(groups: readonly DecisionGroup[], sessions: SessionListState): DecisionGroup[] {
  return groups.map(group => ({
    ...group,
    title: pageThreadTitle(sessions, group.sessionId),
  }))
}

/**
 * Render cross-thread decisions and Q&A from the one shared catalog.
 * @param props - catalog, session/workspace hooks, per-thread body hooks and actions.
 * @returns both page views, their filters and archived section.
 */
export function DecisionsPage(props: DecisionsPageProps): ReactElement {
  const { t } = props
  const archiveFocus = useArchiveFocus()
  const catalog = props.useCatalog(state => state)
  const sessions = props.useSessions(state => state)
  const workspaces = props.useWorkspaces(state => state)
  const [view, setView] = useState<PageView>(readPageView)
  const [filter, setFilter] = useState<DecisionFilter>('waiting')
  const [qaQuery, setQaQuery] = usePersistedDraft('page.qa.query')
  const scrollRef = useRef<HTMLDivElement>(null)
  const selectView = (next: PageView): void => {
    setView(next)
    writePageView(next)
    scrollRef.current!.scrollTop = 0
  }
  const archived = useMemo(() => new Set(workspaces.archivedSessionIds), [workspaces.archivedSessionIds])
  const totals = useMemo(() => openTotals(catalog, archived), [catalog, archived])
  const [seen, setSeen] = useState<Readonly<Record<DecisionFilter | 'archived', ReadonlySet<string>>>>(
    { waiting: new Set(), all: new Set(), archived: new Set() })
  const groups = useMemo(() => decisionGroups(catalog, sessions, workspaces.sessionParents ?? {}, archived, filter, seen[filter]),
    [catalog, sessions, workspaces.sessionParents, archived, filter, seen])
  const allOpenDecisionGroups = useMemo(() => decisionGroups(catalog, sessions, workspaces.sessionParents ?? {}, archived, 'all'),
    [catalog, sessions, workspaces.sessionParents, archived])
  const allOpenDecisionSessionIds = useMemo(
    () => allOpenDecisionGroups.map(group => group.sessionId),
    [allOpenDecisionGroups],
  )
  const archiveGroups = useMemo(() => namedGroups(archivedGroups(catalog, archived, seen.archived), sessions),
    [catalog, archived, sessions, seen])
  const nowSeen = { ...seen, [filter]: seenWith(seen[filter], groups), archived: seenWith(seen.archived, archiveGroups) }
  if (nowSeen[filter] !== seen[filter] || nowSeen.archived !== seen.archived) setSeen(nowSeen)
  const qaIds = useMemo(() => qaSessionIds(catalog, archived), [catalog, archived])
  const liveQa = useMemo(() => qaTotals(catalog, archived), [catalog, archived])
  const agentSessions = useMemo(
    () => eligibleAgentSessions(sessions, workspaces.sessionParents ?? {}, workspaces.detachedSessionIds ?? [], archived),
    [sessions, workspaces.sessionParents, workspaces.detachedSessionIds, archived],
  )
  const quiet = useMemo(
    () => quietThreads(catalog, sessions, workspaces.sessionParents ?? {}, workspaces.detachedSessionIds ?? [], archived),
    [catalog, sessions, workspaces.sessionParents, workspaces.detachedSessionIds, archived],
  )
  const face: PageItemFace = {
    bodies: props.useBodies, statuses: props.useSessionStatus, requests: props.requests,
    refresh: props.refresh, openItem: props.openItem, openFile: props.openFile, openExternalLink: props.openExternalLink, t,
    focusArchive: archiveFocus.focusArchive,
  }
  const hasDecisionArchives = props.useArchive?.('decision', hasArchivedItems) ?? false
  const hasQaArchives = props.useArchive?.('qa', hasArchivedItems) ?? false
  const archiveFor = (kind: ArchiveKind): ReactElement | null => {
    const hasArchives = kind === 'decision' ? hasDecisionArchives : hasQaArchives
    if (!hasArchives) return null
    return <div className={css.summaryRow}><ArchivedItems scope={{ kind }} useArchive={selector => props.useArchive(kind, selector)}
      open={() => { props.openArchive(kind) }} close={() => { props.closeArchive(kind) }} more={() => { props.moreArchive(kind) }}
      restore={itemId => props.restoreArchive(kind, itemId)} t={t}
      letterFor={sessionId => catalog.threads.get(sessionId)?.letters[kind] ?? (kind === 'decision' ? 'D' : 'Q')}
      groups={items => archivedItemGroups(items, sessions, workspaces.sessionParents ?? {})}
       openItem={props.openItem} openFile={props.openFile} openExternalLink={props.openExternalLink}
       focusRestored={archiveFocus.focusRestored} /></div>
  }
  const titleOf = (sessionId: SessionId): string => pageThreadTitle(sessions, sessionId)
  return (
    <ImagesProvider support={props.requests.images} t={t}>
      <ReadAloudProvider support={props.requests.readAloud} t={t}>
      <DictationProvider transcribe={props.requests.transcribe} t={t}>
      <section ref={archiveFocus.root} className={css.page} aria-label={t('page.panel')} data-decisions-page="" data-page-view={view}>
        <header className={css.pageHeader} data-page-header="">
          <div className={css.pageHeaderInner}>
            <div className={css.pageHeading}>
              <h1>{t('page.panel')}</h1>
              <p>{t('page.summary', { count: totals.decisions, threads: totals.threads, reports: totals.reports })}</p>
            </div>
            <div className={css.pageControls}>
              {view === 'qa' && (
                <div className={css.searchField}>
                  <Input type="search" size={1} icon={<IconSearchOutlineRegular />} aria-label={t('page.qaSearchLabel')}
                    placeholder={t('page.qaSearchPlaceholder')} value={qaQuery} onChange={(event) => { setQaQuery(event.target.value) }} />
                </div>
              )}
              <SegmentedControl id="decisions-page" value={view} onChange={selectView} label={t('page.viewsLabel')}
                options={[
                  { value: 'decisions', label: t('view.decisions') },
                  { value: 'qa', label: t('view.qa') },
                  { value: 'on-the-go', label: t('view.onTheGo') },
                  { value: 'quiet', label: t('page.quiet') },
                ]} />
            </div>
          </div>
        </header>
        <div ref={scrollRef} className={css.pageScroll}>
          <div className={css.pageContent}>
            {catalog.status === 'loading' && <div className={css.loading} role="status" aria-label={t('page.loading')}><StateDot state="ongoing" /></div>}
            {catalog.status === 'error' && <div className={css.notice} role="status">{t('page.stale')}</div>}
            {view === 'decisions' ? (
              <div id="decisions-page-decisions-panel" role="tabpanel" aria-labelledby="decisions-page-decisions">
                <div className={css.filters} role="group" aria-label={t('page.filterLabel')}>
                  {(['waiting', 'all'] as const).map(value => (
                    <button key={value} type="button" className={value === filter ? css.filterActive : css.filter}
                      aria-pressed={filter === value} onClick={() => { setFilter(value) }}>{t(value === 'waiting' ? 'page.waiting' : 'page.allOpen')}</button>
                  ))}
                </div>
                {groups.length === 0 && catalog.status !== 'loading' && <div className={css.empty} role="status">{t(filter === 'waiting' ? 'page.emptyWaiting' : 'page.emptyOpen')}</div>}
                {groups.map(group => (
                  <section key={group.sessionId} className={css.threadGroup} style={depthStyle(group.depth)}>
                    <h2 className={css.threadTitle}>{group.title}</h2>
                    {group.items.map(item => <DecisionSummaryRow key={item.id} summary={item} {...face} />)}
                  </section>
                ))}
                {archiveFor('decision')}
                {archiveGroups.length > 0 && (
                  <details className={css.archiveSection}>
                    <summary>{t('page.archivedSection', { count: archiveGroups.length })}</summary>
                    {archiveGroups.map(group => (
                      <section key={group.sessionId} className={css.threadGroup}>
                        <h2 className={css.threadTitle}>{group.title}</h2>
                        {group.items.map(item => item.kind === 'qa'
                          ? (
                            <article key={item.id} className={css.summaryRow}>
                              <div className={css.summaryHeading}>
                                <span className={css.itemLabel}>{item.label}</span>
                                <span className={css.itemTitle}>{item.title}</span>
                              </div>
                              <div className={css.archivedNotice}>{t('page.archivedAnswer')}</div>
                            </article>
                          )
                          : <DecisionSummaryRow key={item.id} summary={item} archived {...face} />)}
                      </section>
                    ))}
                  </details>
                )}
              </div>
            ) : view === 'qa' ? (
              <div id="decisions-page-qa-panel" role="tabpanel" aria-labelledby="decisions-page-qa">
                <p className={css.qaSummary}>{t('page.qaSummary', { ...liveQa })}</p>
                <QaResults sessionIds={qaIds} query={qaQuery} titleOf={titleOf} face={face} />
                {archiveFor('qa')}
              </div>
            ) : view === 'on-the-go' ? (
              <GlobalOnTheGo
                decisionSessionIds={allOpenDecisionSessionIds}
                qaSessionIds={qaIds}
                agentSessions={agentSessions}
                decisionCount={totals.decisions}
                qaCount={liveQa.questions}
                titleOf={titleOf}
                face={face}
              />
            ) : (
              <QuietThreads rows={quiet} statuses={props.useSessionStatus} onOpen={props.openItem} t={t} />
            )}
          </div>
        </div>
      </section>
      </DictationProvider>
      </ReadAloudProvider>
    </ImagesProvider>
  )
}
