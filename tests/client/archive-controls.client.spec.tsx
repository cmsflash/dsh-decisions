// @vitest-environment jsdom
/** Archive controls on live items, their guard, focus and localization. */
import { useState } from 'react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DecisionItem } from '../../src/client/decisions/DecisionItem.tsx'
import { IDLE_ITEM, type ItemUi } from '../../src/client/decisions/view-store.ts'
import { DecisionsPage } from '../../src/client/page/DecisionsPage.tsx'
import { DecisionSummaryRow } from '../../src/client/page/DecisionRows.tsx'
import { ReportItems } from '../../src/client/page/ReportItems.tsx'
import { QaFamily } from '../../src/client/qa/QaFamily.tsx'
import { itemMarkdownLabels } from '../../src/client/shared/ItemMarkdown.tsx'
import { focusItemHeading, focusRestoredHeading, useArchiveFocus } from '../../src/client/shared/archive-focus.ts'
import { SWALLOW_MS } from '../../src/client/shared/swallowClicks.ts'
import { itemId, decision, OTHER, SID, summary } from './view-read-fixtures.client.ts'
import { qaFamily } from './qa-view-fixtures.client.ts'
import { archivedDecision, archiveState } from './archive-fixtures.client.ts'
import { answer, ok } from './view-interactive-fixtures.client.ts'
import { EMPTY_WORKSPACES, extensionBench, pageBench } from './global-page-fixtures.client.tsx'
import type { CatalogState, DecisionsActions } from '../../src/client/contract.ts'
import type { DecisionRecord } from '../../src/host/types.ts'
import { dictionaries } from '../../src/client/locales/index.ts'

const t = makeTranslate(dictionaries.en)
const labels = itemMarkdownLabels({ copy: 'Copy', copied: 'Copied', code: 'Code', wrap: 'Wrap', unwrap: 'Unwrap', footnotes: 'Footnotes' })
const failed = (message: string) => ({ ok: false, error: { code: 'gateway/internal', message } }) as never

function actions(supported = true) {
  return {
    archiveSupported: supported,
    archive: vi.fn(), archiveEntry: vi.fn(), archived: vi.fn(), archivedCount: vi.fn(), restore: vi.fn(),
    answer: vi.fn(), cancelAnswer: vi.fn(), followUp: vi.fn(), ask: vi.fn(), markSeen: vi.fn(), enable: vi.fn(),
  } as DecisionsActions
}

function completeFace(b: ReturnType<typeof pageBench>) {
  return { ...b.face, t, focusArchive: vi.fn(), openItem: b.openItem, openFile: b.openFile, openExternalLink: b.openExternalLink, refresh: b.refresh }
}

function DecisionHarness({ record, requests, onEmpty }: {
  readonly record: DecisionRecord
  readonly requests: DecisionsActions
  readonly onEmpty: () => void
}) {
  const [ui, setUi] = useState<ItemUi>(IDLE_ITEM)
  return <DecisionItem item={record} label={`D${record.number}`} t={t} labels={labels} from="view" ui={ui}
    onUi={patch => { setUi(current => ({ ...current, ...patch })) }} requests={requests} onEmptyArchive={onEmpty} />
}

