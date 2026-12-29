// @vitest-environment jsdom
/** Edge and failure paths of global-page bodies and extension controls. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DecisionsPage } from '../../src/client/page/DecisionsPage.tsx'
import { IncludeReports } from '../../src/client/page/IncludeReports.tsx'
import { ReportItems } from '../../src/client/page/ReportItems.tsx'
import type { CatalogState } from '../../src/client/contract.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { OTHER, SID, decision, summary } from './view-read-fixtures.client.ts'
import { EMPTY_CATALOG, NO_PARENTS_WORKSPACES, extensionBench, family, pageBench } from './global-page-fixtures.client.tsx'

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

it('delegates a local Markdown link of an expanded item to the opener', () => {
  const b = pageBench(catalog(summary(1)))
  b.setBodies(SID, [decision(1, { context: 'Read [notes](notes.md).' })])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  fireEvent.click(screen.getByRole('button', { name: 'notes' }))
  expect(b.openFile).toHaveBeenCalledWith(SID, 'notes.md', undefined)
})


it('shows an archived thread\'s decision as its text alone, with no control', () => {
  const context = Array.from({ length: 20 }, (_, index) => `line ${index}`).join('\n\n')
  const b = pageBench(catalog(summary(1)), { ...NO_PARENTS_WORKSPACES, archivedSessionIds: [SID] })
  const asked = { askedAt: '2026-11-28T11:00:00.000Z', askedIn: 'chat' as const }
  b.setBodies(SID, [decision(1, { context, followUps: [{ index: 1, question: 'Answered?', answer: 'Yes.', ...asked }, { index: 2, question: 'Open?', ...asked }] })])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByText('Archived threads (1)'))
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  expect(screen.getByText('line 19')).toBeTruthy()
  expect(document.querySelector('[data-decision], [data-option], textarea'), 'read-only: the item\'s text alone').toBeNull()
  expect([...document.querySelectorAll('p')].map(paragraph => paragraph.textContent).filter(text => /^(Q|A)[ .]/u.test(text)))
    .toEqual([expect.stringMatching(/Answered\?$/u), 'A. Yes.', expect.stringMatching(/Open\?$/u)])
  expect(screen.getByText('Restore the thread to answer.')).toBeTruthy()
  expect(screen.queryByRole('button', { name: /Drop|Restore/u })).toBeNull()
})


it('keeps an archived thread\'s follow-up with images in place between its question and answer', () => {
  const b = pageBench(catalog(summary(1)), { ...NO_PARENTS_WORKSPACES, archivedSessionIds: [SID] })
  const asked = { askedAt: '2026-11-28T11:00:00.000Z', askedIn: 'chat' as const }
  const image = { attachmentId: `sha256:${'a'.repeat(64)}`, mediaType: 'image/png', bytes: 1, width: 1, height: 1 } as never
  b.setBodies(SID, [decision(1, { followUps: [{ index: 1, question: 'Answered?', answer: 'Yes.', images: [image], ...asked }, { index: 2, question: 'Open?', ...asked }] })])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByText('Archived threads (1)'))
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  expect([...document.querySelectorAll('p')].map(paragraph => paragraph.textContent).filter(text => /^(Q|A)[ .]/u.test(text)))
    .toEqual([expect.stringMatching(/Answered\?$/u), 'A. Yes.', expect.stringMatching(/Open\?$/u)])
})

it('handles Q&A pending bodies, default letters, empty families and local links', () => {
  const pending: ReturnType<typeof family> = { ...family(SID, 3), entries: [
    { index: 0, question: 'Pending answer?', askedAt: '2026-11-28T11:00:00.000Z', askedIn: 'chat' },
    { index: 1, question: 'Long answer?', askedAt: '2026-11-28T11:00:00.000Z', askedIn: 'chat', answer: `${Array.from({ length: 20 }, (_, index) => `line ${index}`).join('\n\n')}\n\n[notes](notes.md)` },
  ] }
  const { about: _about, ...emptyBase } = family(SID, 1)
  const empty: typeof pending = { ...emptyBase, entries: [] }
  const about: typeof pending = { ...family(SID, 2), entries: [], about: 'Investigation' }
  const first = { ...summary(1), kind: 'qa' as const, state: 'live' as const, label: 'Q1' }
  const second = { ...summary(2), kind: 'qa' as const, state: 'live' as const, label: 'Q2' }
  const third = { ...summary(3), kind: 'qa' as const, state: 'live' as const, label: 'Q3' }
  const b = pageBench(catalog(first, second, third))
  b.sourceOf(SID).set({ status: 'ready', view: { thread: null, items: [empty, about, pending] } })
  render(<DecisionsPage {...b.props} openFile={undefined} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  expect(screen.getByText('Q1. Q1')).toBeTruthy()
  expect(screen.getByText('Q2. Investigation')).toBeTruthy()
  fireEvent.click(screen.getByText('Q3. Pending answer?'))
  expect([...document.querySelectorAll('[data-qa-entry="0"] p')].map(paragraph => paragraph.textContent), 'no answer line yet')
    .toEqual([expect.stringMatching(/^Q3 \(.+\)\. Pending answer\?$/u)])
  expect(screen.getByText('line 19')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'notes' })).toBeNull()
  expect(screen.getByText('notes')).toBeTruthy()
  expect(b.openFile).not.toHaveBeenCalled()
})

it('opens Q&A local links when a file opener exists', () => {
  const item = { ...summary(1), kind: 'qa' as const, state: 'live' as const, label: 'Q1' }
  const b = pageBench(catalog(item))
  b.setBodies(SID, [{ ...family(), entries: [{ index: 0, question: 'Read?', askedAt: '2026-11-28T11:00:00.000Z', askedIn: 'chat', answer: '[notes](notes.md)' }] }])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  fireEvent.click(screen.getByText('Q1. Read?'))
  fireEvent.click(screen.getByRole('button', { name: 'notes' }))
  expect(b.openFile).toHaveBeenCalledWith(SID, 'notes.md', undefined)
})

it('uses the empty body state when a keyed source is absent', () => {
  const b = pageBench(catalog(summary(1), { ...summary(2), kind: 'qa', state: 'live', label: 'Q2' }))
  b.sourceOf(SID).set(undefined as never)
  render(<DecisionsPage {...b.props} openFile={undefined} />)
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  expect(screen.getAllByRole('status', { name: 'Loading decisions' }).length).toBeGreaterThan(0)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  expect(screen.getByText('Loading Manager thread…')).toBeTruthy()
})

it('returns nothing for controls outside the Decisions view or without their runtime', () => {
  const b = extensionBench()
  const { container } = render(<>
    <IncludeReports sessionId={SID} view="qa" runtime={b.runtime} />
    <IncludeReports sessionId={SID} view="decisions" />
    <ReportItems sessionId={SID} view="qa" runtime={b.runtime} />
    <ReportItems sessionId={SID} view="decisions" />
  </>)
  expect(container.textContent).toBe('')
  expect(EMPTY_CATALOG.status).toBe('ready')
  expect(OTHER).not.toBe(SID)
})
