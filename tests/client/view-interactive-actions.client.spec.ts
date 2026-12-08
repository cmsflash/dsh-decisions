/** The requests of one decision: what each sends and how every outcome changes the item's view state. */
import { expect, it, vi } from 'vitest'
import type { DecisionsActions } from '../../src/client/contract.ts'
import { itemOperations } from '../../src/client/decisions/item-actions.ts'
import { decision } from './view-read-fixtures.client.ts'
import { answer, FAILED, ok } from './view-interactive-fixtures.client.ts'

const ZONE = new Intl.DateTimeFormat().resolvedOptions().timeZone
const item = decision(7, { revision: 3 })
const after = decision(7, { revision: 3, state: 'answered', answers: [answer()] })

function bench(from: 'view' | 'page' = 'view') {
  const actions = {
    archive: vi.fn<DecisionsActions['archive']>(),
    answer: vi.fn<DecisionsActions['answer']>(), cancelAnswer: vi.fn<DecisionsActions['cancelAnswer']>(),
    followUp: vi.fn<DecisionsActions['followUp']>(),
  }
  const onUi = vi.fn()
  return { actions, onUi, operations: itemOperations(item, { actions: actions as never, from, onUi, t: ((key: string, values?: Record<string, unknown>) => `${key}${values === undefined ? '' : JSON.stringify(values)}`) as never }) }
}

it('sends a clicked letter with the revision shown, and stores the returned record', async () => {
  const b = bench()
  b.actions.answer.mockResolvedValue(ok({ outcome: 'recorded', answerId: 'dua_1' as never, item: after }))
  await b.operations.answerOption('A')
  expect(b.actions.answer).toHaveBeenCalledExactlyOnceWith({ itemId: item.id, revision: 3, from: 'view', clientTimeZone: ZONE, option: 'A' })
  expect(b.onUi.mock.calls).toEqual([[{ pending: 'option:A', notice: null }], [{ pending: null, record: after, notice: null }]])
})

it('sends typed words verbatim from the page, and reports whether they were recorded', async () => {
  const b = bench('page')
  b.actions.answer.mockResolvedValue(ok({ outcome: 'recorded', answerId: 'dua_1' as never, item: after }))
  expect(await b.operations.answerText('B, and restack', [])).toBe(true)
  expect(b.actions.answer).toHaveBeenCalledExactlyOnceWith({ itemId: item.id, revision: 3, from: 'page', clientTimeZone: ZONE, text: 'B, and restack' })
  expect(b.onUi.mock.calls[0]).toEqual([{ pending: 'text', notice: null }])
})

it('redraws from the returned record when the answer was not recorded, with a line for a rewrite and for an archived thread', async () => {
  const rewritten = decision(7, { revision: 4, title: 'Rewritten' })
  for (const [outcome, notice] of [['stale', 'stale'], ['archived', 'archived'], ['not_open', null]] as const) {
    const b = bench()
    b.actions.answer.mockResolvedValue(ok({ outcome, item: rewritten }))
    expect(await b.operations.answerText('x', [])).toBe(false)
    expect(b.onUi).toHaveBeenLastCalledWith({ pending: null, record: rewritten, notice })
  }
})

it('says a request failed and keeps the item as it was', async () => {
  const b = bench()
  b.actions.answer.mockResolvedValue(FAILED)
  b.actions.followUp.mockResolvedValue(FAILED)
  b.actions.cancelAnswer.mockResolvedValue(FAILED)
  expect(await b.operations.answerText('x', [])).toBe(false)
  expect(await b.operations.followUp('why?', [])).toBe(false)
  await b.operations.retract('dua_1' as never)
  const failed = [{ pending: null, notice: 'failed' }]
  expect(b.onUi.mock.calls.filter((_call, index) => index % 2 === 1)).toEqual([failed, failed, failed])
})

