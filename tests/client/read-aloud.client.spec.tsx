// @vitest-environment jsdom
/** Optional read-aloud client bridge, Play/Pause states, placement, and stop-on-action integration. */
import { useState } from 'react'
import { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CatalogState, DecisionsActions } from '../../src/client/contract.ts'
import {
  createReadAloudSupport, decisionReadAloudKey, READ_ALOUD_SOURCE,
  stopRemovedItemAudio, watchCatalogReadAloud,
  type ReadAloudClientLink, type ReadAloudPlaybackView,
} from '../../src/client/data/read-aloud.ts'
import { DecisionItem } from '../../src/client/decisions/DecisionItem.tsx'
import { IDLE_ITEM, type ItemUi } from '../../src/client/decisions/view-store.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { DecisionSummaryRow } from '../../src/client/page/DecisionRows.tsx'
import { QaResults } from '../../src/client/page/QaResults.tsx'
import { QaEntries } from '../../src/client/qa/QaEntries.tsx'
import { ArchivedItems } from '../../src/client/archive/ArchivedItems.tsx'
import { ArchivedFollowUps } from '../../src/client/archive/ArchivedFollowUps.tsx'
import { ItemMarkdownScope, itemMarkdownLabels } from '../../src/client/shared/ItemMarkdown.tsx'
import { ReadAloudButton, ReadAloudProvider } from '../../src/client/shared/read-aloud.tsx'
import type { DecisionRecord, ItemRecord, LogEntryRecord, QaFamilyRecord } from '../../src/host/types.ts'
import { archivedDecision, archiveState } from './archive-fixtures.client.ts'
import { pageBench } from './global-page-fixtures.client.tsx'
import { qaFamily } from './qa-view-fixtures.client.ts'
import { answer, ok } from './view-interactive-fixtures.client.ts'
import { decision, itemId, OTHER, SID, summary } from './view-read-fixtures.client.ts'

const t = makeTranslate(dictionaries.en)
const labels = itemMarkdownLabels({ copy: 'Copy', copied: 'Copied', code: 'Code', wrap: 'Wrap', unwrap: 'Unwrap', footnotes: 'Footnotes' })

function fakeReadAloudClient() {
  let snapshot: ReadAloudPlaybackView = { activeMessageId: undefined, status: 'idle', truncated: false }
  const listeners = new Set<() => void>()
  const publish = (next: ReadAloudPlaybackView) => {
    snapshot = next
    for (const listener of listeners) listener()
  }
  const toggleSource = vi.fn()
  const stopSource = vi.fn()
  const client: ReadAloudClientLink = {
    state: () => ({
      getSnapshot: () => snapshot,
      subscribe: (listener) => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    }),
    sourceKey: (source, key) => `source:${source}:${key}`,
    toggleSource,
    stopSource,
  }
  return { client, publish, toggleSource, stopSource }
}

