// @vitest-environment jsdom
/** Archiving and restoring individual follow-ups in Decisions, Q&A, global page and archived parents. */
import { useState } from 'react'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ArchivedFollowUps } from '../../src/client/archive/ArchivedFollowUps.tsx'
import { ArchivedItems } from '../../src/client/archive/ArchivedItems.tsx'
import { DecisionItem } from '../../src/client/decisions/DecisionItem.tsx'
import { IDLE_ITEM, type ItemUi } from '../../src/client/decisions/view-store.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { DecisionSummaryRow } from '../../src/client/page/DecisionRows.tsx'
import { DecisionsPage } from '../../src/client/page/DecisionsPage.tsx'
import { qaMatches } from '../../src/client/page/model.ts'
import { QaFamily } from '../../src/client/qa/QaFamily.tsx'
import { ArchiveButton } from '../../src/client/shared/ArchiveButton.tsx'
import { focusEntryHeading, focusRestoredEntry, useFollowUpFocus } from '../../src/client/shared/archive-focus.ts'
import { itemMarkdownLabels } from '../../src/client/shared/ItemMarkdown.tsx'
import type { CatalogState, DecisionsActions } from '../../src/client/contract.ts'
import type { DecisionRecord, QaFamilyRecord } from '../../src/host/types.ts'
import { archiveDeps, archivedDecision, archivedQa, archiveState } from './archive-fixtures.client.ts'
import { pageBench } from './global-page-fixtures.client.tsx'
import { qaEntry, qaFamily } from './qa-view-fixtures.client.ts'
import { ok } from './view-interactive-fixtures.client.ts'
import { decision, followUp, itemId, SID, summary } from './view-read-fixtures.client.ts'

const t = makeTranslate(dictionaries.en)
const labels = itemMarkdownLabels({ copy: 'Copy', copied: 'Copied', code: 'Code', wrap: 'Wrap', unwrap: 'Unwrap', footnotes: 'Footnotes' })
const failed = (code: string) => ({ ok: false, error: { code, message: code } }) as never

function actions(supported = true) {
  return {
    archiveSupported: supported,
    archive: vi.fn(), archiveEntry: vi.fn(), archived: vi.fn(), archivedCount: vi.fn(), restore: vi.fn(),
    answer: vi.fn(), cancelAnswer: vi.fn(), followUp: vi.fn(), ask: vi.fn(), markSeen: vi.fn(), enable: vi.fn(),
  } as DecisionsActions
}

