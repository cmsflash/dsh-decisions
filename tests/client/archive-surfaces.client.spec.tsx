// @vitest-environment jsdom
/** Archive disclosure wiring in the two conversation views and on the global page. */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DecisionsView, type DecisionsViewProps } from '../../src/client/decisions/DecisionsView.tsx'
import { createDecisionsViewStore } from '../../src/client/decisions/view-store.ts'
import { createViewExtensions } from '../../src/client/extensions.ts'
import { DecisionsPage } from '../../src/client/page/DecisionsPage.tsx'
import { QaView, type QaViewProps } from '../../src/client/qa/QaView.tsx'
import type { ArchiveKind, ArchiveListState, CatalogState, DecisionsActions, ThreadBodiesState } from '../../src/client/contract.ts'
import type { DecisionItemId, ItemRecord } from '../../src/host/types.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { ArchiveButton } from '../../src/client/shared/ArchiveButton.tsx'
import { archivedDecision, archivedQa, archiveDeps } from './archive-fixtures.client.ts'
import { EMPTY_CATALOG, EMPTY_WORKSPACES, NO_PARENTS_WORKSPACES, pageBench } from './global-page-fixtures.client.tsx'
import { qaFamily } from './qa-view-fixtures.client.ts'
import { decision, SID, summary, threadSummary } from './view-read-fixtures.client.ts'

const t = makeTranslate(dictionaries.en)

function viewBench(kind: ArchiveKind) {
  const item: ItemRecord = kind === 'decision' ? decision(1) : qaFamily(1)
  const bodies = createSnapshotStore<ThreadBodiesState>({ status: 'ready', view: { thread: threadSummary(), items: [item] } })
  const catalog = createSnapshotStore<CatalogState>({ status: 'ready', threads: new Map(), itemsBySession: new Map() })
  const extensions = createViewExtensions()
  const store = createDecisionsViewStore().create()
  const archive = archiveDeps()
  archive.state.set({ ...archive.state.getSnapshot(), total: 1, status: 'ready', items: [kind === 'decision' ? archivedDecision(1) : archivedQa(1)] })
  archive.source.restore = vi.fn(async () => true)
  const scope = { kind, sessionId: SID } as const
  const requests = {
    archiveSupported: false, archivedSupported: true,
    archive: vi.fn(), archived: vi.fn(), archivedCount: vi.fn(), restore: archive.source.restore,
    answer: vi.fn(), cancelAnswer: vi.fn(), followUp: vi.fn(), ask: vi.fn(), markSeen: vi.fn(), enable: vi.fn(),
  } as DecisionsActions
  const props = {
    t, sessionId: SID, requests, actions: store.actions, refresh: vi.fn(),
    openFile: vi.fn(), openExternalLink: vi.fn(), openFileThread: vi.fn(), openItem: vi.fn(), refreshThread: vi.fn(), setIncludeReports: vi.fn(),
    useBodies: bindSnapshotSelector(bodies), useCatalog: bindSnapshotSelector(catalog), useArchive: bindSnapshotSelector(archive.state),
    useTitle: bindSnapshotSelector(createSnapshotStore('Atlas rollout')),
    useStore: bindSnapshotSelector(store),
    useToolbar: bindSnapshotSelector(extensions.toolbar.entries), usePanels: bindSnapshotSelector(extensions.panels.entries),
    useWorkspaces: bindSnapshotSelector(createSnapshotStore(EMPTY_WORKSPACES)),
    useSessions: bindSnapshotSelector(createSnapshotStore({ ids: [SID], byId: {}, phase: 'ready', projectionsBySession: {} })),
    useSessionStatus: bindSnapshotSelector(createSnapshotStore(new Map())),
    useReportPreferences: bindSnapshotSelector(createSnapshotStore({})),
    useThreadBodies: (_key: string) => bindSnapshotSelector(bodies),
    openArchive: vi.fn(() => { archive.source.open(scope) }), closeArchive: vi.fn(() => { archive.source.close(scope) }),
    moreArchive: vi.fn(() => { archive.source.more(scope) }),
    restoreArchive: vi.fn((itemId: DecisionItemId) => archive.source.restore(scope, itemId)),
    viewRequest: null, completeViewRequest: vi.fn(),
  }
  const view = kind === 'decision'
    ? render(<DecisionsView {...props as never as DecisionsViewProps} />)
    : render(<QaView {...props as never as QaViewProps} />)
  return { view, archive, bodies, catalog, props }
}

afterEach(cleanup)

it.each(['decision', 'qa'] as const)('restores a %s from the matching thread-scoped disclosure', async kind => {
  const b = viewBench(kind)
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)', exact: true }))
  expect(b.archive.source.open).toHaveBeenCalledExactlyOnceWith({ kind, sessionId: SID })
  const label = kind === 'decision' ? 'D1' : 'Q1'
  fireEvent.click(screen.getByRole('button', { name: `Restore ${label}`, exact: true }))
  expect(b.archive.source.restore).toHaveBeenCalledExactlyOnceWith({ kind, sessionId: SID }, kind === 'decision' ? 'dui_1' : 'dui_qa_1')
  act(() => {
    b.archive.state.set({ ...b.archive.state.getSnapshot(), total: 0, status: 'ready', items: [] })
    const restored = kind === 'decision' ? decision(1) : qaFamily(1)
    b.bodies.set({ status: 'ready', view: { thread: threadSummary(), items: [restored] } })
    const restoredSummary = summary(1, { kind, state: kind === 'decision' ? 'open' : 'live' })
    b.catalog.set({ status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, [restoredSummary]]]) })
  })
  if (kind === 'decision') expect(await screen.findByRole('heading', { level: 2, name: 'D1. Decision 1' })).toBeTruthy()
  else expect(await screen.findByText(/Q1 \(/u)).toBeTruthy()
})

