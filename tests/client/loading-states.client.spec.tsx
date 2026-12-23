// @vitest-environment jsdom
/** Pending RPC lock states, plain answering line, pending bottom-composer Q&A asks, and global collapse scroll guard. */
import { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { ComposerMode } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { apply as installRenderer } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import type { CatalogState, DecisionsActions, ThreadBodiesState } from '../../src/client/contract.ts'
import { DecisionsView, type DecisionsViewProps } from '../../src/client/decisions/DecisionsView.tsx'
import { formatTime } from '../../src/client/decisions/format.ts'
import { createDecisionsViewStore } from '../../src/client/decisions/view-store.ts'
import { createViewExtensions } from '../../src/client/extensions.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { DecisionsPage } from '../../src/client/page/DecisionsPage.tsx'
import { mountQaArea } from '../../src/client/qa/mount.ts'
import { createPendingAsksStore, maxLiveQaNumber, type PendingAsk } from '../../src/client/qa/pending-asks.ts'
import { QaView, type QaViewInjected, type QaViewProps } from '../../src/client/qa/QaView.tsx'
import { shouldShowWaitingStatus } from '../../src/client/shared/WaitingStatus.tsx'
import type { ItemRecord } from '../../src/host/types.ts'
import { archiveDeps } from './archive-fixtures.client.ts'
import { EMPTY_CATALOG, EMPTY_WORKSPACES, pageBench } from './global-page-fixtures.client.tsx'
import { qaEntry, qaFamily } from './qa-view-fixtures.client.ts'
import { answer, ANSWERED_AT, delivery, ok } from './view-interactive-fixtures.client.ts'
import { decision, followUp, SID, summary, threadSummary } from './view-read-fixtures.client.ts'

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const t = makeTranslate(dictionaries.en)
const ready = (...items: ItemRecord[]): ThreadBodiesState => ({ status: 'ready', view: { thread: threadSummary(), items } })
const settle = (): Promise<void> => act(async () => { await Promise.resolve() })

function decisionsBench(initial: ThreadBodiesState, running = false) {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  const bodies = createSnapshotStore(initial)
  const catalog = createSnapshotStore<CatalogState>({ status: 'ready', threads: new Map(), itemsBySession: new Map() })
  const statuses = createSnapshotStore(new Map([[SID, { running }]]))
  const workspaces = createSnapshotStore<WorkspaceSnapshot>({ items: [], archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null })
  const extensions = createViewExtensions()
  const store = createDecisionsViewStore().create()
  const requests = {
    archiveSupported: false,
    archive: vi.fn<DecisionsActions['archive']>(),
    archiveEntry: vi.fn<DecisionsActions['archiveEntry']>(),
    archived: vi.fn<DecisionsActions['archived']>(),
    archivedCount: vi.fn<DecisionsActions['archivedCount']>(),
    restore: vi.fn<DecisionsActions['restore']>(),
    answer: vi.fn<DecisionsActions['answer']>(),
    cancelAnswer: vi.fn<DecisionsActions['cancelAnswer']>(),
    followUp: vi.fn<DecisionsActions['followUp']>(),
    ask: vi.fn<DecisionsActions['ask']>(),
    markSeen: vi.fn<DecisionsActions['markSeen']>(),
    enable: vi.fn<DecisionsActions['enable']>(),
  }
  const props = {
    t, sessionId: SID, refresh: vi.fn(), openExternalLink: vi.fn(), openFile: vi.fn(), requests, actions: store.actions,
    useStore: bindSnapshotSelector(store), useSessionStatus: bindSnapshotSelector(statuses), useWorkspaces: bindSnapshotSelector(workspaces),
    useBodies: bindSnapshotSelector(bodies), useCatalog: bindSnapshotSelector(catalog), useTitle: bindSnapshotSelector(createSnapshotStore('Atlas rollout')),
    useToolbar: bindSnapshotSelector(extensions.toolbar.entries), usePanels: bindSnapshotSelector(extensions.panels.entries),
  } as never as DecisionsViewProps
  render(<DecisionsView {...props} />)
  return {
    bodies, statuses, workspaces, requests,
    setRunning: (next: boolean) => { act(() => { statuses.set(new Map([[SID, { running: next }]])) }) },
    setArchived: (archived: boolean) => {
      act(() => { workspaces.set({ ...workspaces.getSnapshot(), archivedSessionIds: archived ? [SID] : [] }) })
    },
  }
}

function qaBench(initial: ThreadBodiesState, options: { running?: boolean; pendingAsks?: readonly PendingAsk[] } = {}) {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  const bodies = createSnapshotStore(initial)
  const catalog = createSnapshotStore<CatalogState>({ status: 'ready', threads: new Map(), itemsBySession: new Map() })
  const statuses = createSnapshotStore(new Map([[SID, { running: options.running === true }]]))
  const pendingAsks = createSnapshotStore<readonly PendingAsk[]>(options.pendingAsks ?? [])
  const workspaces = createSnapshotStore<WorkspaceSnapshot>({ items: [], archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null })
  const extensions = createViewExtensions()
  const requests = {
    archiveSupported: false,
    markSeen: vi.fn<DecisionsActions['markSeen']>(async () => ({ ok: true, value: undefined })),
    followUp: vi.fn<DecisionsActions['followUp']>(),
  }
  const props = {
    t, sessionId: SID, refresh: vi.fn(), openExternalLink: vi.fn(), openFile: vi.fn(), requests,
    useBodies: bindSnapshotSelector(bodies), useCatalog: bindSnapshotSelector(catalog), useTitle: bindSnapshotSelector(createSnapshotStore('Atlas rollout')),
    useWorkspaces: bindSnapshotSelector(workspaces), useSessionStatus: bindSnapshotSelector(statuses),
    usePendingAsks: bindSnapshotSelector(pendingAsks),
    useToolbar: bindSnapshotSelector(extensions.toolbar.entries), usePanels: bindSnapshotSelector(extensions.panels.entries),
  } as never as QaViewProps
  render(<QaView {...props} />)
  return {
    bodies, statuses, pendingAsks, workspaces, requests,
    setRunning: (next: boolean) => { act(() => { statuses.set(new Map([[SID, { running: next }]])) }) },
  }
}

it('shows spinning indicators on clicked option letters and custom answer send buttons while locking other controls', async () => {
  vi.useFakeTimers()
  const b = decisionsBench(ready(decision(7)))
  let resolveAnswer!: (value: Awaited<ReturnType<DecisionsActions['answer']>>) => void
  b.requests.answer.mockReturnValueOnce(new Promise((done) => { resolveAnswer = done }))

  const optA = document.querySelector<HTMLElement>('[data-option="A"]')!
  const optB = document.querySelector<HTMLElement>('[data-option="B"]')!
  const answerBox = document.querySelector<HTMLElement>('[data-box="answer"]')!
  const followUpBox = document.querySelector<HTMLElement>('[data-box="follow-up"]')!

  fireEvent.click(optA)
  expect(optA.getAttribute('aria-busy')).toBe('true')
  expect(optA.getAttribute('data-dimmed')).toBeNull()
  expect(optB.getAttribute('data-dimmed')).toBe('true')
  expect(answerBox.getAttribute('data-dimmed')).toBe('true')
  expect(followUpBox.getAttribute('data-dimmed')).toBe('true')
  expect(optA.querySelector('[data-loading="true"] svg')?.getAttribute('data-icon')).toBe('dsw-icon-loading-outline-regular')
  expect(optB.querySelector('svg[data-icon="dsw-icon-loading-outline-regular"]')).toBeNull()
  expect(answerBox.querySelector('svg[data-icon="dsw-icon-loading-outline-regular"]')).toBeNull()
  act(() => { vi.advanceTimersByTime(1000) })
  expect(optA.querySelector('[data-pending-spinner], [data-state]')).toBeNull()

  resolveAnswer(ok({
    outcome: 'recorded', answerId: 'dua_1' as never,
    item: decision(7, { state: 'answered', answers: [answer({ delivery: delivery('sent', { sentAt: ANSWERED_AT }) })] }),
  }))
  await settle()

  act(() => { vi.advanceTimersByTime(600) })
  let resolveCancel!: (value: Awaited<ReturnType<DecisionsActions['cancelAnswer']>>) => void
  b.requests.cancelAnswer.mockReturnValueOnce(new Promise((done) => { resolveCancel = done }))
  const marker = document.querySelector<HTMLButtonElement>('[data-marker="answered"]')!
  fireEvent.click(marker)
  expect(marker.getAttribute('data-retracting')).toBe('true')
  act(() => { vi.advanceTimersByTime(1000) })
  expect(marker.querySelector('[data-pending-spinner], [data-state]')).toBeNull()

  resolveCancel(ok({ outcome: 'undone', item: decision(7, { updatedAt: '2026-11-28T13:00:00.000Z' }) }))
  await settle()

  act(() => { vi.advanceTimersByTime(600) })
  let resolveText!: (value: Awaited<ReturnType<DecisionsActions['answer']>>) => void
  b.requests.answer.mockReturnValueOnce(new Promise((done) => { resolveText = done }))
  const textArea = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Say something else…' })
  fireEvent.change(textArea, { target: { value: 'Ship with fallback' } })
  fireEvent.keyDown(textArea, { key: 'Enter' })
  const textForm = document.querySelector<HTMLElement>('[data-box="answer"]')!
  expect(textForm.getAttribute('data-sending')).toBe('true')
  expect(textForm.getAttribute('data-dimmed')).toBeNull()
  expect(document.querySelector('[data-option="A"]')?.getAttribute('data-dimmed')).toBe('true')
  expect(textForm.querySelector('button[type="submit"] svg')?.getAttribute('data-icon')).toBe('dsw-icon-loading-outline-regular')
  act(() => { vi.advanceTimersByTime(1000) })
  expect(textForm.querySelector('[data-pending-spinner], [data-state]')).toBeNull()
  resolveText(ok({ outcome: 'stale', item: decision(7, { updatedAt: '2026-11-28T13:01:00.000Z' }) }))
  await settle()
  expect(textForm.getAttribute('data-sending')).toBeNull()
  expect(textForm.querySelector('button[type="submit"] svg')?.getAttribute('data-icon')).toBeNull()

  act(() => { vi.advanceTimersByTime(600) })
  let resolveFollow!: (value: Awaited<ReturnType<DecisionsActions['followUp']>>) => void
  b.requests.followUp.mockReturnValueOnce(new Promise((done) => { resolveFollow = done }))
  const followArea = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Ask a follow-up…' })
  fireEvent.change(followArea, { target: { value: 'Why 3?' } })
  fireEvent.keyDown(followArea, { key: 'Enter' })
  const followForm = document.querySelector<HTMLElement>('[data-box="follow-up"]')!
  expect(followForm.getAttribute('data-sending')).toBe('true')
  expect(followForm.querySelector('button[type="submit"] svg')?.getAttribute('data-icon')).toBeNull()
  act(() => { vi.advanceTimersByTime(1000) })
  expect(followForm.querySelector('[data-pending-spinner], [data-state]')).toBeNull()
  resolveFollow(ok({
    outcome: 'recorded', label: 'D7.1',
    item: decision(7, { followUps: [followUp(1, { question: 'Why 3?', delivery: delivery('recorded') })], updatedAt: '2026-11-28T13:02:00.000Z' }),
  }))
  await settle()
  expect(followForm.querySelector('[data-pending-spinner], [data-state]')).toBeNull()
})

it('shows plain waiting text across queued, answering, and idle states on Q&A follow-ups, with no spinners or shimmer', async () => {
  vi.useFakeTimers()
  const b = qaBench(ready(qaFamily(1, { entries: [qaEntry(0, { answer: 'Yes.', answeredAt: ANSWERED_AT })] })), { running: true })
  let resolveFollow!: (value: Awaited<ReturnType<DecisionsActions['followUp']>>) => void
  b.requests.followUp.mockReturnValueOnce(new Promise((done) => { resolveFollow = done }))

  const input = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Follow up on Q1…' })
  fireEvent.change(input, { target: { value: 'And ARM64?' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  const box = document.querySelector<HTMLElement>('[data-box="follow-up"]')!
  expect(box.getAttribute('data-sending')).toBe('true')
  act(() => { vi.advanceTimersByTime(1000) })
  expect(box.querySelector('[data-pending-spinner], [data-state]')).toBeNull()

  const sentEntry = qaEntry(1, { question: 'And ARM64?', delivery: delivery('sent', { sentAt: ANSWERED_AT }) })
  resolveFollow(ok({
    outcome: 'recorded', label: 'Q1.1',
    item: qaFamily(1, { entries: [qaEntry(0, { answer: 'Yes.', answeredAt: ANSWERED_AT }), sentEntry], updatedAt: '2026-11-28T12:01:00.000Z' }),
  }))
  await settle()
  expect(box.getAttribute('data-sending')).toBeNull()
  const queuedRow = document.querySelector<HTMLElement>('[data-waiting-status="active"]')!
  expect(queuedRow.textContent).toBe('Queued for thread')
  expect(queuedRow.childElementCount).toBe(0)

  const readEntry = qaEntry(1, { question: 'And ARM64?', delivery: delivery('read', { sentAt: ANSWERED_AT, readAt: ANSWERED_AT }) })
  act(() => {
    b.bodies.set(ready(qaFamily(1, { entries: [qaEntry(0, { answer: 'Yes.', answeredAt: ANSWERED_AT }), readEntry], updatedAt: '2026-11-28T12:02:00.000Z' })))
  })
  const activeRow = document.querySelector<HTMLElement>('[data-waiting-status="active"]')!
  expect(activeRow.textContent).toBe('Answering')
  expect(activeRow.childElementCount).toBe(0)

  b.setRunning(false)
  const idleRow = document.querySelector<HTMLElement>('[data-waiting-status="idle"]')!
  expect(idleRow.textContent).toBe('Waiting for thread')
  expect(idleRow.childElementCount).toBe(0)

  const answeredEntry = qaEntry(1, { question: 'And ARM64?', answer: 'Yes, same queue.', answeredAt: ANSWERED_AT, delivery: delivery('read') })
  act(() => {
    b.bodies.set(ready(qaFamily(1, { entries: [qaEntry(0, { answer: 'Yes.', answeredAt: ANSWERED_AT }), answeredEntry], updatedAt: '2026-11-28T12:03:00.000Z' })))
  })
  expect(document.querySelector('[data-waiting-status]')).toBeNull()
})

it('shows plain waiting statuses under unanswered decision follow-ups and hides them when archived', () => {
  const b = decisionsBench(ready(decision(3, {
    followUps: [
      followUp(1, { question: 'Still checking?', delivery: delivery('recorded') }),
      followUp(2, { question: 'Chat-asked unanswered?' }),
    ],
  })), true)
  const rows = [...document.querySelectorAll('[data-waiting-status="active"]')]
  expect(rows.map(row => row.textContent)).toEqual(['Queued for thread', 'Answering'])
  expect(rows.every(row => row.childElementCount === 0)).toBe(true)

  b.setRunning(false)
  expect([...document.querySelectorAll('[data-waiting-status]')].map(row => [row.getAttribute('data-waiting-status'), row.textContent]))
    .toEqual([['idle', 'Waiting for thread']])

  b.setArchived(true)
  expect(document.querySelector('[data-waiting-status]')).toBeNull()
  expect(shouldShowWaitingStatus(false, delivery('sent'), true, false)).toBe(true)
  expect(shouldShowWaitingStatus(false, delivery('sent'), true)).toBe(true)
  expect(shouldShowWaitingStatus(true, delivery('sent'), true, false)).toBe(false)
})

it('renders inline muted Q (time). entries for bottom-composer asks and reconciles them when the thread records a new family', async () => {
  const askedAt = '2026-11-28T11:30:00.000Z'
  const b = qaBench(ready(), {
    running: true,
    pendingAsks: [{ id: 'pending-ask:1', text: 'Why did Run 6 retry twice?', askedAt, baselineMaxNumber: 0 }],
  })
  expect(screen.queryByText('None.')).toBeNull()
  const pending = document.querySelector<HTMLElement>('[data-pending-ask="pending-ask:1"]')!
  expect(pending.querySelector('p')?.textContent).toBe(`Q (${formatTime(askedAt)}). Why did Run 6 retry twice?`)
  const status = within(pending).getByRole('status')
  expect(status.textContent).toBe('Queued for thread')
  expect(status.childElementCount).toBe(0)

  b.setRunning(false)
  expect(within(pending).getByRole('status').textContent).toBe('Waiting for thread')

  b.setRunning(true)
  expect(within(pending).getByRole('status').textContent).toBe('Queued for thread')

  // When Q1 arrives, the pending ask with baselineMaxNumber=0 is replaced by Q1.
  act(() => {
    b.bodies.set(ready(qaFamily(1, { entries: [qaEntry(0, { question: 'Why did Run 6 retry twice?', answer: 'Preemptions.', answeredAt: ANSWERED_AT })] })))
  })
  expect(document.querySelector('[data-pending-ask]')).toBeNull()
  expect(document.querySelector('[data-qa="Q1"]')).toBeTruthy()

  // Archived thread never renders pending asks.
  act(() => {
    b.pendingAsks.set([{ id: 'pending-ask:2', text: 'Another?', askedAt, baselineMaxNumber: 5 }])
    b.workspaces.set({ ...b.workspaces.getSnapshot(), archivedSessionIds: [SID] })
  })
  expect(document.querySelector('[data-pending-ask]')).toBeNull()
})

it('tracks and reconciles pending asks through mountQaArea and createPendingAsksStore', async () => {
  const store = createPendingAsksStore()
  const obs = store.of(SID)
  expect(obs.getSnapshot()).toEqual([])
  store.add(SID, '   ', 0)
  expect(obs.getSnapshot()).toEqual([])
  store.reconcile(EMPTY_CATALOG)
  store.add(SID, ' First question? ', 1, '2026-11-28T11:30:00.000Z')
  store.add(SID, 'Second question?', 2, '2026-11-28T11:31:00.000Z')
  expect(obs.getSnapshot().map(a => a.text)).toEqual(['First question?', 'Second question?'])

  // Non-live / non-qa items do not raise maxLiveQaNumber or drop pending asks.
  const unchanged: CatalogState = {
    status: 'ready', threads: new Map(),
    itemsBySession: new Map([[SID, [
      summary(1, { kind: 'qa', state: 'live' }),
      summary(9, { kind: 'qa', state: 'dropped' }),
      summary(10, { kind: 'decision', state: 'open' }),
    ]]]),
  }
  expect(maxLiveQaNumber(unchanged, SID)).toBe(1)
  store.reconcile(unchanged)
  expect(obs.getSnapshot()).toHaveLength(2)

  // Q2 clears baseline 1, keeps baseline 2; Q3 clears baseline 2.
  store.reconcile({ status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, [summary(2, { kind: 'qa', state: 'live' })]]]) })
  expect(obs.getSnapshot().map(a => a.text)).toEqual(['Second question?'])
  store.reconcile({ status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, [summary(3, { kind: 'qa', state: 'live' })]]]) })
  expect(obs.getSnapshot()).toEqual([])

  // End-to-end mountQaArea wiring: success adds a pending ask, failure does not, catalog update clears it.
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  ctx.provide('sessions', { list: createSnapshotStore({ byId: { [SID]: { title: 'Atlas' } } }) } as never)
  ctx.provide('locale', { bind: () => t } as never)
  await ctx.plugin({ apply: installRenderer }).await()
  ctx.slots.register({ name: 'root', children: { 'conversation.view': { kind: 'list', scope: 'root' } } } as never, () => null)
  const modes: ComposerMode[] = []
  ctx.provide('conversation', { composerModes: { register: (mode: ComposerMode) => { modes.push(mode); return () => {} } } } as never)
  const catalogState = createSnapshotStore<CatalogState>({
    status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, [summary(1, { kind: 'qa', state: 'live' })]]]),
  })
  const ask = vi.fn<DecisionsActions['ask']>()
  const deps = {
    catalog: { state: catalogState, start: vi.fn(() => () => {}) },
    bodies: { of: vi.fn(() => createSnapshotStore<ThreadBodiesState>({ status: 'ready', view: { thread: threadSummary(), items: [] } })), refresh: vi.fn() },
    actions: { ask, markSeen: vi.fn() },
    archives: archiveDeps().source,
    extensions: createViewExtensions(),
    openItem: vi.fn(),
  }
  const fiber = ctx.plugin({ inject: ['slots', 'sessions', 'locale', 'conversation'], apply: (inner: Context) => { mountQaArea(inner, deps as never) } })
  await fiber.await()
  const inject = ctx.slots.entries('conversation.view')[0]!.inject as never as (sessionId: typeof SID) => QaViewInjected
  const face = inject(SID)

  ask.mockResolvedValueOnce({ ok: true, value: { outcome: 'archived', item: null } } as never)
  expect(await modes[0]!.send(SID, 'Ignored?', new AbortController().signal)).toEqual({ kind: 'error', text: 'This thread is archived. Restore it to ask a question.' })
  expect(face.hooks.pendingAsks.getSnapshot()).toEqual([])

  ask.mockResolvedValueOnce({ ok: true, value: { outcome: 'sent', item: null } } as never)
  expect(await modes[0]!.send(SID, 'New question?', new AbortController().signal)).toEqual({ kind: 'success' })
  expect(face.hooks.pendingAsks.getSnapshot()).toEqual([expect.objectContaining({ text: 'New question?', baselineMaxNumber: 1 })])

  catalogState.set({ status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, [summary(2, { kind: 'qa', state: 'live' })]]]) })
  expect(face.hooks.pendingAsks.getSnapshot()).toEqual([])
})