function DecisionHarness({ record, requests, threadArchived }: {
  readonly record: DecisionRecord
  readonly requests: DecisionsActions
  readonly threadArchived?: boolean
}) {
  const [ui, setUi] = useState<ItemUi>(IDLE_ITEM)
  return (
    <div data-decisions-view="">
      <DecisionItem item={ui.record ?? record} label={`D${record.number}`} t={t} labels={labels} from="view" ui={ui}
        onUi={patch => { setUi(current => ({ ...current, ...patch })) }} requests={requests}
        onEmptyArchive={vi.fn()} {...(threadArchived === undefined ? {} : { threadArchived })} />
    </div>
  )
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

it('removes only the answer, without a placeholder, and displays it in the existing archive', async () => {
  const requests = actions()
  const answeredAt = '2026-12-03T10:00:00.000Z'
  const root = qaEntry(0, { question: 'Which run?', answer: 'Reviewed.', answeredAt })
  const follow = qaEntry(1, { answer: 'Still visible.' })
  const base = qaFamily(1, { entries: [root, follow] })
  const hidden = { ...root, archivedAt: '2026-12-03T11:00:00.000Z' }
  const after = { ...base, entries: [hidden, follow], updatedAt: hidden.archivedAt }
  requests.archiveEntry = vi.fn().mockResolvedValueOnce(failed('gateway/internal')).mockResolvedValueOnce(ok(after))
  const view = (item: QaFamilyRecord) => <QaFamily item={item} label="Q1" t={t} labels={labels} actions={requests} onEmptyArchive={vi.fn()} />
  const { rerender } = render(view(base))
  const button = screen.getByRole('button', { name: 'Archive answer to Q1' })
  fireEvent.click(button)
  await screen.findByRole('alert')
  expect(document.body.textContent).toContain('Reviewed.')
  fireEvent.click(button)
  await vi.waitFor(() => { expect(document.body.textContent).not.toContain('Reviewed.') })
  expect(requests.archiveEntry).toHaveBeenLastCalledWith({ itemId: base.id, entryIndex: 0, answeredAt })
  expect(requests.archive).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Archive Q1' })).toBeTruthy()
  expect(document.body.textContent).toContain('Which run?')
  expect(document.body.textContent).toContain('Still visible.')
  expect(document.querySelector('[data-archive-followups], [data-answer-only], [role="status"]')).toBeNull()
  expect(qaMatches(after, 'Which run')).toBe(true)
  expect(qaMatches(after, 'Reviewed')).toBe(false)
  rerender(view({ ...base, updatedAt: '2026-12-03T12:00:00.000Z', entries: [{ ...root, answer: 'Revised.' }, follow] }))
  expect(document.body.textContent).toContain('Revised.')
  cleanup()
  const deps = archiveDeps()
  deps.state.set(archiveState({ total: 1, status: 'ready', items: [{ ...archivedQa(1, { entries: [hidden] }), answerOnly: true }] }))
  render(<ArchivedItems scope={{ kind: 'qa', sessionId: SID }} useArchive={bindSnapshotSelector(deps.state)}
    open={vi.fn()} close={vi.fn()} more={vi.fn()} restore={vi.fn(async () => true)} t={t} letterFor={() => 'Q'} openExternalLink={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
  fireEvent.click(screen.getByRole('button', { name: 'answer to Q1. Which run?' }))
  expect(document.body.textContent).toContain('Reviewed.')
  expect(screen.getByRole('button', { name: 'Restore answer to Q1' })).toBeTruthy()
})

it('omits the root answer archive button when a Q&A family has no live follow-ups', () => {
  const requests = actions()
  const root = qaEntry(0, { question: 'Standalone?', answer: 'Only answer.', answeredAt: '2026-12-03T10:00:00.000Z' })
  const archivedFollow = qaEntry(1, { archivedAt: '2026-12-03T10:05:00.000Z' })
  const droppedFollow = qaEntry(2, { dropped: { at: '2026-12-03T10:06:00.000Z', by: 'user' } })
  const liveFollow = qaEntry(3, { question: 'Follow-up?' })
  const view = (entries: QaFamilyRecord['entries']) => (
    <QaFamily item={qaFamily(1, { entries })} label="Q1" t={t} labels={labels} actions={requests} onEmptyArchive={vi.fn()} />
  )
  const { rerender } = render(view([root]))
  expect(screen.getByRole('button', { name: 'Archive Q1' })).toBeTruthy()
  expect(document.body.textContent).toContain('Only answer.')
  expect(screen.queryByRole('button', { name: 'Archive answer to Q1' })).toBeNull()
  rerender(view([root, archivedFollow, droppedFollow]))
  expect(screen.queryByRole('button', { name: 'Archive answer to Q1' })).toBeNull()
  rerender(view([root, archivedFollow, droppedFollow, liveFollow]))
  expect(screen.getByRole('button', { name: 'Archive answer to Q1' })).toBeTruthy()
})

it('archives and restores decision follow-ups inline, managing focus and failures', async () => {
  const requests = actions()
  const base = decision(1, {
    followUps: [
      followUp(1, { question: 'Why now?', answer: 'Because of the freeze.', answeredAt: '2026-11-28T13:00:00.000Z' }),
      followUp(2, { question: 'And on ARM?' }),
    ],
  })
  const afterFirst: DecisionRecord = {
    ...base,
    updatedAt: '2026-12-03T10:00:00.000Z',
    followUps: [{ ...base.followUps[0]!, archivedAt: '2026-12-03T10:00:00.000Z' }, base.followUps[1]!],
  }
  const afterBoth: DecisionRecord = {
    ...afterFirst,
    updatedAt: '2026-12-03T10:01:00.000Z',
    followUps: [afterFirst.followUps[0]!, { ...afterFirst.followUps[1]!, archivedAt: '2026-12-03T10:01:00.000Z' }],
  }
  const afterRestore: DecisionRecord = {
    ...afterBoth,
    updatedAt: '2026-12-03T10:02:00.000Z',
    followUps: [base.followUps[0]!, afterBoth.followUps[1]!],
  }
  requests.archiveEntry = vi.fn()
    .mockResolvedValueOnce(ok(afterFirst))
    .mockResolvedValueOnce(ok(afterBoth))
  requests.restore = vi.fn()
    .mockResolvedValueOnce(failed('gateway/internal'))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(ok(afterRestore))

  render(<DecisionHarness record={base} requests={requests} />)
  expect(screen.getByRole('button', { name: 'Archive D1.1' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Archive D1.2' })).toBeTruthy()

  // Archive D1.1 -> focuses D1.2 and shows disclosure
  fireEvent.click(screen.getByRole('button', { name: 'Archive D1.1' }))
  await vi.waitFor(() => { expect(document.querySelector('[data-follow-up="1"]')).toBeNull() })
  expect(requests.archiveEntry).toHaveBeenCalledWith({ itemId: base.id, entryIndex: 1 })
  expect(document.activeElement?.closest('[data-follow-up="2"]')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Archived follow-ups (1)' })).toBeTruthy()

  // Archive D1.2 -> hides Follow-ups heading and focuses disclosure
  fireEvent.click(screen.getByRole('button', { name: 'Archive D1.2' }))
  await vi.waitFor(() => { expect(document.querySelector('[data-follow-up="2"]')).toBeNull() })
  const disclosure = screen.getByRole('button', { name: 'Archived follow-ups (2)' })
  await vi.waitFor(() => { expect(document.activeElement).toBe(disclosure) })

  // Expand disclosure, expand rows (answered & unanswered), verify failure and then restore D1.1
  fireEvent.click(disclosure)
  const archivedRows = [...document.querySelectorAll('[data-archived-follow-up]')].map(el => el.getAttribute('data-archived-follow-up'))
  expect(archivedRows).toEqual(['D1.2', 'D1.1'])
  fireEvent.click(screen.getByRole('button', { name: 'D1.1. Why now?' }))
  expect(screen.getByText(/Because of the freeze\./u)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'D1.2. And on ARM?' }))
  expect(screen.getByText(/And on ARM\?/u)).toBeTruthy()

  // First restore fails with coded error, second throws, third succeeds and focuses restored D1.1
  fireEvent.click(screen.getByRole('button', { name: 'Restore D1.1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.loadError')) })
  fireEvent.click(screen.getByRole('button', { name: 'Restore D1.1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.loadError')) })
  fireEvent.click(screen.getByRole('button', { name: 'Restore D1.1' }))
  await vi.waitFor(() => { expect(document.querySelector('[data-follow-up="1"]')).toBeTruthy() })
  expect(requests.restore).toHaveBeenLastCalledWith({ itemId: base.id, entryIndex: 1 })
  await vi.waitFor(() => { expect(document.activeElement?.closest('[data-follow-up="1"]')).toBeTruthy() })
})

it('surfaces decision follow-up archive errors for both Remote failures and rejections, and hides controls when unsupported or thread archived', async () => {
  const requests = actions()
  requests.archiveEntry = vi.fn()
    .mockResolvedValueOnce(failed('gateway/internal'))
    .mockRejectedValueOnce(new Error('offline'))
  const base = decision(1, { followUps: [followUp(1, { question: 'Retry?' })] })
  render(<DecisionHarness record={base} requests={requests} />)
  fireEvent.click(screen.getByRole('button', { name: 'Archive D1.1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.failedWithCode', { label: 'D1.1', code: 'gateway/internal' })) })
  fireEvent.click(screen.getByRole('button', { name: 'Archive D1.1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.failed', { label: 'D1.1' })) })
  cleanup()

  render(<DecisionHarness record={base} requests={actions(false)} />)
  expect(screen.queryByRole('button', { name: 'Archive D1.1' })).toBeNull()
  cleanup()

  render(<DecisionHarness record={base} requests={actions(true)} threadArchived />)
  expect(screen.queryByRole('button', { name: 'Archive D1.1' })).toBeNull()
})

it('archives and restores Q&A follow-ups in QaFamily and global QaResults, and handles failures', async () => {
  const base = qaFamily(1, {
    entries: [
      { index: 0, question: 'Root question?', askedAt: '2026-11-28T10:00:00.000Z', askedIn: 'chat', answer: 'Root answer.' },
      { index: 1, question: 'First follow-up?', askedAt: '2026-11-28T11:00:00.000Z', askedIn: 'chat', answer: 'First answer.' },
      { index: 2, question: 'Second follow-up?', askedAt: '2026-11-28T12:00:00.000Z', askedIn: 'chat' },
    ],
  })
  const archivedOne: QaFamilyRecord = {
    ...base,
    updatedAt: '2026-12-03T10:00:00.000Z',
    entries: [base.entries[0]!, { ...base.entries[1]!, archivedAt: '2026-12-03T10:00:00.000Z' }, base.entries[2]!],
  }
  const restoredOne: QaFamilyRecord = {
    ...base,
    updatedAt: '2026-12-03T10:01:00.000Z',
  }

  // qaMatches ignores archived follow-ups
  expect(qaMatches(archivedOne, 'First follow-up')).toBe(false)
  expect(qaMatches(archivedOne, 'First answer')).toBe(false)
  expect(qaMatches(archivedOne, 'Second follow-up')).toBe(true)

  const requests = actions()
  requests.archiveEntry = vi.fn()
    .mockResolvedValueOnce(failed('gateway/internal'))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(ok(archivedOne))
  requests.restore = vi.fn()
    .mockResolvedValueOnce(failed('gateway/internal'))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(ok(restoredOne))

  render(<div data-qa-view=""><QaFamily item={base} label="Q1" t={t} labels={labels} actions={requests} onEmptyArchive={vi.fn()} /></div>)
  fireEvent.click(screen.getByRole('button', { name: 'Archive Q1.1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.failedWithCode', { label: 'Q1.1', code: 'gateway/internal' })) })
  fireEvent.click(screen.getByRole('button', { name: 'Archive Q1.1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.failed', { label: 'Q1.1' })) })
  fireEvent.click(screen.getByRole('button', { name: 'Archive Q1.1' }))
  await vi.waitFor(() => { expect(document.querySelector('[data-qa-entry="Q1.1"]')).toBeNull() })
  expect(document.querySelector('[data-qa-entry="Q1"]')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'Archived follow-ups (1)' }))
  fireEvent.click(screen.getByRole('button', { name: 'Q1.1. First follow-up?' }))
  expect(screen.getByText(/First answer\./u)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Restore Q1.1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.loadError')) })
  fireEvent.click(screen.getByRole('button', { name: 'Restore Q1.1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.loadError')) })
  fireEvent.click(screen.getByRole('button', { name: 'Restore Q1.1' }))
  await vi.waitFor(() => { expect(document.querySelector('[data-qa-entry="Q1.1"]')).toBeTruthy() })
  cleanup()

  // Global page Q&A tab
  const state: CatalogState = { status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, [summary(1, { kind: 'qa', state: 'live', label: 'Q1', title: 'Root question?' })]]]) }
  const b = pageBench(state)
  b.actions.archiveSupported = true
  b.actions.archiveEntry = vi.fn()
    .mockResolvedValueOnce(failed('gateway/internal'))
    .mockResolvedValueOnce(ok(archivedOne))
  b.actions.restore = vi.fn().mockResolvedValueOnce(ok(restoredOne))
  b.setBodies(SID, [base])
  render(<DecisionsPage {...b.props} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Q&A' }))
  fireEvent.click(screen.getByRole('button', { name: 'Q1. Root question?' }))
  fireEvent.click(screen.getByRole('button', { name: 'Archive Q1.1' }))
  await vi.waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(t('archive.failedWithCode', { label: 'Q1.1', code: 'gateway/internal' })) })
  fireEvent.click(screen.getByRole('button', { name: 'Archive Q1.1' }))
  await vi.waitFor(() => { expect(screen.getByRole('button', { name: 'Archived follow-ups (1)' })).toBeTruthy() })
  fireEvent.click(screen.getByRole('button', { name: 'Archived follow-ups (1)' }))
  fireEvent.click(screen.getByRole('button', { name: 'Restore Q1.1' }))
  await vi.waitFor(() => { expect(screen.queryByRole('button', { name: 'Archived follow-ups (1)' })).toBeNull() })
})