it('asks a follow-up, and handles a dropped item and an archived thread', async () => {
  const b = bench()
  const asked = decision(7, { followUps: [{ index: 1, question: 'Why?', askedAt: 'x', askedIn: 'view' }] })
  b.actions.followUp.mockResolvedValueOnce(ok({ outcome: 'recorded', label: 'D7.1', item: asked }))
  expect(await b.operations.followUp('Why?', [])).toBe(true)
  expect(b.actions.followUp).toHaveBeenCalledExactlyOnceWith({ itemId: item.id, text: 'Why?', from: 'view', clientTimeZone: ZONE })
  expect(b.onUi.mock.calls).toEqual([[{ pending: 'followUp', notice: null }], [{ pending: null, record: asked, notice: null }]])
  b.actions.followUp.mockResolvedValueOnce(ok({ outcome: 'archived', item }))
  expect(await b.operations.followUp('Why?', [])).toBe(false)
  expect(b.onUi).toHaveBeenLastCalledWith({ pending: null, record: item, notice: 'archived' })
  b.actions.followUp.mockResolvedValueOnce(ok({ outcome: 'not_open', item: null }))
  expect(await b.operations.followUp('Why?', [])).toBe(false)
  expect(b.onUi).toHaveBeenLastCalledWith({ pending: null, notice: null })
  b.actions.followUp.mockResolvedValueOnce(ok({ outcome: 'not_open', item: { kind: 'qa' } as never }))
  await b.operations.followUp('Why?', [])
  expect(b.onUi).toHaveBeenLastCalledWith({ pending: null, notice: null })
})

it('retracts an answer and draws the record the Host returns, with no line whatever the Host did about the thread', async () => {
  for (const outcome of ['undone', 'stop_sent', 'too_late', 'not_cancellable'] as const) {
    const b = bench()
    b.actions.cancelAnswer.mockResolvedValue(ok({ outcome, item }))
    await b.operations.retract('dua_1' as never)
    expect(b.actions.cancelAnswer).toHaveBeenCalledExactlyOnceWith({ itemId: item.id, answerId: 'dua_1' })
    expect(b.onUi.mock.calls).toEqual([[{ pending: 'retract', notice: null }], [{ pending: null, record: item }]])
  }
  expect(Object.keys(bench().operations)).toEqual(['answerOption', 'answerText', 'followUp', 'retract', 'archive', 'archiveFollowUp', 'restoreFollowUp'])
})

it('archives an open decision and retains the exact reason when that request fails or throws', async () => {
  const b = bench()
  b.actions.archive = vi.fn<DecisionsActions['archive']>()
    .mockResolvedValueOnce(ok({ ...decision(7), archivedAt: '2026-12-02T10:00:00.000Z', archivedReason: 'user' }))
    .mockResolvedValueOnce({ ok: false, error: { message: 'archive refused' } } as never)
    .mockRejectedValueOnce(new Error('offline'))
    .mockRejectedValueOnce('plain failure')
  expect(await b.operations.archive()).toBe(true)
  expect(b.onUi.mock.calls[0]).toEqual([{ pending: 'archive', notice: null, noticeText: undefined, noticeLabel: undefined }])
  expect(b.onUi.mock.calls[1]).toEqual([{ pending: null }])
  expect(await b.operations.archive()).toBe(false)
  expect(b.onUi).toHaveBeenLastCalledWith({ pending: null, notice: 'archive-failed', noticeText: undefined })
  expect(await b.operations.archive()).toBe(false)
  expect(b.onUi).toHaveBeenLastCalledWith({ pending: null, notice: 'archive-failed', noticeText: undefined })
  expect(await b.operations.archive()).toBe(false)
  expect(b.onUi).toHaveBeenLastCalledWith({ pending: null, notice: 'archive-failed', noticeText: undefined })
})

it('sends attached images with typed words and a follow-up, and explains a thread whose model cannot read them', async () => {
  const b = bench()
  const image = { attachmentId: `sha256:${'a'.repeat(64)}`, mediaType: 'image/png', bytes: 1, width: 1, height: 1 } as never
  const unreadable = { ok: false, error: { code: 'decisions/images-unreadable', message: 'no', details: { model: 'flash' } } } as never
  b.actions.answer.mockResolvedValue(unreadable)
  b.actions.followUp.mockResolvedValue(unreadable)
  expect(await b.operations.answerText('', [image])).toBe(false)
  expect(b.actions.answer).toHaveBeenLastCalledWith({ itemId: item.id, revision: 3, from: 'view', clientTimeZone: ZONE, text: '', images: [image] })
  expect(b.onUi).toHaveBeenLastCalledWith({ pending: null, notice: 'failed', noticeText: 'images.unreadable{"model":"flash"}' })
  expect(await b.operations.followUp('Like this?', [image])).toBe(false)
  expect(b.actions.followUp).toHaveBeenLastCalledWith({ itemId: item.id, text: 'Like this?', images: [image], from: 'view', clientTimeZone: ZONE })
  expect(b.onUi).toHaveBeenLastCalledWith({ pending: null, notice: 'failed', noticeText: 'images.unreadable{"model":"flash"}' })
})
