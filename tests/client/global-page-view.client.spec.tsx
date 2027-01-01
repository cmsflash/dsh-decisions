// @vitest-environment jsdom
/** The global page, its item actions, Q&A search, archived section, and Include Reports extension. */
import { SWALLOW_MS } from '../../src/client/shared/swallowClicks.ts'
import { browserTimeZone } from '../../src/client/shared/timeZone.ts'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { formatTime } from '../../src/client/decisions/format.ts'
import { DecisionsPage } from '../../src/client/page/DecisionsPage.tsx'
import { revealRow } from '../../src/client/page/DecisionRows.tsx'
import { IncludeReports } from '../../src/client/page/IncludeReports.tsx'
import { ReportItems } from '../../src/client/page/ReportItems.tsx'
import type { CatalogState } from '../../src/client/contract.ts'
import { OTHER, SID, decision, summary } from './view-read-fixtures.client.ts'
import { answer, ANSWERED_AT, delivery, FAILED, ok } from './view-interactive-fixtures.client.ts'
import { EMPTY_CATALOG, EMPTY_WORKSPACES, NO_PARENTS_WORKSPACES, extensionBench, family, pageBench, sessionList } from './global-page-fixtures.client.tsx'
import { assertLocalImage, IMAGE_MARKDOWN } from './markdown-images.fixture.ts'
import { diagramCount, MERMAID_FENCE, startMermaidObserver } from './mermaid-observer.fixture.ts'

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function catalog(...entries: ReturnType<typeof summary>[]): CatalogState {
  const itemsBySession = new Map<SessionId, ReturnType<typeof summary>[]>()
  for (const entry of entries) itemsBySession.set(entry.sessionId, [...(itemsBySession.get(entry.sessionId) ?? []), entry])
  return { status: 'ready', threads: new Map(), itemsBySession }
}

const open = (sessionId = SID, number = 1, overrides: Parameters<typeof summary>[1] = {}) => summary(number, { sessionId, ...overrides })

it('computes the header, filters by move, preserves nesting, and answers and opens an item from the page', async () => {
  const state = catalog(open(SID, 1), open(OTHER, 2, { move: 'report', urgency: 'now' }))
  const b = pageBench(state, { ...EMPTY_WORKSPACES, sessionParents: { [OTHER]: SID } })
  b.setBodies(SID, [decision(1)])
  b.actions.answer.mockResolvedValue(ok({ outcome: 'recorded', answerId: 'dua_1' as never,
    item: decision(1, { state: 'answered', answers: [answer({ delivery: delivery('sent', { sentAt: ANSWERED_AT }) })] }) }))
  render(<DecisionsPage {...b.props} />)
  expect(screen.getByText('2 open in 2 threads; 1 waiting on a Report')).toBeTruthy()
  expect(screen.queryByText('Decision 2')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'All open' }))
  expect(screen.getByText('Decision 2')).toBeTruthy()
  expect(document.querySelectorAll('[data-page-item]')[1]?.parentElement?.style.getPropertyValue('--page-depth')).toBe('1')
  fireEvent.click(screen.getAllByRole('button', { name: 'Open in thread' })[0]!)
  expect(b.openItem).toHaveBeenCalledExactlyOnceWith(SID)
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  expect(screen.getByText('Context of 1.')).toBeTruthy()
  fireEvent.click(document.querySelector('[data-option="A"]')!)
  expect(b.actions.answer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ itemId: 'dui_1', option: 'A', from: 'page' }))
})

it('has no drop control on an expanded row: an item dropped in chat leaves the page at the next frame', () => {
  const b = pageBench(catalog(open(SID, 1), open(SID, 2)))
  b.setBodies(SID, [decision(1), decision(2)])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  expect(screen.queryByRole('button', { name: /Drop|More actions|restore/u })).toBeNull()
  act(() => {
    b.catalog.set(catalog(open(SID, 1, { state: 'dropped', move: 'none' }), open(SID, 2)))
    b.setBodies(SID, [decision(1, { state: 'dropped', updatedAt: '2026-11-28T13:00:00.000Z' }), decision(2)])
  })
  expect([...document.querySelectorAll('[data-page-item]')].map(row => row.getAttribute('data-page-item'))).toEqual(['dui_2'])
})


it('lists archived threads\' decisions and questions read-only, with no drop or restore button', () => {
  const state = catalog(open(), { ...open(SID, 2), kind: 'qa', state: 'live', label: 'Q2', title: 'Question 2' })
  const b = pageBench(state, { ...EMPTY_WORKSPACES, archivedSessionIds: [SID] })
  b.setBodies(SID, [decision(1)])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByText('Archived threads (1)'))
  expect(screen.getByText('Question 2')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  expect(screen.getAllByText('Restore the thread to answer.')).toHaveLength(2)
  expect(document.querySelector('[data-option]')).toBeNull()
  expect(screen.queryByRole('button', { name: /Drop|Restore/u })).toBeNull()
  expect(Object.keys(b.actions)).not.toEqual(expect.arrayContaining(['drop', 'restore']))
})


