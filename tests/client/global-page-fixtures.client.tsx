/** Shared driven props for global-page component specs. */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { ItemRecord, QaFamilyRecord } from '../../src/host/types.ts'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { vi } from 'vitest'
import type { ArchiveListState, CatalogState, DecisionsActions, ThreadBodiesState, ViewExtensionRuntime } from '../../src/client/contract.ts'
import type { DecisionsPageProps } from '../../src/client/page/DecisionsPage.tsx'
import { createReportPreferenceStore } from '../../src/client/page/report-state.ts'
import { createViewExtensions } from '../../src/client/extensions.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { OTHER, SID, threadSummary } from './view-read-fixtures.client.ts'
import { archiveDeps } from './archive-fixtures.client.ts'

export const t = makeTranslate(dictionaries.en)
export const EMPTY_CATALOG: CatalogState = { status: 'ready', threads: new Map(), itemsBySession: new Map() }
export const EMPTY_WORKSPACES: WorkspaceSnapshot = {
  items: [], archivedSessionIds: [], pinnedSessionIds: [], sessionParents: {}, state: 'idle', phase: 'ready', error: null,
}

export const NO_PARENTS_WORKSPACES: WorkspaceSnapshot = (() => {
  const { sessionParents: _sessionParents, ...rest } = EMPTY_WORKSPACES
  return rest
})()

export function sessionList(ids: readonly SessionId[] = [SID, OTHER]): SessionListState {
  return {
    ids,
    byId: Object.fromEntries(ids.map(id => [id, {
      id, title: id === SID ? 'Manager thread' : id === OTHER ? 'Report thread' : `Thread ${id}`,
      displayTitle: `Thread ${id}`, running: false, blank: false, updatedAt: 0, retainedBy: {},
    }])),
    phase: 'ready', projectionsBySession: {},
  } as never
}

export function requests() {
  return {
    archiveSupported: false, archivedSupported: false,
    archive: vi.fn<DecisionsActions['archive']>(), archiveEntry: vi.fn<DecisionsActions['archiveEntry']>(),
    archived: vi.fn<DecisionsActions['archived']>(),
    archivedCount: vi.fn<DecisionsActions['archivedCount']>(), restore: vi.fn<DecisionsActions['restore']>(),
    answer: vi.fn<DecisionsActions['answer']>(), cancelAnswer: vi.fn<DecisionsActions['cancelAnswer']>(),
    followUp: vi.fn<DecisionsActions['followUp']>(), ask: vi.fn<DecisionsActions['ask']>(),
    markSeen: vi.fn<DecisionsActions['markSeen']>(), enable: vi.fn<DecisionsActions['enable']>(),
  }
}

export function family(sessionId = SID, number = 1, answer = 'A service mesh.'): QaFamilyRecord {
  return {
    kind: 'qa', id: `dui_q${number}` as never, sessionId, number,
    entries: [
      { index: 0, question: 'What is ISTIO?', askedAt: '2026-11-28T10:00:00.000Z', askedIn: 'chat', answer, answeredAt: '2026-11-28T11:00:00.000Z' },
      { index: 1, question: 'And on ARM?', askedAt: '2026-11-28T12:00:00.000Z', askedIn: 'chat', dispatchedTo: 'ARM report' },
    ],
    state: 'live', links: {}, raisedAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T11:00:00.000Z', history: [],
  }
}

export function pageBench(initialCatalog = EMPTY_CATALOG, initialWorkspaces = EMPTY_WORKSPACES) {
  const catalog = createSnapshotStore(initialCatalog)
  const sessions = createSnapshotStore(sessionList())
  const workspaces = createSnapshotStore(initialWorkspaces)
  const statuses = createSnapshotStore<SessionStatusSnapshot>(new Map())
  const extensions = createViewExtensions()
  const sources = new Map<SessionId, ReturnType<typeof createSnapshotStore<ThreadBodiesState>>>()
  const sourceOf = (sessionId: SessionId) => {
    let source = sources.get(sessionId)
    if (source === undefined) {
      source = createSnapshotStore<ThreadBodiesState>({ status: 'loading', view: undefined })
      sources.set(sessionId, source)
    }
    return source
  }
  function bodies(key: string): ThreadBodiesState | undefined
  function bodies<T>(key: string, selector: (state: ThreadBodiesState | undefined) => T): T
  function bodies<T>(key: string, selector?: (state: ThreadBodiesState | undefined) => T): T | ThreadBodiesState | undefined {
    const bound = bindSnapshotSelector(sourceOf(SessionId(key)))
    return selector === undefined ? bound(state => state) : bound(selector)
  }
  const actions = requests()
  const openItem = vi.fn()
  const openFile = vi.fn()
  const openExternalLink = vi.fn()
  const refresh = vi.fn()
  const face = {
    bodies, statuses: bindSnapshotSelector(statuses), requests: actions,
  }
  const props = {
    t, ...face, useCatalog: bindSnapshotSelector(catalog), useSessions: bindSnapshotSelector(sessions),
    useWorkspaces: bindSnapshotSelector(workspaces), useSessionStatus: face.statuses,
    useBodies: bodies,
    requests: actions, refresh, openItem, openFile, openExternalLink,
  } as never as DecisionsPageProps
  const setBodies = (sessionId: SessionId, items: readonly ItemRecord[], status: ThreadBodiesState['status'] = 'ready') => {
    sourceOf(sessionId).set({ status, view: { thread: threadSummary({ sessionId }), items } })
  }
  return {
    props, catalog, sessions, workspaces, statuses, extensions, actions, sourceOf, setBodies,
    openItem, openFile, openExternalLink, refresh, face,
  }
}

export function extensionBench(initialWorkspaces = EMPTY_WORKSPACES) {
  const b = pageBench(EMPTY_CATALOG, initialWorkspaces)
  const preferences = createReportPreferenceStore()
  const archive = archiveDeps()
  function archives(_key: string): ArchiveListState | undefined
  function archives<T>(_key: string, selector: (state: ArchiveListState | undefined) => T): T
  function archives<T>(_key: string, selector?: (state: ArchiveListState | undefined) => T): T | ArchiveListState | undefined {
    const bound = bindSnapshotSelector(archive.state)
    return selector === undefined ? bound(state => state) : bound(selector)
  }
  const runtime: ViewExtensionRuntime = {
    catalog: bindSnapshotSelector(b.catalog), sessions: bindSnapshotSelector(b.sessions), workspaces: bindSnapshotSelector(b.workspaces),
    statuses: b.face.statuses, bodies: b.face.bodies,
    archives,
    includeReports: bindSnapshotSelector(preferences.state), setIncludeReports: (included) => { preferences.set(SID, included) },
    requests: b.actions, refresh: b.refresh, focusArchive: vi.fn(), openItem: b.openItem, openFile: b.openFile,
    openArchive: sessionId => { archive.source.open({ kind: 'decision', sessionId }) },
    closeArchive: sessionId => { archive.source.close({ kind: 'decision', sessionId }) },
    moreArchive: sessionId => { archive.source.more({ kind: 'decision', sessionId }) },
    restoreArchive: (sessionId, itemId) => archive.source.restore({ kind: 'decision', sessionId }, itemId),
    openExternalLink: b.openExternalLink, t,
  }
  return { ...b, runtime, preferences, archive }
}