function DecisionList({ requests }: { readonly requests: DecisionsActions }) {
  const [items, setItems] = useState<Record<string, ItemUi>>({})
  return <div data-decisions-view="">{[decision(1), decision(2)].map(record => (
    <DecisionItem key={record.id} item={record} label={`D${record.number}`} t={t} labels={labels} from="view"
      ui={items[record.id] ?? IDLE_ITEM} onUi={patch => { setItems(current => ({ ...current, [record.id]: { ...IDLE_ITEM, ...current[record.id], ...patch } })) }}
      requests={requests} onEmptyArchive={() => {}} />
  ))}</div>
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

it('archives an open decision at once, removes it without a marker, and focuses the disclosure when it was last', async () => {
  const requests = actions()
  requests.archive = vi.fn(async () => ok(archivedDecision(1)))
  const onEmpty = vi.fn()
  render(<DecisionHarness record={decision(1)} requests={requests} onEmpty={onEmpty} />)
  const button = screen.getByRole('button', { name: 'Archive D1' })
  fireEvent.click(button)
  await vi.waitFor(() => { expect(document.querySelector('[data-decision="D1"]')).toBeNull() })
  expect(requests.archive).toHaveBeenCalledExactlyOnceWith({ itemId: itemId('dui_1') })
  expect(onEmpty).toHaveBeenCalledOnce()
})

it('keeps an open decision with the Host reason on either archive failure', async () => {
  vi.useFakeTimers()
  const requests = actions()
  requests.archive = vi.fn()
    .mockResolvedValueOnce(failed('The thread is archived.'))
    .mockRejectedValueOnce(new Error('offline'))
  render(<DecisionHarness record={decision(1)} requests={requests} onEmpty={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Archive D1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.failedWithCode', { label: 'D1', code: 'gateway/internal' })) })
  await vi.advanceTimersByTimeAsync(501)
  fireEvent.click(screen.getByRole('button', { name: 'Archive D1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.failed', { label: 'D1' })) })
  expect(document.querySelector('[data-decision="D1"]')).toBeTruthy()
  expect(requests.archive).toHaveBeenCalledTimes(2)
})

it('ignores a second quick archive click after a row moves and focuses the next heading', async () => {
  vi.useFakeTimers()
  const requests = actions()
  requests.archive = vi.fn(async () => ok(archivedDecision(1)))
  render(<DecisionList requests={requests} />)
  const first = screen.getByRole('button', { name: 'Archive D1' })
  vi.spyOn(first, 'getBoundingClientRect').mockReturnValue({
    left: 100, right: 120, top: 100, bottom: 120, x: 100, y: 100, width: 20, height: 20, toJSON: () => ({}),
  })
  fireEvent.click(first, { detail: 1, clientX: 110, clientY: 110 })
  await vi.advanceTimersByTimeAsync(100)
  fireEvent.click(screen.getByRole('button', { name: 'Archive D2' }), { detail: 1, clientX: 110, clientY: 110 })
  await vi.waitFor(() => { expect(requests.archive).toHaveBeenCalledOnce() })
  expect(document.querySelector('[data-decision="D1"]')).toBeNull()
  expect(document.activeElement?.textContent).toBe('D2. Decision 2')
  expect(screen.queryByRole('button', { name: 'Archive D2' })).not.toHaveProperty('disabled', true)
  await vi.advanceTimersByTimeAsync(SWALLOW_MS)
  fireEvent.click(screen.getByRole('button', { name: 'Archive D2' }), { detail: 1, clientX: 110, clientY: 110 })
  await vi.waitFor(() => { expect(requests.archive).toHaveBeenCalledTimes(2) })
})

it('uses the Q&A first line for the same action and keeps its failure line', async () => {
  const requests = actions()
  requests.archive = vi.fn(async () => ok({ ...qaFamily(1), archivedAt: '2026-12-02T10:00:00.000Z', archivedReason: 'user' as const }))
  const onEmpty = vi.fn()
  render(<QaFamily item={qaFamily(1, { entries: [
    { index: 0, question: 'First?', askedAt: '2026-11-28T10:00:00.000Z', askedIn: 'chat' },
    { index: 1, question: 'Second?', askedAt: '2026-11-28T11:00:00.000Z', askedIn: 'chat' },
  ] })} label="Q1" t={t} labels={labels} actions={requests} onEmptyArchive={onEmpty} />)
  expect(screen.getAllByRole('button', { name: 'Archive Q1' })).toHaveLength(1)
  expect(screen.getAllByRole('button', { name: 'Archive Q1.1' })).toHaveLength(1)
  expect(document.querySelector('[data-qa-entry="Q1.1"] [data-archive-control]')).toBeNull()
  expect(document.querySelector('[data-qa-entry="Q1.1"] [data-archive-entry-control]')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Archive Q1' }))
  await vi.waitFor(() => { expect(document.querySelector('[data-qa="Q1"]')).toBeNull() })
  expect(onEmpty).toHaveBeenCalledOnce()
  cleanup()
  const failing = actions()
  failing.archive = vi.fn().mockResolvedValueOnce(failed('Cannot archive Q1'))
  render(<QaFamily item={qaFamily(1)} label="Q1" t={t} labels={labels} actions={failing} onEmptyArchive={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Archive Q1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.failedWithCode', { label: 'Q1', code: 'gateway/internal' })) })
  expect(document.querySelector('[data-qa="Q1"]')).toBeTruthy()
})

it('omits controls on unsupported Hosts and held markers, and has distinct localized copy in all eight locales', () => {
  const archivedThread = pageBench()
  archivedThread.actions.archiveSupported = true
  render(<DecisionSummaryRow summary={summary(1)} archived {...completeFace(archivedThread)} />)
  expect(screen.queryByRole('button', { name: 'Archive D1' })).toBeNull()
  cleanup()
  render(<>
    <DecisionHarness record={decision(1)} requests={actions(false)} onEmpty={vi.fn()} />
    <DecisionHarness record={decision(2, { state: 'answered', answers: [answer()] })} requests={actions()} onEmpty={vi.fn()} />
  </>)
  expect(screen.queryByRole('button', { name: /Archive D/u })).toBeNull()
  for (const [locale, dictionary] of Object.entries(dictionaries)) {
    expect(dictionary['archive.action'].length).toBeGreaterThan(0)
    expect(dictionary['archive.action']).not.toBe('archive.action')
    expect(dictionary['archive.pageLabel']).not.toBe(dictionary['page.archivedSection'])
    expect(dictionary['archive.restore'].length).toBeGreaterThan(0)
    expect(locale).not.toBe('')
  }
})

it('puts Open in thread before Archive on a collapsed global decision, and archives from the expanded heading too', async () => {
  const b = pageBench()
  b.setBodies(SID, [decision(1)])
  b.actions.archiveSupported = true
  b.actions.archive = vi.fn(async () => ok(archivedDecision(1)))
  const face = completeFace(b)
  render(<DecisionSummaryRow summary={summary(1)} {...face} />)
  const buttons = screen.getAllByRole('button').map(button => button.textContent || button.getAttribute('aria-label'))
  expect(buttons.indexOf('Open in thread')).toBeLessThan(buttons.indexOf('Archive D1'))
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  expect(screen.getAllByRole('button', { name: 'Archive D1' })).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Archive D1' }))
  await vi.waitFor(() => { expect(document.querySelector('[data-page-item="dui_1"]')).toBeNull() })
  expect(b.actions.archive).toHaveBeenCalledExactlyOnceWith({ itemId: 'dui_1' })
})

it('removes a collapsed global decision directly after a successful archive', async () => {
  const b = pageBench()
  b.setBodies(SID, [decision(1)])
  b.actions.archiveSupported = true
  b.actions.archive = vi.fn(async () => ok(archivedDecision(1)))
  render(<DecisionSummaryRow summary={summary(1)} {...completeFace(b)} />)
  fireEvent.click(screen.getByRole('button', { name: 'Archive D1' }))
  await vi.waitFor(() => { expect(document.querySelector('[data-page-item="dui_1"]')).toBeNull() })
})

it('keeps a collapsed global decision and shows an archive error instead of removing it', async () => {
  const b = pageBench()
  b.setBodies(SID, [decision(1)])
  b.actions.archiveSupported = true
  b.actions.archive = vi.fn().mockResolvedValueOnce(failed('Archive refused')).mockRejectedValueOnce(new Error('offline'))
  render(<DecisionSummaryRow summary={summary(1)} {...completeFace(b)} />)
  fireEvent.click(screen.getByRole('button', { name: 'Archive D1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.failedWithCode', { label: 'D1', code: 'gateway/internal' })) })
  expect(document.querySelector('[data-page-item="dui_1"]')).toBeTruthy()
  cleanup()
  const second = pageBench()
  second.setBodies(SID, [decision(1)])
  second.actions.archiveSupported = true
  second.actions.archive = b.actions.archive
  render(<DecisionSummaryRow summary={summary(1)} {...completeFace(second)} />)
  fireEvent.click(screen.getByRole('button', { name: 'Archive D1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.failed', { label: 'D1' })) })
})

it('keeps a collapsed global decision and shows a non-Error rejection', async () => {
  const b = pageBench()
  b.actions.archiveSupported = true
  b.actions.archive = vi.fn().mockRejectedValueOnce('plain rejection')
  render(<DecisionSummaryRow summary={summary(1)} {...completeFace(b)} />)
  fireEvent.click(screen.getByRole('button', { name: 'Archive D1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.failed', { label: 'D1' })) })
  expect(document.querySelector('[data-page-item="dui_1"]')).toBeTruthy()
})

it('archives a global Q&A row collapsed and expanded, with Open in thread before the icon', async () => {
  const state: CatalogState = { status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, [summary(1, { kind: 'qa', state: 'live', label: 'Q1', title: 'Question?' } )]]]) }
  const b = pageBench(state)
  b.actions.archiveSupported = true
  b.actions.archive = vi.fn(async () => ok({ ...qaFamily(1), archivedAt: '2026-12-02T10:00:00.000Z', archivedReason: 'user' as const }))
  b.setBodies(SID, [qaFamily(1)])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  const controls = screen.getAllByRole('button').map(button => button.textContent || button.getAttribute('aria-label'))
  expect(controls.indexOf('Open in thread')).toBeLessThan(controls.indexOf('Archive Q1'))
  fireEvent.click(screen.getByRole('button', { name: 'Q1. Question 0?' }))
  expect(screen.getAllByRole('button', { name: 'Archive Q1' })).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Archive Q1' }))
  await vi.waitFor(() => { expect(document.querySelector('[data-page-item]')).toBeNull() })
  expect(b.actions.archive).toHaveBeenCalledExactlyOnceWith({ itemId: 'dui_qa_1' })
})