it('reports body errors and missing records in place and retries', () => {
  const b = pageBench(catalog(open()))
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  expect(screen.getByRole('status', { name: 'Loading decisions' })).toBeTruthy()
  act(() => { b.sourceOf(SID).set({ status: 'error', view: undefined }) })
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(b.refresh).toHaveBeenCalledExactlyOnceWith(SID)
  act(() => { b.setBodies(SID, [], 'error') })
  fireEvent.click(screen.getAllByRole('button', { name: 'Retry' })[0]!)
  expect(b.refresh).toHaveBeenCalledTimes(2)
  expect(screen.getByText('This item is no longer available.')).toBeTruthy()
})

it('searches whole Q&A bodies, renders dispatched and pending entries, and opens their family', () => {
  const first = { ...open(), kind: 'qa' as const, state: 'live' as const, label: 'Q1', title: 'Question 1', unseenAnswer: true }
  const second = { ...open(OTHER, 2), kind: 'qa' as const, state: 'live' as const, label: 'Q2', title: 'Question 2' }
  const archivedId = SessionId('archived-questions')
  const dropped = { ...open(SID, 3), kind: 'qa' as const, state: 'dropped' as const }
  const archived = { ...open(archivedId, 4), kind: 'qa' as const, state: 'live' as const, unseenAnswer: true }
  const b = pageBench(catalog(first, second, dropped, archived), { ...EMPTY_WORKSPACES, archivedSessionIds: [archivedId] })
  const firstFamily = family()
  b.setBodies(SID, [firstFamily])
  b.setBodies(OTHER, [family(OTHER, 2, 'ARM has sixty-four cores.')])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  expect(screen.getByText('Live questions: 2; threads: 2; with new answers: 1')).toBeTruthy()
  expect(screen.getAllByText('Q&A bodies from 2 threads in this batch.')).toHaveLength(1)
  fireEvent.click(screen.getAllByText(/Q1\. What is ISTIO\?/)[0]!)
  expect(screen.getAllByText('And on ARM?').length).toBeGreaterThan(0)
  expect(screen.getAllByText('Dispatched to "ARM report".').length).toBeGreaterThan(0)
  expect(screen.getAllByRole('button', { name: 'Open in thread' })[0] && true).toBe(true)
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search questions and answers' }), { target: { value: 'sixty-four' } })
  expect(screen.queryByText(/Q1\. What is ISTIO\?/)).toBeNull()
  expect(screen.getByText(/Q2\. What is ISTIO\?/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Open in thread' }))
  expect(b.openItem).toHaveBeenCalledExactlyOnceWith(OTHER)
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search questions and answers' }), { target: { value: 'not found' } })
  expect(screen.queryByText(/Q2\. What is ISTIO\?/)).toBeNull()
  expect(screen.getByText('Live questions: 2; threads: 2; with new answers: 1')).toBeTruthy()
  expect(firstFamily.entries[1]?.dispatchedTo).toBe('ARM report')
})

it('uses count labels at one and clears only the new-answer part when answers are opened', () => {
  const b = pageBench(catalog(open(SID, 1, { kind: 'qa', state: 'live', unseenAnswer: true })))
  b.setBodies(SID, [])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  expect(screen.getByText('Live questions: 1; threads: 1; with new answers: 1')).toBeTruthy()
  act(() => { b.catalog.set(catalog(open(SID, 1, { kind: 'qa', state: 'live' }))) })
  expect(screen.getByText('Live questions: 1; threads: 1; with new answers: 0')).toBeTruthy()
})

it('loads Q&A bodies twenty threads at a time and retries a failed body', () => {
  const ids = Array.from({ length: 41 }, (_, index) => SessionId(`thread-${index}`))
  const entries = ids.map((id, index) => ({ ...open(id, index + 1), kind: 'qa' as const, state: 'live' as const, label: `Q${index + 1}` }))
  const first = ids[0]
  if (first === undefined) throw new Error('first Q&A thread is missing')
  const b = pageBench(catalog(...entries))
  b.sessions.set(sessionList(ids))
  for (const id of ids.slice(0, 20)) b.setBodies(id, [])
  b.sourceOf(first).set({ status: 'error', view: undefined })
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  expect(screen.getByText('Q&A bodies from 20 threads in this batch.')).toBeTruthy()
  expect(screen.getByText('Load 20 more threads')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(b.refresh).toHaveBeenCalledExactlyOnceWith(first)
  fireEvent.click(screen.getByRole('button', { name: 'Load 20 more threads' }))
  expect(screen.getByText('Q&A bodies from 40 threads in this batch.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Load 1 more threads' }))
  expect(screen.getByText('Q&A bodies from 41 threads in this batch.')).toBeTruthy()
  expect(screen.getByText(`Loading Thread ${ids[40]}…`)).toBeTruthy()
})

it('shows page loading, stale and empty states', () => {
  const b = pageBench({ ...EMPTY_CATALOG, status: 'loading' }, NO_PARENTS_WORKSPACES)
  const view = render(<DecisionsPage {...b.props} />)
  expect(screen.getByRole('status', { name: 'Loading decisions' })).toBeTruthy()
  act(() => { b.catalog.set({ ...EMPTY_CATALOG, status: 'error' }) })
  expect(screen.getByText('The catalog is disconnected. These rows may be stale.')).toBeTruthy()
  expect(screen.getByText('No decisions are waiting on you.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'All open' }))
  expect(screen.getByText('No open decisions.')).toBeTruthy()
  act(() => { b.catalog.set(EMPTY_CATALOG) })
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  expect(screen.getByText('Live questions: 0; threads: 0; with new answers: 0')).toBeTruthy()
  expect(screen.getByText('No live Q&A.')).toBeTruthy()
  view.unmount()
})

it('includes Reports with one controlled switch and sends their answers from the page', async () => {
  const b = extensionBench({ ...EMPTY_WORKSPACES, sessionParents: { [OTHER]: SID } })
  b.catalog.set(catalog(open(OTHER, 3)))
  b.setBodies(OTHER, [decision(3, { sessionId: OTHER })])
  b.actions.answer.mockResolvedValue(ok({ outcome: 'recorded', answerId: 'dua_1' as never,
    item: decision(3, { sessionId: OTHER, state: 'answered', answers: [answer({ delivery: delivery('read', { readAt: ANSWERED_AT }) })] }) }))
  render(<><IncludeReports sessionId={SID} view="decisions" runtime={b.runtime} /><ReportItems sessionId={SID} view="decisions" runtime={b.runtime} /></>)
  expect(screen.queryByText('Decision 3')).toBeNull()
  fireEvent.click(screen.getByRole('switch', { name: 'Include Reports' }))
  expect(await screen.findByText('D3. Decision 3')).toBeTruthy()
  expect(screen.getByText('Report thread')).toBeTruthy()
  fireEvent.click(document.querySelector('[data-option="A"]')!)
  expect(b.actions.answer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ itemId: 'dui_3', from: 'page' }))
  await afterSend()
  fireEvent.click(screen.getByRole('switch', { name: 'Include Reports' }))
  expect(screen.queryByText('D3. Decision 3')).toBeNull()
  render(<ReportItems sessionId={SID} view="qa" runtime={b.runtime} />)
  expect(screen.queryByText('Reports')).toBeNull()
})

it('describes unavailable nesting and empty report groups, and hides the switch without Reports', () => {
  const unavailable = extensionBench(NO_PARENTS_WORKSPACES)
  unavailable.preferences.set(SID, true)
  render(<><IncludeReports sessionId={SID} view="decisions" runtime={unavailable.runtime} /><ReportItems sessionId={SID} view="decisions" runtime={unavailable.runtime} /></>)
  expect(screen.getAllByText('Thread nesting is not available in this composition.')).toHaveLength(2)
  const plain = extensionBench()
  render(<IncludeReports sessionId={SID} view="decisions" runtime={plain.runtime} />)
  expect(screen.queryByRole('switch')).toBeNull()
  render(<ReportItems sessionId={SID} view="decisions" runtime={plain.runtime} />)
  expect(screen.queryByText('No open decisions in nested Reports.')).toBeNull()
  const nested = extensionBench({ ...EMPTY_WORKSPACES, sessionParents: { [OTHER]: SID } })
  render(<><IncludeReports sessionId={SID} view="decisions" runtime={nested.runtime} /><ReportItems sessionId={SID} view="decisions" runtime={nested.runtime} /></>)
  fireEvent.click(screen.getByRole('switch', { name: 'Include Reports' }))
  expect(screen.getByText('No open decisions in nested Reports.')).toBeTruthy()
})

const sent = (number: number, sessionId = SID) => decision(number, {
  sessionId, state: 'answered', updatedAt: '2026-11-28T13:00:00.000Z', answers: [answer({ delivery: delivery('sent', { sentAt: ANSWERED_AT }) })],
})
/** Clicks are ignored for half a second after an answer is sent. */
const afterSend = (): Promise<void> => act(async () => { await new Promise((resolve) => { setTimeout(resolve, SWALLOW_MS + 20) }) })
const rows = (): (string | null)[] => [...document.querySelectorAll('[data-page-item]')].map(row => row.getAttribute('data-page-item'))

it('shrinks an item answered on the page to its marker in the same row, and cancels from the marker', async () => {
  const b = pageBench(catalog(open(SID, 1), open(SID, 2), open(SID, 3)))
  b.setBodies(SID, [decision(1), decision(2), decision(3)])
  b.actions.answer.mockResolvedValue(ok({ outcome: 'recorded', answerId: 'dua_1' as never, item: sent(2) }))
  render(<DecisionsPage {...b.props} />)
  const toggle = screen.getByRole('button', { name: 'D2. Decision 2' })
  expect(toggle.textContent).toBe('D2Decision 2')
  fireEvent.click(toggle)
  expect(toggle.textContent, 'the expanded item writes the title itself').toBe('D2')
  expect(screen.getAllByText('Decision 2', { exact: false }).map(node => node.tagName)).toEqual(['H2'])
  fireEvent.click(document.querySelector('[data-option="A"]')!)
  await screen.findByRole('button', { name: 'Retract the answer A to D2' })
  act(() => {
    b.catalog.set(catalog(open(SID, 1), open(SID, 2, { state: 'answered', move: 'none' }), open(SID, 3)))
    b.setBodies(SID, [decision(1), sent(2), decision(3)])
  })
  expect(rows()).toEqual(['dui_1', 'dui_2', 'dui_3'])
  const row = document.querySelector<HTMLElement>('[data-page-item="dui_2"]')!
  expect(row.textContent).toBe('D2 · A')
  expect(screen.queryByRole('button', { name: 'D2. Decision 2' })).toBeNull()
  const reopened = decision(2, { answers: [answer({ cancel: { at: ANSWERED_AT, kind: 'undone' } })], updatedAt: '2026-11-28T14:00:00.000Z' })
  b.actions.cancelAnswer.mockResolvedValue(ok({ outcome: 'undone', item: reopened }))
  await afterSend()
  fireEvent.click(screen.getByRole('button', { name: 'Retract the answer A to D2' }))
  expect(b.actions.cancelAnswer).toHaveBeenCalledExactlyOnceWith({ itemId: 'dui_2', answerId: 'dua_1' })
  act(() => {
    b.catalog.set(catalog(open(SID, 1), open(SID, 2), open(SID, 3)))
    b.setBodies(SID, [decision(1), reopened, decision(3)])
  })
  expect(rows()).toEqual(['dui_1', 'dui_2', 'dui_3'])
  expect(document.querySelector('[data-page-item="dui_2"] button')!.getAttribute('aria-expanded')).toBe('true')
  expect(document.querySelector('[data-page-item="dui_2"] [data-option="A"]')).toBeTruthy()
})

it('keeps an answered row on the page as its marker while the answer can be retracted, even before the body arrives', () => {
  const b = pageBench(catalog(open(SID, 1)))
  b.setBodies(SID, [decision(1)])
  render(<DecisionsPage {...b.props} />)
  act(() => {
    b.catalog.set(catalog(open(SID, 1, { state: 'answered', move: 'thread' })))
    b.setBodies(SID, [])
  })
  expect(document.querySelector('[data-page-item="dui_1"]')).not.toBeNull()
  act(() => { b.setBodies(SID, [decision(1, { state: 'answered', answers: [answer()] })]) })
  expect(document.querySelector<HTMLElement>('[data-page-item="dui_1"]')!.textContent).toBe('D1 · A')
})

it('removes a row on the page once the thread carried its answer out', () => {
  const done = decision(1, { state: 'answered', answers: [answer()], consequence: { status: 'done', text: 'posted on #7913', at: ANSWERED_AT } })
  const b = pageBench(catalog(open(SID, 1)))
  b.setBodies(SID, [decision(1)])
  render(<DecisionsPage {...b.props} />)
  act(() => {
    b.catalog.set(catalog(open(SID, 1, { state: 'answered', move: 'none' })))
    b.setBodies(SID, [done])
  })
  expect(document.querySelector('[data-page-item="dui_1"]')).toBeNull()
})


it('keeps a row under "Waiting on me" after a follow-up hands the move to the thread, and drops it from a fresh visit', () => {
  const b = pageBench(catalog(open(SID, 1), open(SID, 2)))
  const first = render(<DecisionsPage {...b.props} />)
  act(() => { b.catalog.set(catalog(open(SID, 1, { move: 'thread' }), open(SID, 2), open(SID, 3, { state: 'answered', move: 'none' }))) })
  expect(rows()).toEqual(['dui_1', 'dui_2'])
  expect(screen.getByRole('button', { name: 'D1. Decision 1' })).toBeTruthy()
  first.unmount()
  render(<DecisionsPage {...b.props} />)
  expect(rows()).toEqual(['dui_2'])
})

it('keeps a Report item answered under Include Reports as its marker, in place', async () => {
  const b = extensionBench({ ...EMPTY_WORKSPACES, sessionParents: { [OTHER]: SID } })
  b.preferences.set(SID, true)
  b.catalog.set(catalog(open(OTHER, 3), open(OTHER, 4)))
  b.setBodies(OTHER, [decision(3, { sessionId: OTHER }), decision(4, { sessionId: OTHER })])
  render(<ReportItems sessionId={SID} view="decisions" runtime={b.runtime} />)
  expect(await screen.findByText('D3. Decision 3')).toBeTruthy()
  act(() => {
    b.catalog.set(catalog(open(OTHER, 3, { state: 'answered', move: 'none' }), open(OTHER, 4)))
    b.setBodies(OTHER, [sent(3, OTHER), decision(4, { sessionId: OTHER })])
  })
  const items = [...document.querySelectorAll<HTMLElement>('[data-decision]')]
  expect(items.map(item => item.dataset.decision)).toEqual(['D3', 'D4'])
  expect(items[0]!.textContent).toBe('D3 · A')
})

it('says when an item without a date was imported instead of guessing its age', () => {
  const imported = { ...open(SID, 1), importedAt: '2026-11-20T18:00:00.000Z' }
  render(<DecisionsPage {...pageBench(catalog(imported, open(SID, 2))).props} />)
  const [first, second] = [...document.querySelectorAll('[data-page-item]')].map(row => row.textContent)
  expect(first).toContain(`Imported ${formatTime('2026-11-20T18:00:00.000Z')}`)
  expect(first).not.toMatch(/ open\b/)
  expect(second).toMatch(/\d+ [mhd] open/)
})

it('writes a relayed question\'s origin inside its label in the Q&A results, and no origin on a decision', () => {
  const links = { origin: { thread: 'Atlas rollout', label: 'D4' } }
  const b = pageBench(catalog(open(SID, 1), open(OTHER, 2)), { ...EMPTY_WORKSPACES, archivedSessionIds: [OTHER] })
  b.setBodies(SID, [decision(1, { links })])
  b.setBodies(OTHER, [decision(2, { sessionId: OTHER, links: { origin: { thread: 'Billing', label: 'D9' } } })])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  expect(document.querySelector('[data-decision="D1"] h2')!.textContent).toBe('D1. Decision 1')
  fireEvent.click(screen.getByText('Archived threads (1)'))
  fireEvent.click(screen.getByRole('button', { name: 'D2. Decision 2' }))
  expect(document.body.textContent).not.toMatch(/Atlas rollout D4|Billing D9/u)
  cleanup()
  const question = { ...open(), kind: 'qa' as const, state: 'live' as const, label: 'Q1', title: 'Question 1' }
  const q = pageBench(catalog(question))
  const relayed = family()
  q.setBodies(SID, [{ ...relayed, links: { origin: { thread: 'Atlas rollout', label: 'Q10' } },
    entries: [relayed.entries[0]!, { ...relayed.entries[1]!, origin: { thread: 'Billing', label: 'Q2' } }] }])
  render(<DecisionsPage {...q.props} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  expect(document.querySelector('[data-qa-entry]')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /^Q1\. What is ISTIO\?$/u }))
  expect([...document.querySelectorAll('[data-qa-entry] p:first-child > strong')].map(node => node.textContent)).toEqual([
    expect.stringMatching(/^Q1 \(.+; relayed from Atlas rollout Q10\)\.$/u), expect.stringMatching(/^Q1\.1 \(.+; relayed from Billing Q2\)\.$/u),
  ])
})

it('renders a local Markdown image in an expanded global decision and falls back on error', async () => {
  const b = pageBench(catalog(open()))
  b.setBodies(SID, [decision(1, { context: IMAGE_MARKDOWN })])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  await assertLocalImage(document.querySelector('[data-page-item]')!)
})

it('renders a local Markdown image in global Q&A results and falls back on error', async () => {
  const b = pageBench(catalog({ ...open(), kind: 'qa', state: 'live', label: 'Q1', title: 'Question 1' }))
  b.setBodies(SID, [family(SID, 1, IMAGE_MARKDOWN)])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  fireEvent.click(screen.getByRole('button', { name: /^Q1\. What is ISTIO\?$/u }))
  await assertLocalImage(document.querySelector('[data-qa-entry]')!)
})

it('renders Mermaid in an expanded global decision with the installed observer', async () => {
  await startMermaidObserver()
  const b = pageBench(catalog(open()))
  b.setBodies(SID, [decision(1, { context: MERMAID_FENCE })])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  await vi.waitFor(() => { expect(diagramCount(document.querySelector('[data-page-item]')!)).toBe(1) })
})

it('renders Mermaid in global Q&A results with the installed observer', async () => {
  const observer = await startMermaidObserver({ viewportGated: true })
  const b = pageBench(catalog({ ...open(), kind: 'qa', state: 'live', label: 'Q1', title: 'Question 1' }))
  b.setBodies(SID, [family(SID, 1, MERMAID_FENCE)])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  fireEvent.click(screen.getByRole('button', { name: /^Q1\. What is ISTIO\?$/u }))
  await observer.reveal(document.querySelector('[data-qa-entry]')!)
  await vi.waitFor(() => { expect(diagramCount(document.querySelector('[data-qa-entry]')!)).toBe(1) })
})

it('renders a Mermaid fence when a collapsed global row becomes visible', async () => {
  const observer = await startMermaidObserver({ viewportGated: true })
  const b = pageBench(catalog(open(SID, 1)))
  b.setBodies(SID, [decision(1, { context: MERMAID_FENCE })])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  b.actions.answer.mockResolvedValue(ok({ outcome: 'recorded', answerId: 'dua_1' as never, item: { ...sent(1), context: MERMAID_FENCE } }))
  fireEvent.click(document.querySelector('[data-option="A"]')!)
  await screen.findByRole('button', { name: 'Retract the answer A to D1' })
  act(() => {
    b.catalog.set(catalog(open(SID, 1, { state: 'answered', move: 'none' })))
    b.setBodies(SID, [{ ...sent(1), context: MERMAID_FENCE }])
  })
  expect(diagramCount(document)).toBe(0)
  const reopened = decision(1, { context: MERMAID_FENCE })
  b.actions.cancelAnswer.mockResolvedValue(ok({ outcome: 'undone', item: reopened }))
  await afterSend()
  fireEvent.click(screen.getByRole('button', { name: 'Retract the answer A to D1' }))
  act(() => {
    b.catalog.set(catalog(open(SID, 1)))
    b.setBodies(SID, [reopened])
  })
  const toggle = screen.getByRole('button', { name: 'D1. Decision 1' })
  if (toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle)
  const row = document.querySelector('[data-page-item]')!
  await observer.reveal(row)
  await vi.waitFor(() => { expect(diagramCount(row)).toBe(1) })
})

it('preserves the global Q&A search query across tab switches and page remounts', () => {
  const first = { ...open(), kind: 'qa' as const, state: 'live' as const, label: 'Q1', title: 'Question 1' }
  const b = pageBench(catalog(first))
  b.setBodies(SID, [family(SID, 1, 'ARM has sixty-four cores.')])
  const rendered = render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search questions and answers' }), { target: { value: 'sixty-four' } })
  fireEvent.click(screen.getByRole('tab', { name: 'Decisions' }))
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  expect(screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search questions and answers' }).value).toBe('sixty-four')
  rendered.unmount()
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  expect(screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search questions and answers' }).value).toBe('sixty-four')
})

it('pins the page heading, view switcher, and Q&A search in the fixed header while leaving decision filters in the scroller', () => {
  const b = pageBench(catalog(open(SID, 1), { ...open(SID, 2), kind: 'qa', state: 'live', label: 'Q2', title: 'Question 2' }))
  b.setBodies(SID, [decision(1), family(SID, 2)])
  render(<DecisionsPage {...b.props} />)
  const page = document.querySelector<HTMLElement>('[data-decisions-page]')!
  const header = page.querySelector<HTMLElement>('[data-page-header]')!
  const scroller = header.nextElementSibling as HTMLElement
  expect(header.contains(screen.getByRole('heading', { name: 'Decisions' }))).toBe(true)
  expect(header.contains(screen.getByText('1 open in 1 threads; 0 waiting on a Report'))).toBe(true)
  expect(header.contains(screen.getByRole('tab', { name: 'Q&A' }))).toBe(true)
  expect(header.contains(screen.getByRole('group', { name: 'Decision filter' }))).toBe(false)
  expect(scroller.contains(screen.getByRole('group', { name: 'Decision filter' }))).toBe(true)
  scroller.scrollTop = 240
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  expect(scroller.scrollTop).toBe(0)
  expect(header.contains(screen.getByRole('searchbox', { name: 'Search questions and answers' }))).toBe(true)
  expect(scroller.contains(screen.getByText('Live questions: 1; threads: 1; with new answers: 0'))).toBe(true)
})

it('revealRow brings a row back into view across scroller bounds and respects scroll-margin-top', () => {
  const lone = document.createElement('article')
  document.body.append(lone)
  revealRow(lone)
  lone.remove()

  const scroller = document.createElement('div')
  scroller.style.overflowY = 'auto'
  const inner = document.createElement('div')
  const row = document.createElement('article')
  inner.append(row)
  scroller.append(inner)
  document.body.append(scroller)
  let scrollTop = 1000
  Object.defineProperty(scroller, 'scrollTop', { configurable: true, get: () => scrollTop, set: (value: number) => { scrollTop = value } })
  vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue({ top: 100, bottom: 600 } as DOMRect)
  let box = { top: -300, bottom: -276 }
  vi.spyOn(row, 'getBoundingClientRect').mockImplementation(() => box as DOMRect)

  // Without scroll-margin-top, jumps to scroller top (100).
  revealRow(row)
  expect(scrollTop).toBe(600)

  // With scroll-margin-top: 16px, jumps to scroller top + 16 (116).
  scrollTop = 1000
  row.style.scrollMarginTop = '16px'
  revealRow(row)
  expect(scrollTop).toBe(584)

  // Already inside the viewport: does not scroll.
  scrollTop = 584
  box = { top: 200, bottom: 224 }
  revealRow(row)
  expect(scrollTop).toBe(584)

  // With alignTop, aligns to the top edge even when already inside the viewport.
  revealRow(row, true)
  expect(scrollTop).toBe(584 + (200 - 116))

  // Below the viewport bottom: jumps so row top aligns with scroller top + margin.
  scrollTop = 584
  box = { top: 590, bottom: 620 }
  revealRow(row)
  expect(scrollTop).toBe(584 + (590 - 116))

  // Also matches overflow-y: scroll.
  scroller.style.overflowY = 'scroll'
  scrollTop = 1000
  box = { top: -100, bottom: -76 }
  revealRow(row)
  expect(scrollTop).toBe(1000 + (-100 - 116))
  scroller.remove()
})

it('jumps back to the collapsed decision on the global page after resolving by option or text, across frame orders, without jumping on failed or remote answers', async () => {
  const b = pageBench(catalog(open(SID, 1), open(SID, 2), open(SID, 3), open(SID, 4), open(SID, 5)))
  b.setBodies(SID, [decision(1), decision(2), decision(3), decision(4), decision(5)])
  render(<DecisionsPage {...b.props} />)
  const scroller = document.querySelector<HTMLElement>('[data-decisions-page] > div')!
  scroller.style.overflowY = 'auto'
  let scrollTop = 1200
  Object.defineProperty(scroller, 'scrollTop', { configurable: true, get: () => scrollTop, set: (value: number) => { scrollTop = value } })
  vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 600 } as DOMRect)
  const itemTops: Record<string, number> = { dui_1: 200, dui_2: 400, dui_3: 600, dui_4: 800, dui_5: 1000 }
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this === scroller) return { top: 0, bottom: 600 } as DOMRect
    const id = this.getAttribute('data-page-item')
    if (id !== null && id in itemTops) {
      const top = itemTops[id]! - scrollTop
      return { top, bottom: top + 24 } as DOMRect
    }
    return { top: 0, bottom: 0 } as DOMRect
  })

  // 1. Option click when actions.answer resolves before catalog updates.
  b.actions.answer.mockResolvedValueOnce(ok({ outcome: 'recorded', answerId: 'dua_1' as never, item: sent(1) }))
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  scrollTop = 1200
  fireEvent.click(document.querySelector('[data-page-item="dui_1"] [data-option="A"]')!)
  await screen.findByRole('button', { name: 'Retract the answer A to D1' })
  expect(scrollTop).toBe(200)

  // 2. Option click when catalog marks settled BEFORE bodies updates (AnsweredDecisionRow mounts first).
  let resolveAnswer!: (value: ReturnType<typeof ok<{ outcome: 'recorded'; answerId: never; item: ReturnType<typeof sent> }>>) => void
  b.actions.answer.mockImplementationOnce(() => new Promise((resolve) => { resolveAnswer = resolve }))
  fireEvent.click(screen.getByRole('button', { name: 'D2. Decision 2' }))
  scrollTop = 1400
  fireEvent.click(document.querySelector('[data-page-item="dui_2"] [data-option="A"]')!)
  act(() => {
    b.catalog.set(catalog(
      open(SID, 1, { state: 'answered', move: 'none' }),
      open(SID, 2, { state: 'answered', move: 'none' }),
      open(SID, 3), open(SID, 4), open(SID, 5),
    ))
  })
  expect(scrollTop, 'waits until the body actually collapses to the marker').toBe(1400)
  act(() => { b.setBodies(SID, [sent(1), sent(2), decision(3), decision(4), decision(5)]) })
  expect(scrollTop).toBe(400)
  await act(async () => {
    resolveAnswer(ok({ outcome: 'recorded', answerId: 'dua_2' as never, item: sent(2) }))
  })

  // 3. Failed option and text answers cancel reveal so a later background answer does not jump.
  b.actions.answer.mockResolvedValueOnce(FAILED)
  fireEvent.click(screen.getByRole('button', { name: 'D3. Decision 3' }))
  scrollTop = 1500
  fireEvent.click(document.querySelector('[data-page-item="dui_3"] [data-option="A"]')!)
  await screen.findByRole('alert')
  await afterSend()
  b.actions.answer.mockResolvedValueOnce(FAILED)
  const box3 = document.querySelector<HTMLTextAreaElement>('[data-page-item="dui_3"] textarea[placeholder="Say something else…"]')!
  fireEvent.change(box3, { target: { value: 'Try custom' } })
  fireEvent.submit(box3.form!)
  await vi.waitFor(() => { expect(box3.readOnly).toBe(false) })
  // A subsequent background answer does NOT jump because both failed attempts cancelled reveal.
  act(() => {
    b.catalog.set(catalog(
      open(SID, 1, { state: 'answered', move: 'none' }),
      open(SID, 2, { state: 'answered', move: 'none' }),
      open(SID, 3, { state: 'answered', move: 'none' }),
      open(SID, 4), open(SID, 5),
    ))
    b.setBodies(SID, [sent(1), sent(2), sent(3), decision(4), decision(5)])
  })
  expect(scrollTop).toBe(1500)

  // 4. Successful text answer jumps back to D4.
  b.actions.answer.mockResolvedValueOnce(ok({ outcome: 'recorded', answerId: 'dua_4' as never, item: sent(4) }))
  fireEvent.click(screen.getByRole('button', { name: 'D4. Decision 4' }))
  scrollTop = 1800
  const box4 = document.querySelector<HTMLTextAreaElement>('[data-page-item="dui_4"] textarea[placeholder="Say something else…"]')!
  fireEvent.change(box4, { target: { value: 'Ship it' } })
  fireEvent.submit(box4.form!)
  await screen.findByRole('button', { name: 'Retract the answer A to D4' })
  expect(scrollTop).toBe(800)

  // 5. Answering a decision whose top is already in view leaves scrollTop untouched.
  b.actions.answer.mockResolvedValueOnce(ok({ outcome: 'recorded', answerId: 'dua_5' as never, item: sent(5) }))
  fireEvent.click(screen.getByRole('button', { name: 'D5. Decision 5' }))
  scrollTop = 900
  fireEvent.click(document.querySelector('[data-page-item="dui_5"] [data-option="A"]')!)
  await screen.findByRole('button', { name: 'Retract the answer A to D5' })
  expect(scrollTop).toBe(900)
})