it('skips global collapse animation when the user scrolled while the answer RPC was in flight', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  const animate = vi.fn(() => ({ onfinish: null, cancel: vi.fn() }))
  Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true, writable: true })
  onTestFinished(() => { delete (HTMLElement.prototype as { animate?: unknown }).animate })

  const b = pageBench(
    { status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, [summary(1, { sessionId: SID })]]]) },
    EMPTY_WORKSPACES,
  )
  b.setBodies(SID, [decision(1)])
  let resolveAnswer!: (value: Awaited<ReturnType<DecisionsActions['answer']>>) => void
  b.actions.answer.mockReturnValue(new Promise((done) => { resolveAnswer = done }))
  render(<DecisionsPage {...b.props} />)
  const scroller = document.querySelector<HTMLElement>('[data-decisions-page] > div')!
  scroller.style.overflowY = 'auto'

  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  scroller.scrollTop = 0
  fireEvent.click(document.querySelector('[data-option="A"]')!)
  // Simulate user scrolling while RPC is still in flight.
  scroller.scrollTop = 240
  fireEvent.scroll(scroller)
  resolveAnswer(ok({
    outcome: 'recorded', answerId: 'dua_1' as never,
    item: decision(1, { state: 'answered', answers: [answer({ delivery: delivery('sent', { sentAt: ANSWERED_AT }) })] }),
  }))
  await settle()
  expect(document.querySelector('[data-marker="answered"]')).toBeTruthy()
  expect(animate).not.toHaveBeenCalled()
})
