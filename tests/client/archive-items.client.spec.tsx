// @vitest-environment jsdom
/** The archive disclosure and its read-only records. */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ArchivedItems, type ArchivedItemsProps } from '../../src/client/archive/ArchivedItems.tsx'
import type { ArchiveListState, ArchiveScope } from '../../src/client/contract.ts'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots/client'
import { formatTime } from '../../src/client/decisions/format.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { focusRestoredHeading } from '../../src/client/shared/archive-focus.ts'
import { archivedDecision, archivedQa, archiveState } from './archive-fixtures.client.ts'
import { answer } from './view-interactive-fixtures.client.ts'
import { followUp, OTHER, SID } from './view-read-fixtures.client.ts'
import { archiveFailureMessage } from '../../src/client/shared/archive-failure.ts'

const t = makeTranslate(dictionaries.en)
const scope: ArchiveScope = { kind: 'decision', sessionId: SID }

const noArchiveSnapshot: SnapshotSelectorHook<ArchiveListState | undefined> = <S,>(_selector: (state: ArchiveListState | undefined) => S): S => undefined as S

function bench(initial: ArchiveListState, options: { readonly live?: boolean; readonly page?: boolean; readonly withoutOpeners?: boolean; readonly missingSource?: boolean; readonly focusRestored?: ArchivedItemsProps['focusRestored'] } = {}) {
  const state = createSnapshotStore(initial)
  const open = vi.fn()
  const close = vi.fn()
  const more = vi.fn()
  const restore = vi.fn()
  const openItem = options.withoutOpeners === true ? undefined : vi.fn()
  const openFile = options.withoutOpeners === true ? undefined : vi.fn()
  const openExternalLink = vi.fn()
  const groups: ArchivedItemsProps['groups'] = items => {
    const byThread = new Map(items.map(item => [item.sessionId, item]))
    return [...byThread.values()].map((item, depth) => ({ sessionId: item.sessionId, title: `Thread ${item.sessionId}`, depth, items: [item] }))
  }
  const props: ArchivedItemsProps = {
    scope, useArchive: options.missingSource === true ? noArchiveSnapshot : bindSnapshotSelector(state),
    open, close, more, restore, focusRestored: options.focusRestored, t, letterFor: sessionId => sessionId === OTHER ? 'P' : 'D',
    ...(options.page === true ? { groups } : {}),
    openItem, openFile, openExternalLink,
  }
  const view = render(<>
    <ArchivedItems {...props} />
    {options.live === true && <article data-item-id="dui_1"><h2>D1. Restored heading</h2></article>}
  </>)
  return { view, state, open, close, more, restore, openItem, openFile, openExternalLink }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('is absent when unsupported or empty, closed by default, and loads only after opening', () => {
  const unsupported = bench(archiveState({ total: 1, supported: false }))
  expect(unsupported.view.container.textContent).toBe('')
  expect(unsupported.open).not.toHaveBeenCalled()
  cleanup()
  const empty = bench(archiveState())
  expect(empty.view.container.textContent).toBe('')
  cleanup()
  const exhausted = bench(archiveState({ total: 1, status: 'ready' }))
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  expect(exhausted.view.container.textContent).toBe('')
  exhausted.view.unmount()
  expect(exhausted.close).toHaveBeenCalledOnce()
  cleanup()
  const b = bench(archiveState({ total: 2, status: 'loading' }))
  const disclosure = screen.getByRole('button', { name: 'Archived (2)' })
  expect(disclosure.getAttribute('aria-expanded')).toBe('false')
  expect(b.open).not.toHaveBeenCalled()
  fireEvent.click(disclosure)
  expect(b.open).toHaveBeenCalledOnce()
  expect(disclosure.getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByRole('status', { name: 'Loading archived items…' }).children).toHaveLength(2)
  fireEvent.click(disclosure)
  expect(b.close).toHaveBeenCalledOnce()
  fireEvent.click(disclosure)
  expect(b.open).toHaveBeenCalledTimes(2)
  b.view.unmount()
  expect(b.close).toHaveBeenCalledTimes(2)
})

it('stays absent before a keyed archive snapshot exists', () => {
  const b = bench(archiveState({ total: 1 }), { missingSource: true })
  expect(b.view.container.textContent).toBe('')
  expect(b.open).not.toHaveBeenCalled()
})

it('maps archive failures to their localized session, refusal, archive and read messages', () => {
  expect(archiveFailureMessage(t, 'session/not-found', 'D1', 'load')).toBe(t('archive.sessionMissing'))
  expect(archiveFailureMessage(t, 'gateway/bad-request', 'D1', 'load')).toBe(t('archive.loadError'))
  expect(archiveFailureMessage(t, 'DECISIONS_ARCHIVED', 'D1', 'archive')).toBe(t('archive.refused'))
  expect(archiveFailureMessage(t, 'gateway/internal', 'Q30', 'archive')).toBe('Could not archive Q30 (gateway/internal). Try again.')
  expect(archiveFailureMessage(t, 'gateway/internal: private detail', 'Q30', 'archive')).toBe('Could not archive Q30. Try again.')
  expect(archiveFailureMessage(t, undefined, 'D1', 'archive')).toBe(t('archive.failed', { label: 'D1' }))
  expect(archiveFailureMessage(t, undefined, 'D1', 'restore')).toBe(t('archive.loadError'))
})

it('renders a done decision as the same read-only document with its carried-out answer and no second action', () => {
  const record = archivedDecision(1, {
    context: 'Read [the plan](plan.md).',
    comment: { author: 'Reviewer', date: 'Dec 1', url: 'https://example.com/review', text: 'Choose carefully.' },
    state: 'answered', answers: [answer()], consequence: { status: 'done', text: 'Published', at: '2026-12-02T09:00:00.000Z' },
    followUps: [followUp(1, { answer: 'Two hours.', answeredAt: '2026-12-02T09:00:00.000Z' }), followUp(2)],
    archivedReason: 'done',
  })
  bench(archiveState({ total: 1, status: 'ready', items: [record] }))
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  const row = document.querySelector<HTMLElement>('[data-archive-item="dui_1"]')!
  expect(within(row).getByRole('button', { name: 'Restore D1' })).toBeTruthy()
  expect(row.textContent).toContain(`Done ${formatTime(record.archivedAt)}`)
  expect(row.querySelector('h2')).toBeNull()
  fireEvent.click(within(row).getByRole('button', { name: 'D1. Decision 1' }))
  expect(within(row).getByRole('heading', { level: 2, name: 'D1. Decision 1' })).toBeTruthy()
  expect(row.textContent).toContain('Context. Read the plan.')
  expect(row.textContent).toContain('Options.')
  expect(row.textContent).toContain('Follow-ups.')
  expect(row.textContent).toContain('D1 · A · Published')
  expect(row.querySelector('[data-option], textarea, [data-marker]')).toBeNull()
  expect(within(row).queryByRole('button', { name: 'Archive D1' })).toBeNull()
  fireEvent.click(within(row).getByRole('button', { name: 'the plan' }))
  // The local link adapter is exercised by the global group case below.
  fireEvent.click(within(row).getByRole('button', { name: 'D1. Decision 1' }))
  expect(row.querySelector('h2')).toBeNull()
})

it('splits a done decision around the follow-ups that carry images, and keeps their order and answers', () => {
  const image = { attachmentId: `sha256:${'a'.repeat(64)}`, mediaType: 'image/png', bytes: 1, width: 1, height: 1 } as never
  const record = archivedDecision(1, {
    state: 'answered', answers: [answer()],
    followUps: [followUp(1, { answer: 'Two hours.', answeredAt: '2026-12-02T09:00:00.000Z', images: [image], answerImages: [image] }), followUp(2)],
    archivedReason: 'done',
  })
  bench(archiveState({ total: 1, status: 'ready', items: [record] }))
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  const row = document.querySelector<HTMLElement>('[data-archive-item="dui_1"]')!
  fireEvent.click(within(row).getByRole('button', { name: 'D1. Decision 1' }))
  const text = [...row.querySelectorAll('p')].map(paragraph => paragraph.textContent)
  expect(text.findIndex(line => line?.startsWith('A. Two hours.'))).toBeGreaterThan(text.findIndex(line => line === 'Follow-ups.'))
  expect(text.at(-1)).toMatch(/^Recommendation\./u)
})

it.each(['closed', 'dropped', 'user'] as const)('writes the short %s archive reason in the configured time format', archivedReason => {
  const record = archivedDecision(2, { archivedReason })
  bench(archiveState({ total: 1, status: 'ready', items: [record] }))
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  const text = archivedReason === 'closed' ? 'Closed' : archivedReason === 'dropped' ? 'Dropped' : 'Archived'
  expect(document.querySelector('[data-archive-item="dui_2"]')?.textContent).toContain(`${text} ${formatTime(record.archivedAt)}`)
})

it('renders Q&A questions and answers read-only, with about and label title fallbacks', () => {
  const record = archivedQa(3, {
    entries: [
      { index: 0, question: 'Why ARM?', askedAt: '2026-11-28T10:00:00.000Z', askedIn: 'chat', answer: 'Sixty-four cores.', answeredAt: '2026-11-28T11:00:00.000Z' },
      { index: 1, question: 'And AMD?', askedAt: '2026-11-28T12:00:00.000Z', askedIn: 'chat' },
    ],
  })
  bench(archiveState({ total: 1, status: 'ready', items: [record] }))
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  fireEvent.click(screen.getByRole('button', { name: 'D3. Why ARM?' }))
  expect(screen.getByText('Sixty-four cores.', { exact: false })).toBeTruthy()
  expect(document.querySelector('textarea')).toBeNull()
  cleanup()
  const about = archivedQa(4, { entries: [], about: 'Investigation' })
  bench(archiveState({ total: 1, status: 'ready', items: [about] }))
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  expect(screen.getByRole('button', { name: 'D4. Investigation' })).toBeTruthy()
  cleanup()
  const bare = archivedQa(5, { entries: [] })
  bench(archiveState({ total: 1, status: 'ready', items: [bare] }))
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  expect(screen.getByRole('button', { name: 'D5. D5' })).toBeTruthy()
})

it('retries initial and next-page loads, paginates, and hides an exhausted list after the last restore', () => {
  const b = bench(archiveState({ total: 1, status: 'error', items: [], loadError: 'Cannot list', errorPage: 'first' }))
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  expect(screen.getByRole('alert').textContent).toContain(t('archive.loadError'))
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(b.open).toHaveBeenCalledTimes(2)
  act(() => { b.state.set(archiveState({ total: 1, status: 'ready', items: [archivedDecision(1)], nextCursor: 'next', loadError: 'Next failed', errorPage: 'next' })) })
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(b.more).toHaveBeenCalledOnce()
  act(() => { b.state.set(archiveState({ total: 1, status: 'ready', items: [archivedDecision(1)], nextCursor: 'next', loadingMore: true })) })
  expect(screen.getByRole('button', { name: 'Show more' })).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
  expect(b.more).toHaveBeenCalledOnce()
  act(() => { b.state.set(archiveState({ total: 1, status: 'loading', items: [archivedDecision(1)] })) })
  expect(screen.getAllByRole('status').some(node => node.textContent === 'Loading archived items…')).toBe(true)
  act(() => { b.state.set(archiveState({ total: 0, status: 'ready', items: [] })) })
  expect(screen.queryByRole('button', { name: 'Archived (1)' })).toBeNull()
  cleanup()
  bench(archiveState({ total: 2, status: 'ready', items: [], nextCursor: 'next' }))
  fireEvent.click(screen.getByRole('button', { name: 'Archived (2)' }))
  expect(screen.getByRole('button', { name: 'Show more' })).toBeTruthy()
})

it('keeps the row with its restore error and disables a restore already in flight', async () => {
  const record = archivedDecision(1)
  const deferred = Promise.withResolvers<boolean>()
  const b = bench(archiveState({ total: 1, status: 'ready', items: [record], restoring: new Set([record.id]), restoreErrors: new Map([[record.id, 'gateway/bad-request']]) }))
  b.restore.mockReturnValue(deferred.promise)
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  const button = screen.getByRole('button', { name: 'Restore D1' })
  expect(button).toHaveProperty('disabled', true)
  expect(button.getAttribute('aria-busy')).toBe('true')
  expect(screen.getByRole('alert').textContent).toBe(t('archive.thread'))
  fireEvent.click(button)
  deferred.resolve(false)
  expect(await deferred.promise).toBe(false)
  expect(document.querySelector('[data-archive-item="dui_1"]')).toBeTruthy()
})

it('focuses the restored live heading only after the restore succeeds and the list becomes empty', async () => {
  const record = archivedDecision(1)
  const deferred = Promise.withResolvers<boolean>()
  const b = bench(archiveState({ total: 1, status: 'ready', items: [record] }), { live: true })
  b.restore.mockReturnValue(deferred.promise)
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  fireEvent.click(screen.getByRole('button', { name: 'Restore D1' }))
  await act(async () => { deferred.resolve(true); await deferred.promise })
  act(() => { b.state.set(archiveState({ total: 0, status: 'ready', items: [] })) })
  await vi.waitFor(() => { expect(document.activeElement?.tagName).toBe('H2') })
  expect(document.activeElement?.textContent).toBe('D1. Restored heading')
  expect(document.querySelector('[data-archive-item="dui_1"]')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Archived (1)' })).toBeNull()
})

it('delegates restore focus to the owning view when that owner is supplied', async () => {
  const record = archivedDecision(1)
  const owner = vi.fn((itemId: typeof record.id) => { focusRestoredHeading(itemId) })
  const b = bench(archiveState({ total: 1, status: 'ready', items: [record] }), { live: true, focusRestored: owner })
  b.restore.mockResolvedValue(true)
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  fireEvent.click(screen.getByRole('button', { name: 'Restore D1' }))
  await vi.waitFor(() => { expect(owner).toHaveBeenCalledExactlyOnceWith(record.id) })
  expect(document.activeElement?.tagName).toBe('H2')
  expect(document.activeElement?.textContent).toBe('D1. Restored heading')
})

it('leaves a failed restore without moving focus to the live heading', async () => {
  const record = archivedDecision(1)
  const b = bench(archiveState({ total: 1, status: 'ready', items: [record] }), { live: true })
  b.restore.mockResolvedValue(false)
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  fireEvent.click(screen.getByRole('button', { name: 'Restore D1' }))
  await vi.waitFor(() => { expect(b.restore).toHaveBeenCalledOnce() })
  expect(document.activeElement?.textContent).not.toBe('D1. Restored heading')
})

it('groups global records, opens their thread and local file, and keeps item and thread archive labels distinct', () => {
  const first = archivedDecision(1, { context: 'See [notes](notes.md) and [the web](https://example.com).' })
  const second = archivedDecision(2, { sessionId: OTHER })
  const b = bench(archiveState({ total: 2, status: 'ready', items: [first, second] }), { page: true })
  fireEvent.click(screen.getByRole('button', { name: 'Archived items (2)' }))
  expect(screen.queryByRole('button', { name: /^Archived threads/u })).toBeNull()
  expect(screen.getByText(`Thread ${SID}`)).toBeTruthy()
  expect(screen.getByText(`Thread ${OTHER}`)).toBeTruthy()
  expect(screen.getByText(`Thread ${OTHER}`).parentElement?.style.getPropertyValue('--archive-depth')).toBe('1')
  fireEvent.click(screen.getAllByRole('button', { name: 'Open in thread' })[1]!)
  expect(b.openItem).toHaveBeenCalledExactlyOnceWith(OTHER)
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  fireEvent.click(screen.getByRole('button', { name: 'notes' }))
  expect(b.openFile).toHaveBeenCalledExactlyOnceWith(SID, 'notes.md', undefined)
  fireEvent.click(screen.getByRole('link', { name: 'the web' }))
  expect(b.openExternalLink).toHaveBeenCalledExactlyOnceWith('https://example.com')
  fireEvent.click(screen.getByRole('button', { name: 'P2. Decision 2' }))
})

it('expands a read-only record with no link or thread openers', () => {
  const b = bench(archiveState({ total: 1, status: 'ready', items: [archivedDecision(1, { context: 'Read notes.' })] }), { page: true, withoutOpeners: true })
  fireEvent.click(screen.getByRole('button', { name: 'Archived items (1)' }))
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  expect(screen.queryByRole('button', { name: 'Open in thread' })).toBeNull()
  expect(screen.getByText('Read notes.', { exact: false })).toBeTruthy()
  expect(b.openFile).toBeUndefined()
})

it('does not turn a logged call into an item archive record or an archive action', () => {
  const record = {
    kind: 'log' as const, id: 'dui_log' as never, sessionId: SID, number: 1, entryKind: 'call' as const,
    title: 'Tool call', text: 'Log body', at: '2026-12-02T10:00:00.000Z', loggedAt: '2026-12-02T10:00:00.000Z',
    archivedAt: '2026-12-02T10:00:00.000Z', archivedReason: 'user' as const,
  }
  bench(archiveState({ total: 1, status: 'ready', items: [record] }))
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  expect(document.querySelector('[data-archive-item="dui_log"]')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Restore D1' })).toBeNull()
})

it('renders bold Context. and leading tables inside an expanded archived decision', () => {
  const table = '| Column | Value |\n| --- | --- |\n| One | 1 |'
  const record = archivedDecision(1, { context: table })
  bench(archiveState({ total: 1, status: 'ready', items: [record] }))
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  const row = document.querySelector('[data-archive-item="dui_1"]')!
  expect([...row.querySelectorAll('strong')].map(el => el.textContent)).toContain('Context.')
  const rendered = row.querySelector('table')!
  expect(rendered).toBeTruthy()
  expect([...rendered.querySelectorAll('th')].map(cell => cell.textContent)).toEqual(['Column', 'Value'])
  expect([...rendered.querySelectorAll('td')].map(cell => cell.textContent)).toEqual(['One', '1'])
})