function makeActions(readAloud: ReturnType<typeof createReadAloudSupport>): DecisionsActions {
  return {
    readAloud,
    archiveSupported: true,
    archive: vi.fn(async () => ok(archivedDecision(1))),
    archiveEntry: vi.fn(async () => ok(decision(1))),
    archived: vi.fn(), archivedCount: vi.fn(), restore: vi.fn(),
    answer: vi.fn(async () => ok({ outcome: 'recorded' as const, answer: answer({ options: ['A'] }), item: decision(1, { state: 'answered', answers: [answer({ options: ['A'] })] }) })),
    cancelAnswer: vi.fn(), followUp: vi.fn(), ask: vi.fn(), markSeen: vi.fn(), enable: vi.fn(),
  } as unknown as DecisionsActions
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

it('stays hidden when readAloudClient is absent or incompatible, and appears/disappears reactively', async () => {
  const ctx = new Context()
  const support = createReadAloudSupport(ctx)
  const item = decision(1)

  // No provider renders nothing.
  const bare = render(<ReadAloudButton sessionId={SID} itemId={item.id} label="D1" />)
  expect(bare.container.innerHTML).toBe('')
  bare.unmount()

  // With provider but no readAloudClient mounted: hidden.
  render(
    <ReadAloudProvider support={support} t={t}>
      <ReadAloudButton sessionId={SID} itemId={item.id} label="D1" />
    </ReadAloudProvider>,
  )
  expect(document.querySelector('[data-read-aloud-control]')).toBeNull()

  // Non-object / incomplete readAloudClient is ignored quietly.
  const badCtx = new Context()
  const badSupport = createReadAloudSupport(badCtx)
  badCtx.provide('readAloudClient' as never, null)
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(badSupport.client.getSnapshot()).toBeUndefined()
  await badCtx.fiber.dispose()

  const oldCtx = new Context()
  const oldSupport = createReadAloudSupport(oldCtx)
  oldCtx.provide('readAloudClient' as never, { state: () => ({}) })
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(oldSupport.client.getSnapshot()).toBeUndefined()
  await oldCtx.fiber.dispose()

  // Providing valid readAloudClient mounts the button reactively.
  const fake = fakeReadAloudClient()
  let providerFiber: ReturnType<Context['plugin']>
  await act(async () => {
    providerFiber = ctx.plugin((child: Context) => { child.provide('readAloudClient' as never, fake.client) })
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  const button = document.querySelector<HTMLButtonElement>('[data-read-aloud-control]')!
  expect(button).toBeTruthy()
  expect(button.getAttribute('aria-label')).toBe('Read D1 aloud')
  expect(button.getAttribute('aria-pressed')).toBe('false')

  // Unloading hides the button cleanly.
  await act(async () => {
    await providerFiber!.dispose()
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(document.querySelector('[data-read-aloud-control]')).toBeNull()
  support.stopItem(SID, item.id)
  support.stopEntry(SID, item.id, 1)
  await ctx.fiber.dispose()
})

it('pauseAll delegates to readAloudClient.pauseAll when present and falls back to toggleSource for older clients', async () => {
  const ctx = new Context()
  const support = createReadAloudSupport(ctx)
  // No client yet: no-op
  support.pauseAll?.(SID)

  const pauseAllSpy = vi.fn()
  const fakeNew = fakeReadAloudClient()
  ctx.provide('readAloudClient' as never, { ...fakeNew.client, pauseAll: pauseAllSpy })
  await new Promise(resolve => setTimeout(resolve, 0))
  support.pauseAll?.(SID)
  expect(pauseAllSpy).toHaveBeenCalledOnce()
  await ctx.fiber.dispose()

  // Fallback client without pauseAll: toggles active decisions source when playing or loading, ignores idle/other/missing sessionId
  const ctxOld = new Context()
  const supportOld = createReadAloudSupport(ctxOld)
  const fakeOld = fakeReadAloudClient()
  ctxOld.provide('readAloudClient' as never, fakeOld.client)
  await new Promise(resolve => setTimeout(resolve, 0))
  supportOld.pauseAll?.()
  expect(fakeOld.toggleSource).not.toHaveBeenCalled()
  supportOld.pauseAll?.(SID)
  expect(fakeOld.toggleSource).not.toHaveBeenCalled()

  const dKey = decisionReadAloudKey(decision(1).id)
  fakeOld.publish({ activeMessageId: fakeOld.client.sourceKey(READ_ALOUD_SOURCE, dKey), status: 'playing', truncated: false })
  supportOld.pauseAll?.(SID)
  expect(fakeOld.toggleSource).toHaveBeenCalledWith(SID, READ_ALOUD_SOURCE, dKey)

  fakeOld.toggleSource.mockClear()
  fakeOld.publish({ activeMessageId: fakeOld.client.sourceKey(READ_ALOUD_SOURCE, dKey), status: 'loading', truncated: false })
  supportOld.pauseAll?.(SID)
  expect(fakeOld.toggleSource).toHaveBeenCalledWith(SID, READ_ALOUD_SOURCE, dKey)

  fakeOld.toggleSource.mockClear()
  fakeOld.publish({ activeMessageId: 'assistant-msg-1', status: 'playing', truncated: false })
  supportOld.pauseAll?.(SID)
  expect(fakeOld.toggleSource).not.toHaveBeenCalled()
  await ctxOld.fiber.dispose()
})

it('stops playback reactively when catalog items resolve/drop/archive or thread body entries drop/archive', async () => {
  const stopItem = vi.fn()
  const stopEntry = vi.fn()
  const support = { client: createSnapshotStore(undefined), stopItem, stopEntry }

  // 1. watchCatalogReadAloud: stops open decisions and live Q&As on state change or removal, ignoring already-settled rows.
  const d1 = summary(1)
  const d2 = summary(2, { state: 'answered', move: 'none' })
  const q1 = summary(3, { kind: 'qa', label: 'Q3', state: 'live', move: 'none' })
  const q2 = summary(4, { kind: 'qa', label: 'Q4', state: 'live', move: 'none' })
  const otherOpen = summary(5, { sessionId: OTHER })
  const catalogState = createSnapshotStore<CatalogState>({
    status: 'ready',
    threads: new Map(),
    itemsBySession: new Map([
      [SID, [d1, d2, q1, q2]],
      [OTHER, [otherOpen]],
    ]),
  })
  const unsubscribe = watchCatalogReadAloud({ state: catalogState, start: () => () => {} }, support)
  catalogState.set({
    status: 'ready',
    threads: new Map(),
    itemsBySession: new Map([
      [SID, [
        { ...d1, state: 'answered', move: 'none' },
        { ...q1, state: 'dropped' },
        q2,
      ]],
    ]),
  })
  expect(stopItem).toHaveBeenCalledWith(SID, d1.id)
  expect(stopItem).toHaveBeenCalledWith(SID, q1.id)
  expect(stopItem).toHaveBeenCalledWith(OTHER, otherOpen.id)
  expect(stopItem).not.toHaveBeenCalledWith(SID, d2.id)
  expect(stopItem).not.toHaveBeenCalledWith(SID, q2.id)

  stopItem.mockClear()
  catalogState.set({ status: 'ready', threads: new Map(), itemsBySession: new Map() })
  expect(stopItem).toHaveBeenCalledExactlyOnceWith(SID, q2.id)
  unsubscribe()

  // 2. stopRemovedItemAudio: handles resolved items, dropped/archived/missing entries, logs, and already-inactive records.
  stopItem.mockClear()
  stopEntry.mockClear()
  const openDec = decision(1, {
    followUps: [
      { index: 1, question: 'Stay live?', askedAt: '2026-11-12T10:00:00Z', askedIn: 'view', answer: 'Yes', answeredAt: '2026-11-12T10:01:00Z' },
      { index: 2, question: 'Will drop?', askedAt: '2026-11-12T10:02:00Z', askedIn: 'view', answer: 'Ok', answeredAt: '2026-11-12T10:03:00Z' },
      { index: 3, question: 'Already dropped', askedAt: '2026-11-12T10:04:00Z', askedIn: 'view', dropped: { at: '2026-11-12T10:05:00Z', by: 'user' } },
      { index: 4, question: 'Will vanish?', askedAt: '2026-11-12T10:06:00Z', askedIn: 'view', answer: 'Bye', answeredAt: '2026-11-12T10:07:00Z' },
    ],
  })
  const resolvingDec = decision(2)
  const liveQa = qaFamily(3, {
    entries: [
      { index: 0, question: 'Root?', askedAt: '2026-11-12T10:00:00Z', askedIn: 'view', answer: 'Ans', answeredAt: '2026-11-12T10:01:00Z' },
      { index: 1, question: 'FU?', askedAt: '2026-11-12T10:02:00Z', askedIn: 'view', answer: 'Ans2', answeredAt: '2026-11-12T10:03:00Z' },
    ],
  })
  const droppingQa = qaFamily(4)
  const logItem: LogEntryRecord = {
    kind: 'log', id: itemId('dui_9'), sessionId: SID, number: 1, entryKind: 'call', title: 'Log', text: 'Note',
    at: '2026-11-12T10:00:00Z', loggedAt: '2026-11-12T10:00:00Z',
  }
  const vanishedSettled = decision(6, { state: 'answered' })
  const previous: ItemRecord[] = [openDec, resolvingDec, liveQa, droppingQa, logItem, vanishedSettled]
  const next: ItemRecord[] = [
    decision(1, {
      followUps: [
        openDec.followUps[0]!,
        { ...openDec.followUps[1]!, dropped: { at: '2026-11-12T11:00:00Z', by: 'user' } },
        openDec.followUps[2]!,
      ],
    }),
    decision(2, { state: 'answered' }),
    qaFamily(3, {
      entries: [
        { ...liveQa.entries[0]!, archivedAt: '2026-11-12T11:00:00Z' },
        liveQa.entries[1]!,
      ],
    }),
    logItem,
  ]
  stopRemovedItemAudio(SID, previous, next, support)
  expect(stopItem).toHaveBeenCalledWith(SID, resolvingDec.id)
  expect(stopItem).toHaveBeenCalledWith(SID, droppingQa.id)
  expect(stopItem).not.toHaveBeenCalledWith(SID, vanishedSettled.id)
  expect(stopEntry).toHaveBeenCalledWith(SID, openDec.id, 2)
  expect(stopEntry).toHaveBeenCalledWith(SID, openDec.id, 4)
  expect(stopEntry).toHaveBeenCalledWith(SID, liveQa.id, 0)
  expect(stopEntry).not.toHaveBeenCalledWith(SID, openDec.id, 1)
  expect(stopEntry).not.toHaveBeenCalledWith(SID, openDec.id, 3)
  expect(stopEntry).not.toHaveBeenCalledWith(SID, liveQa.id, 1)
})

it('renders idle, loading, playing, paused, and error states and dispatches toggleSource', async () => {
  const ctx = new Context()
  const support = createReadAloudSupport(ctx)
  const fake = fakeReadAloudClient()
  ctx.provide('readAloudClient' as never, fake.client)
  await new Promise(resolve => setTimeout(resolve, 0))

  const item = decision(1)
  const key = decisionReadAloudKey(item.id)
  const fullKey = fake.client.sourceKey(READ_ALOUD_SOURCE, key)

  render(
    <ReadAloudProvider support={support} t={t}>
      <ReadAloudButton sessionId={SID} itemId={item.id} label="D1" />
    </ReadAloudProvider>,
  )
  const button = () => document.querySelector<HTMLButtonElement>('[data-read-aloud-control]')!

  fireEvent.click(button())
  expect(fake.toggleSource).toHaveBeenCalledWith(SID, READ_ALOUD_SOURCE, key)

  act(() => { fake.publish({ activeMessageId: fullKey, status: 'loading', truncated: false }) })
  expect(button().getAttribute('data-read-aloud-state')).toBe('loading')
  expect(button().getAttribute('aria-label')).toBe('Preparing audio for D1…')

  act(() => { fake.publish({ activeMessageId: fullKey, status: 'playing', truncated: false }) })
  expect(button().getAttribute('data-read-aloud-state')).toBe('playing')
  expect(button().getAttribute('aria-pressed')).toBe('true')
  expect(button().getAttribute('aria-label')).toBe('Pause reading D1')

  act(() => { fake.publish({ activeMessageId: fullKey, status: 'paused', truncated: false }) })
  expect(button().getAttribute('data-read-aloud-state')).toBe('paused')
  expect(button().getAttribute('aria-pressed')).toBe('false')
  expect(button().getAttribute('aria-label')).toBe('Resume reading D1')

  act(() => { fake.publish({ activeMessageId: fullKey, status: 'error', truncated: false }) })
  expect(button().getAttribute('data-read-aloud-state')).toBe('error')
  expect(button().getAttribute('aria-label')).toBe('Could not play audio for D1')

  act(() => { fake.publish({ activeMessageId: 'other-key', status: 'playing', truncated: false }) })
  expect(button().getAttribute('data-read-aloud-state')).toBe('idle')

  fake.stopSource.mockClear()
  act(() => { fake.publish({ activeMessageId: fake.client.sourceKey(READ_ALOUD_SOURCE, `${item.id}:option:A`), status: 'playing', truncated: false }) })
  support.stopItem(SID, item.id)
  expect(fake.stopSource).toHaveBeenCalledWith(SID, READ_ALOUD_SOURCE, `${item.id}:option:A`)

  fake.stopSource.mockClear()
  act(() => { fake.publish({ activeMessageId: fake.client.sourceKey(READ_ALOUD_SOURCE, 'other:core'), status: 'playing', truncated: false }) })
  support.stopItem(SID, item.id)
  expect(fake.stopSource).toHaveBeenCalledWith(SID, READ_ALOUD_SOURCE, `${item.id}:core`)
  expect(fake.stopSource).not.toHaveBeenCalledWith(SID, READ_ALOUD_SOURCE, 'other:core')

  await ctx.fiber.dispose()
})

it('shows buttons on decisions, answered follow-ups, Q&A entries, and archives, omits collapsed global rows, and stops on answer/archive', async () => {
  const ctx = new Context()
  const support = createReadAloudSupport(ctx)
  const fake = fakeReadAloudClient()
  ctx.provide('readAloudClient' as never, fake.client)
  await new Promise(resolve => setTimeout(resolve, 0))

  const reqs = makeActions(support)
  const record: DecisionRecord = decision(1, {
    followUps: [
      { index: 1, question: 'Answered?', askedAt: '2026-11-12T10:59:00Z', askedIn: 'view', answer: 'Yes.', answeredAt: '2026-11-12T11:00:00Z' },
      { index: 2, question: 'Pending?', askedAt: '2026-11-12T11:01:00Z', askedIn: 'view' },
      { index: 3, question: 'Archived fu?', askedAt: '2026-11-12T11:02:00Z', askedIn: 'view', answer: 'Old.', answeredAt: '2026-11-12T11:03:00Z', archivedAt: '2026-11-12T12:00:00Z' },
    ],
  })

  function DecisionHarness() {
    const [ui, setUi] = useState<ItemUi>(IDLE_ITEM)
    return (
      <ReadAloudProvider support={support} t={t}>
        <ItemMarkdownScope openFile={undefined} openExternalLink={() => {}}>
          <DecisionItem item={record} label="D1" t={t} labels={labels} from="view" ui={ui}
            onUi={patch => { setUi(current => ({ ...current, ...patch })) }} requests={reqs} onEmptyArchive={() => {}} />
        </ItemMarkdownScope>
      </ReadAloudProvider>
    )
  }

  const dRender = render(<DecisionHarness />)
  expect(document.querySelector(`[data-read-aloud-control="${record.id}"]`)).toBeTruthy()
  expect(document.querySelector(`[data-read-aloud-entry-control="${record.id}:1"]`)).toBeTruthy()
  expect(document.querySelector(`[data-read-aloud-entry-control="${record.id}:2"]`)).toBeNull()

  // Archiving follow-up stops its playback.
  await act(async () => {
    fireEvent.click(document.querySelector(`[data-archive-entry-control="${record.id}:1"]`)!)
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(fake.stopSource).toHaveBeenCalledWith(SID, READ_ALOUD_SOURCE, `${record.id}:entry:1`)

  // Answering the decision stops core and follow-up playback.
  fake.stopSource.mockClear()
  await act(async () => {
    fireEvent.click(document.querySelector('[data-option="A"]')!)
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(fake.stopSource).toHaveBeenCalledWith(SID, READ_ALOUD_SOURCE, `${record.id}:core`)
  dRender.unmount()

  // Archiving the decision stops playback.
  fake.stopSource.mockClear()
  const dRender2 = render(<DecisionHarness />)
  await act(async () => {
    fireEvent.click(document.querySelector(`[data-archive-control="${record.id}"]`)!)
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(fake.stopSource).toHaveBeenCalledWith(SID, READ_ALOUD_SOURCE, `${record.id}:core`)
  dRender2.unmount()

  // Q&A entries: answered root + follow-up show Play, unanswered does not; archive stops speech.
  const qa: QaFamilyRecord = qaFamily(1, {
    entries: [
      { index: 0, question: 'Root?', askedAt: '2026-11-12T10:59:00Z', askedIn: 'chat', answer: 'Root answer.', answeredAt: '2026-11-12T11:00:00Z' },
      { index: 1, question: 'Follow-up?', askedAt: '2026-11-12T11:01:00Z', askedIn: 'view', answer: 'FU answer.', answeredAt: '2026-11-12T11:02:00Z' },
      { index: 2, question: 'Pending?', askedAt: '2026-11-12T11:03:00Z', askedIn: 'view' },
    ],
  })
  const archiveRun = vi.fn(async () => true)
  const archiveEntryRun = vi.fn(async () => true)
  const qaRender = render(
    <ReadAloudProvider support={support} t={t}>
      <ItemMarkdownScope openFile={undefined} openExternalLink={() => {}}>
        <QaEntries item={qa} label="Q1" t={t} labels={labels}
          archive={{ pending: false, run: archiveRun, onEmpty: () => {} }}
          archiveEntry={{ pendingIndex: undefined, run: archiveEntryRun, onEmpty: () => {} }} />
      </ItemMarkdownScope>
    </ReadAloudProvider>,
  )
  expect(document.querySelector(`[data-read-aloud-entry-control="${qa.id}:0"]`)).toBeTruthy()
  expect(document.querySelector(`[data-read-aloud-entry-control="${qa.id}:1"]`)).toBeTruthy()
  expect(document.querySelector(`[data-read-aloud-entry-control="${qa.id}:2"]`)).toBeNull()

  fake.stopSource.mockClear()
  await act(async () => {
    fireEvent.click(document.querySelector(`[data-archive-entry-control="${qa.id}:0"]`)!)
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(fake.stopSource).toHaveBeenCalledWith(SID, READ_ALOUD_SOURCE, `${qa.id}:entry:0`)

  fake.stopSource.mockClear()
  await act(async () => {
    fireEvent.click(document.querySelector(`[data-archive-entry-control="${qa.id}:1"]`)!)
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(fake.stopSource).toHaveBeenCalledWith(SID, READ_ALOUD_SOURCE, `${qa.id}:entry:1`)

  fake.stopSource.mockClear()
  await act(async () => {
    fireEvent.click(document.querySelector(`[data-archive-control="${qa.id}"]`)!)
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(fake.stopSource).toHaveBeenCalledWith(SID, READ_ALOUD_SOURCE, `${qa.id}:entry:0`)
  qaRender.unmount()

  // Archived follow-up disclosure shows Play when expanded and answered.
  const fuRender = render(
    <ReadAloudProvider support={support} t={t}>
      <ItemMarkdownScope openFile={undefined} openExternalLink={() => {}}>
        <ArchivedFollowUps item={record} label="D1" t={t} labels={labels} />
      </ItemMarkdownScope>
    </ReadAloudProvider>,
  )
  fireEvent.click(document.querySelector('[data-archive-followups]')!)
  fireEvent.click(document.querySelector('[data-archived-follow-up="D1.3"] button')!)
  expect(document.querySelector(`[data-read-aloud-entry-control="${record.id}:3"]`)).toBeTruthy()
  fuRender.unmount()

  // Archived decision disclosure shows Play when expanded.
  const archState = archiveState({ items: [archivedDecision(1)] })
  const archRender = render(
    <ReadAloudProvider support={support} t={t}>
      <ArchivedItems scope={{ kind: 'decision', sessionId: SID }}
        useArchive={selector => selector(archState)} open={() => {}} close={() => {}} more={() => {}}
        restore={async () => true} t={t} letterFor={() => 'D'} openExternalLink={() => {}} />
    </ReadAloudProvider>,
  )
  fireEvent.click(document.querySelector('[data-archive-disclosure]')!)
  fireEvent.click(document.querySelector('[data-archive-item] button')!)
  expect(document.querySelector('[data-read-aloud-control]')).toBeTruthy()
  archRender.unmount()

  // Collapsed Global Page row has NO Play button (D1: B).
  const rowSummary = summary(1)
  const bench = pageBench({
    status: 'ready',
    threads: new Map(),
    itemsBySession: new Map([[SID, [rowSummary]]]),
  })
  const rowRender = render(
    <ReadAloudProvider support={support} t={t}>
      <DecisionSummaryRow summary={rowSummary} {...bench.face} t={t} focusArchive={() => {}}
        openItem={bench.openItem} openFile={bench.openFile} openExternalLink={bench.openExternalLink} refresh={bench.refresh} />
    </ReadAloudProvider>,
  )
  expect(document.querySelector('[data-read-aloud-control]')).toBeNull()
  rowRender.unmount()

  // Collapsed Global Q&A row has NO Play button (D1: B) and stops speech when archived.
  fake.stopSource.mockClear()
  const qaBench = pageBench()
  const qaFace = {
    ...qaBench.face,
    bodies: ((_id: string, selector: (state: { status: 'ready'; view: { thread: undefined; items: readonly QaFamilyRecord[] } }) => unknown) =>
      selector({ status: 'ready', view: { thread: undefined, items: [qa] } })) as typeof qaBench.face.bodies,
    requests: makeActions(support),
    t, focusArchive: () => {}, openItem: qaBench.openItem, openFile: qaBench.openFile,
    openExternalLink: qaBench.openExternalLink, refresh: qaBench.refresh,
  }
  const qaPageRender = render(
    <ReadAloudProvider support={support} t={t}>
      <QaResults sessionIds={[SID]} query="" titleOf={() => 'Thread'} face={qaFace} />
    </ReadAloudProvider>,
  )
  expect(document.querySelector('[data-read-aloud-entry-control]')).toBeNull()
  await act(async () => {
    fireEvent.click(document.querySelector(`[data-archive-control="${qa.id}"]`)!)
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(fake.stopSource).toHaveBeenCalledWith(SID, READ_ALOUD_SOURCE, `${qa.id}:entry:0`)
  qaPageRender.unmount()

  await ctx.fiber.dispose()
})