it('keeps a global Q&A row on archive failure and when the request throws', async () => {
  const state: CatalogState = { status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, [summary(1, { kind: 'qa', state: 'live', label: 'Q1', title: 'Question?' })]]]) }
  const b = pageBench(state)
  b.actions.archiveSupported = true
  b.actions.archive = vi.fn().mockResolvedValueOnce(failed('Cannot archive')).mockRejectedValueOnce(new Error('offline'))
  b.setBodies(SID, [qaFamily(1)])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  fireEvent.click(screen.getByRole('button', { name: 'Archive Q1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.failedWithCode', { label: 'Q1', code: 'gateway/internal' })) })
  expect(document.querySelector('[data-page-item]')).toBeTruthy()
  cleanup()
  b.setBodies(SID, [qaFamily(1)])
  b.actions.archive = vi.fn().mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce('plain failure')
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  fireEvent.click(screen.getByRole('button', { name: 'Archive Q1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.failed', { label: 'Q1' })) })
  cleanup()
  b.setBodies(SID, [qaFamily(1)])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  fireEvent.click(screen.getByRole('button', { name: 'Archive Q1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.failed', { label: 'Q1' })) })
})

it('keeps a Q&A family and shows both forms of archive request rejection', async () => {
  for (const rejection of [new Error('offline'), 'plain rejection']) {
    const requests = actions()
    requests.archive = vi.fn().mockRejectedValueOnce(rejection)
    render(<QaFamily item={qaFamily(1)} label="Q1" t={t} labels={labels} actions={requests} onEmptyArchive={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Archive Q1' }))
    await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.failed', { label: 'Q1' })) })
    expect(document.querySelector('[data-qa="Q1"]')).toBeTruthy()
    cleanup()
  }
})

function DetachedFocusHarness() {
  const focus = useArchiveFocus()
  return <button type="button" onClick={() => { focus.focusArchive() }}>Detached empty</button>
}

it('keeps focus in place when a disclosure has no containing root', () => {
  render(<DetachedFocusHarness />)
  fireEvent.click(screen.getByRole('button', { name: 'Detached empty' }))
  expect(document.activeElement?.textContent).toBe('Detached empty')
})

function FocusHarness({ withArchive }: { readonly withArchive: boolean }) {
  const focus = useArchiveFocus()
  return <section ref={focus.root}>
    <button type="button" onClick={() => { focus.focusArchive() }}>Empty</button>
    {withArchive && <button type="button" data-archive-disclosure="decision">Archived</button>}
  </section>
}

function ScopedFocusHarness() {
  const focus = useArchiveFocus(SID)
  return <section ref={focus.root}>
    <button type="button" onClick={() => { focus.focusArchive(OTHER) }}>Archive Report</button>
    <button type="button" data-archive-disclosure="decision" data-archive-scope={SID}>Manager archived</button>
    <button type="button" data-archive-disclosure="decision" data-archive-scope={OTHER}>Report archived</button>
  </section>
}

it('archives and restores a nested Report decision through its own same-view disclosure', async () => {
  const b = extensionBench({ ...EMPTY_WORKSPACES, sessionParents: { [OTHER]: SID } })
  b.preferences.set(SID, true)
  const runtime = {
    ...b.runtime,
    requests: {
      ...b.runtime.requests, archiveSupported: true,
      archive: vi.fn(async () => ok(archivedDecision(3, { sessionId: OTHER }))),
    },
  }
  b.catalog.set({ status: 'ready', threads: new Map(), itemsBySession: new Map([[OTHER, [summary(3, { sessionId: OTHER })]]]) })
  b.setBodies(OTHER, [decision(3, { sessionId: OTHER })])
  render(<ReportItems sessionId={SID} view="decisions" runtime={runtime} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Archive D3' }))
  await vi.waitFor(() => { expect(document.querySelector('[data-decision="D3"]')).toBeNull() })
  act(() => {
    b.catalog.set({ status: 'ready', threads: new Map(), itemsBySession: new Map() })
    b.setBodies(OTHER, [])
    b.archive.state.set(archiveState({ total: 1, status: 'ready', items: [archivedDecision(3, { sessionId: OTHER })] }))
  })
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  expect(b.archive.source.open).toHaveBeenCalledExactlyOnceWith({ kind: 'decision', sessionId: OTHER })
  act(() => { b.archive.state.set({ ...b.archive.state.getSnapshot(), nextCursor: 'next' }) })
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  expect(b.archive.source.close).toHaveBeenCalledExactlyOnceWith({ kind: 'decision', sessionId: OTHER })
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
  expect(b.archive.source.more).toHaveBeenCalledExactlyOnceWith({ kind: 'decision', sessionId: OTHER })
  b.archive.source.restore = vi.fn(async () => true)
  fireEvent.click(screen.getByRole('button', { name: 'Restore D3' }))
  expect(b.archive.source.restore).toHaveBeenCalledExactlyOnceWith({ kind: 'decision', sessionId: OTHER }, 'dui_3')
  act(() => {
    b.archive.state.set(archiveState({ total: 0, status: 'ready', items: [] }))
    b.catalog.set({ status: 'ready', threads: new Map(), itemsBySession: new Map([[OTHER, [summary(3, { sessionId: OTHER })]]]) })
    b.setBodies(OTHER, [decision(3, { sessionId: OTHER })])
  })
  expect(await screen.findByRole('heading', { level: 2, name: 'D3. Decision 3' })).toBeTruthy()
  await vi.waitFor(() => { expect(document.activeElement?.textContent).toBe('D3. Decision 3') })
})

it('focuses the disclosure when it appears and covers every live heading target', async () => {
  const view = render(<FocusHarness withArchive={false} />)
  fireEvent.click(screen.getByRole('button', { name: 'Empty' }))
  expect(document.activeElement?.textContent).not.toBe('Archived')
  view.rerender(<FocusHarness withArchive />)
  await vi.waitFor(() => { expect(document.activeElement?.textContent).toBe('Archived') })
  expect(focusRestoredHeading(itemId('missing'))).toBe(false)
  const lone = document.createElement('article')
  document.body.append(lone)
  expect(focusItemHeading(lone)).toBe(false)
  const live = document.createElement('article')
  live.dataset.itemId = 'dui_live'
  live.innerHTML = '<section data-qa-entry="Q1"><strong>Q1 (time).</strong></section>'
  document.body.append(live)
  expect(focusRestoredHeading('dui_live' as never)).toBe(true)
  expect(document.activeElement?.textContent).toBe('Q1 (time).')
  expect(focusRestoredHeading(itemId('missing'))).toBe(false)
})

it('focuses a restored global summary through its page-item id', () => {
  const row = document.createElement('article')
  row.dataset.pageItem = 'dui_global'
  row.innerHTML = '<details><summary>Q1. Global question</summary></details>'
  document.body.append(row)
  expect(focusRestoredHeading('dui_global' as never)).toBe(true)
  expect(document.activeElement?.textContent).toBe('Q1. Global question')
})

it('focuses the Report archive disclosure rather than the Manager disclosure', async () => {
  render(<ScopedFocusHarness />)
  fireEvent.click(screen.getByRole('button', { name: 'Archive Report' }))
  await vi.waitFor(() => { expect(document.activeElement?.textContent).toBe('Report archived') })
})