it('sends a follow-up from an expanded global Q&A row, renders it immediately, and surfaces failures while keeping the draft', async () => {
  const first = { ...open(), kind: 'qa' as const, state: 'live' as const, label: 'Q1', title: 'What is ISTIO?' }
  const b = pageBench(catalog(first))
  const base = family()
  const updated = {
    ...base,
    updatedAt: '2026-11-28T13:00:00.000Z',
    entries: [...base.entries, { index: 2, question: 'What about latency?', askedAt: '2026-11-28T13:00:00.000Z', askedIn: 'page' as const }],
  }
  b.setBodies(SID, [base])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  expect(screen.queryByRole('textbox', { name: 'Follow up on Q1…' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /^Q1\. What is ISTIO\?$/u }))
  const input = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Follow up on Q1…' })

  b.actions.followUp.mockResolvedValueOnce(ok({ outcome: 'archived', item: base }))
  fireEvent.change(input, { target: { value: '  What about latency?  ' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect((await screen.findByRole('alert')).textContent).toBe('This thread is archived. Restore it to ask a question.')
  expect(input.value).toBe('  What about latency?  ')

  b.actions.followUp.mockResolvedValueOnce(ok({ outcome: 'recorded', label: 'Q1.2', item: updated }))
  fireEvent.keyDown(input, { key: 'Enter' })
  await vi.waitFor(() => {
    expect(b.actions.followUp).toHaveBeenLastCalledWith({
      itemId: base.id, text: 'What about latency?', from: 'page', clientTimeZone: browserTimeZone(),
    })
  })
  await vi.waitFor(() => { expect(input.value).toBe('') })
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByText(/What about latency\?/u)).toBeTruthy()
})