it('opens a Q&A local link through the view archive row', () => {
  const b = viewBench('qa')
  act(() => {
    b.archive.state.set({ ...b.archive.state.getSnapshot(), items: [archivedQa(1, { entries: [{
      index: 0, question: 'Read notes?', askedAt: '2026-11-28T10:00:00.000Z', askedIn: 'chat', answer: 'Read [notes](notes.md).', answeredAt: '2026-11-28T11:00:00.000Z',
    }] })] })
  })
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)', exact: true }))
  fireEvent.click(screen.getByRole('button', { name: 'Q1. Read notes?', exact: true }))
  fireEvent.click(screen.getByRole('button', { name: 'notes', exact: true }))
  expect(b.props.openFile).toHaveBeenCalledExactlyOnceWith('notes.md', undefined)
})

function globalBench(kind: ArchiveKind) {
  const b = pageBench(EMPTY_CATALOG, NO_PARENTS_WORKSPACES)
  const archive = archiveDeps()
  archive.source.restore = vi.fn(async () => true)
  archive.state.set({ ...archive.state.getSnapshot(), total: 1, status: 'ready', items: [kind === 'decision' ? archivedDecision(1) : archivedQa(1)] })
  function useArchive(_key: string): ArchiveListState | undefined
  function useArchive<T>(_key: string, selector: (value: ArchiveListState | undefined) => T): T
  function useArchive<T>(_key: string, selector?: (value: ArchiveListState | undefined) => T): T | ArchiveListState | undefined {
    const bound = bindSnapshotSelector(archive.state)
    return selector === undefined ? bound(state => state) : bound(selector)
  }
  const props = {
    ...b.props,
    requests: { ...b.props.requests, archivedSupported: true },
    useArchive,
    openArchive: vi.fn(kind => { archive.source.open({ kind }) }),
    closeArchive: vi.fn(kind => { archive.source.close({ kind }) }),
    moreArchive: vi.fn(kind => { archive.source.more({ kind }) }),
    restoreArchive: vi.fn((kind, itemId) => archive.source.restore({ kind }, itemId)),
  }
  return { ...b, archive, props }
}

it.each(['decision', 'qa'] as const)('restores a %s from the global archive tab without confusing archived threads', kind => {
  const b = globalBench(kind)
  render(<DecisionsPage {...b.props} />)
  if (kind === 'qa') fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  fireEvent.click(screen.getByRole('button', { name: 'Archived items (1)', exact: true }))
  expect(b.archive.source.open).toHaveBeenCalledExactlyOnceWith({ kind })
  act(() => { b.archive.state.set({ ...b.archive.state.getSnapshot(), nextCursor: 'next' }) })
  fireEvent.click(screen.getByRole('button', { name: 'Show more', exact: true }))
  expect(b.archive.source.more).toHaveBeenCalledExactlyOnceWith({ kind })
  fireEvent.click(screen.getByRole('button', { name: 'Archived items (1)', exact: true }))
  expect(b.archive.source.close).toHaveBeenCalledExactlyOnceWith({ kind })
  fireEvent.click(screen.getByRole('button', { name: 'Archived items (1)', exact: true }))
  fireEvent.click(screen.getByRole('button', { name: `Restore ${kind === 'decision' ? 'D1' : 'Q1'}`, exact: true }))
  expect(b.archive.source.restore).toHaveBeenCalledExactlyOnceWith({ kind }, kind === 'decision' ? 'dui_1' : 'dui_qa_1')
  expect(screen.queryByRole('button', { name: /^Archived threads/u })).toBeNull()
})

it('calls a bare archive control with no item ancestor without looking for a next item', async () => {
  const onArchive = vi.fn(async () => true)
  const onEmpty = vi.fn()
  render(<ArchiveButton itemId={'dui_bare' as never} label="D1" t={t} pending={false} onArchive={onArchive} onEmpty={onEmpty} />)
  fireEvent.click(screen.getByRole('button', { name: 'Archive D1' }))
  await vi.waitFor(() => { expect(onEmpty).toHaveBeenCalledOnce() })
})

it('uses a next bare archive control itself when there is no item ancestor', async () => {
  const onEmpty = vi.fn()
  const onArchive = vi.fn(async () => true)
  render(<div data-decisions-view="">
    <ArchiveButton itemId={'one' as never} label="D1" t={t} pending={false} onArchive={onArchive} onEmpty={onEmpty} />
    <ArchiveButton itemId={'two' as never} label="D2" t={t} pending={false} onArchive={onArchive} onEmpty={onEmpty} />
  </div>)
  fireEvent.click(screen.getByRole('button', { name: 'Archive D1' }))
  await vi.waitFor(() => { expect(onArchive).toHaveBeenCalledOnce() })
  expect(onEmpty).not.toHaveBeenCalled()
})