it('renders read-only archived follow-ups inside archived parents, archived threads, and covers tie-break sorting and focus helpers', async () => {
  const archivedWithFollowUps = archivedDecision(1, {
    followUps: [
      { ...followUp(1, { question: 'Earlier?' }), archivedAt: '2026-12-03T10:00:00.000Z' },
      { ...followUp(2, { question: 'Same time?' }), archivedAt: '2026-12-03T10:00:00.000Z' },
    ],
  })
  const archivedQaWithFollowUps = archivedQa(2, {
    entries: [
      { index: 0, question: 'Root?', askedAt: '2026-11-28T10:00:00.000Z', askedIn: 'chat' },
      { index: 1, question: 'Archived Q follow-up?', askedAt: '2026-11-28T11:00:00.000Z', askedIn: 'chat', archivedAt: '2026-12-03T10:00:00.000Z' },
    ],
  })
  const deps = archiveDeps()
  deps.state.set(archiveState({ total: 2, status: 'ready', items: [archivedWithFollowUps, archivedQaWithFollowUps] }))
  render(
    <ArchivedItems scope={{ kind: 'decision', sessionId: SID }} useArchive={bindSnapshotSelector(deps.state)}
      open={vi.fn()} close={vi.fn()} more={vi.fn()} restore={vi.fn(async () => true)}
      t={t} letterFor={() => 'D'} openExternalLink={vi.fn()} />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Archived (2)' }))
  fireEvent.click(screen.getByRole('button', { name: /D1\. Decision 1/u }))
  fireEvent.click(screen.getByRole('button', { name: 'Archived follow-ups (2)' }))
  expect(screen.queryByRole('button', { name: 'Restore D1.1' })).toBeNull()
  const rows = [...document.querySelectorAll('[data-archived-follow-up]')].map(el => el.getAttribute('data-archived-follow-up'))
  expect(rows).toEqual(['D1.2', 'D1.1'])
  fireEvent.click(screen.getByRole('button', { name: /D2\. Root\?/u }))
  expect(screen.getByRole('button', { name: 'Archived follow-ups (1)' })).toBeTruthy()
  cleanup()

  // Archived thread row renders read-only archived follow-ups
  const b = pageBench()
  b.setBodies(SID, [decision(1, { followUps: [{ ...followUp(1), archivedAt: '2026-12-03T10:00:00.000Z' }] })])
  render(<DecisionSummaryRow summary={summary(1)} archived {...b.face} t={t} focusArchive={vi.fn()} openItem={b.openItem} openFile={b.openFile} openExternalLink={b.openExternalLink} refresh={b.refresh} />)
  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  expect(screen.getByRole('button', { name: 'Archived follow-ups (1)' })).toBeTruthy()
  cleanup()

  // Direct ArchiveButton entry fallback without [data-follow-up]/[data-qa-entry] wrapper, plus focus helper edge cases
  const onArchive = vi.fn(async () => true)
  const onEmpty = vi.fn()
  render(<article>
    <ArchiveButton itemId={itemId('dui_1')} entryIndex={1} label="D1.1" t={t} pending={false} onArchive={onArchive} onEmpty={onEmpty} />
    <ArchiveButton itemId={itemId('dui_1')} entryIndex={2} label="D1.2" t={t} pending={false} onArchive={onArchive} onEmpty={onEmpty} />
  </article>)
  fireEvent.click(screen.getByRole('button', { name: 'Archive D1.1' }))
  await vi.waitFor(() => { expect(onArchive).toHaveBeenCalledOnce() })
  cleanup()

  function FollowUpFocusHarness({ mounted }: { readonly mounted: boolean }) {
    const focus = useFollowUpFocus(itemId('dui_focus'))
    return (
      <div>
        <button type="button" onClick={focus.focusArchive}>Wait archive</button>
        {mounted && <button type="button" data-archive-followups="dui_focus">Archived follow-ups (1)</button>}
      </div>
    )
  }
  const view = render(<FollowUpFocusHarness mounted={false} />)
  fireEvent.click(screen.getByRole('button', { name: 'Wait archive' }))
  expect(document.activeElement?.textContent).not.toBe('Archived follow-ups (1)')
  view.rerender(<FollowUpFocusHarness mounted />)
  await vi.waitFor(() => { expect(document.activeElement?.textContent).toBe('Archived follow-ups (1)') })

  const emptyDiv = document.createElement('div')
  document.body.append(emptyDiv)
  expect(focusEntryHeading(emptyDiv)).toBe(false)
  expect(focusRestoredEntry(itemId('dui_missing'), 1)).toBe(false)

  // ArchivedFollowUps renders nothing when no follow-up is archived
  const { container } = render(<ArchivedFollowUps item={decision(1)} label="D1" t={t} labels={labels} />)
  expect(container.innerHTML).toBe('')

  // All 8 locales define the new archive follow-up keys
  for (const dictionary of Object.values(dictionaries)) {
    expect(dictionary['archive.followUpsLabel'].length).toBeGreaterThan(0)
    expect(dictionary['archive.followUpsCounted']).toContain('{count}')
  }
})
