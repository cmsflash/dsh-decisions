/** The pure parts of the interactive Decisions view: the marker table and its text, the visit's list and the view store. */
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { expect, it } from 'vitest'
import { markerText, type MarkerLine } from '../../src/client/decisions/AnswerMarker.tsx'
import { formatTime, shownDecisions } from '../../src/client/decisions/format.ts'
import { markerOf } from '../../src/client/decisions/marker-state.ts'
import { createDecisionsViewStore, IDLE_ITEM, latestRecord } from '../../src/client/decisions/view-store.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { decision } from './view-read-fixtures.client.ts'
import { answer, ANSWERED_AT, delivery } from './view-interactive-fixtures.client.ts'

const t = makeTranslate(dictionaries.en)
const SENT = '2026-11-28T12:00:01.000Z'
const READ = '2026-11-28T12:00:02.000Z'
const LATER = '2026-11-28T12:05:00.000Z'
const answered = (a = answer(), extra: object = {}) => decision(7, { state: 'answered', answers: [a], ...extra })

it('shows the full item for a decision that is open, dropped or closed, or whose answer was retracted', () => {
  expect(markerOf(decision(1))).toEqual({ kind: 'open' })
  expect(markerOf(decision(1, { state: 'dropped' }))).toEqual({ kind: 'open' })
  expect(markerOf(decision(1, { state: 'closed', answers: [answer()] }))).toEqual({ kind: 'open' })
  expect(markerOf(decision(1, { state: 'answered', answers: [] }))).toEqual({ kind: 'open' })
  const undone = answer({ cancel: { at: LATER, kind: 'undone' } })
  expect(markerOf(decision(1, { answers: [undone] }))).toEqual({ kind: 'open' })
})

it('opens the item at once after a retraction the thread had read, whether or not the Host has recorded that the thread stopped', () => {
  const stopping = answer({ cancel: { at: LATER, kind: 'stop' } })
  const stopped = answer({ cancel: { at: LATER, kind: 'stop', stoppedAt: LATER } })
  expect(markerOf(decision(1, { answers: [stopping] }))).toEqual({ kind: 'open' })
  expect(markerOf(decision(1, { answers: [stopped] }))).toEqual({ kind: 'open' })
})

it('is the same retractable marker whether the answer is recorded, sent, read, or was recorded from chat', () => {
  for (const given of [
    answer({ delivery: delivery('recorded') }), answer({ delivery: delivery('sent', { sentAt: SENT }) }),
    answer({ delivery: delivery('read', { readAt: READ }) }), answer(),
  ]) expect(markerOf(answered(given))).toEqual({ kind: 'answered', answer: given })
})

it('is a plain line once the thread declared a step, or a retraction came too late, with what the thread said', () => {
  const given = answer()
  expect(markerOf(answered(given, { consequence: { status: 'acting', text: 'posting on #7913', at: LATER } })))
    .toEqual({ kind: 'carried_out', answer: given, text: 'posting on #7913' })
  expect(markerOf(answered(given, { consequence: { status: 'done', text: 'posted', at: LATER } })))
    .toEqual({ kind: 'carried_out', answer: given, text: 'posted' })
  const late = answer({ cancel: { at: LATER, kind: 'too_late' } })
  expect(markerOf(answered(late))).toEqual({ kind: 'carried_out', answer: late, text: '' })
})

it('takes the latest answer in force', () => {
  const first = answer({ id: 'dua_0' as never, words: 'B', options: ['B'], cancel: { at: LATER, kind: 'undone' } })
  const second = answer()
  expect(markerOf(decision(7, { state: 'answered', answers: [first, second] }))).toEqual({ kind: 'answered', answer: second })
})

it('writes the marker as the label and the answer alone: the letters, or the start of the typed words in quotes', () => {
  const line = (marker: MarkerLine): string => markerText(marker, 'D3', t)
  expect(line({ kind: 'answered', answer: answer() })).toBe('D3 · A')
  expect(line({ kind: 'answered', answer: answer({ words: 'A + D', options: ['A', 'D'] }) })).toBe('D3 · A, D')
  expect(line({ kind: 'answered', answer: answer({ words: 'Use GitHub', options: [] }) })).toBe('D3 · "Use GitHub"')
  const long = 'Use GitHub directly and restack everything afterwards'
  expect(line({ kind: 'answered', answer: answer({ words: long, options: [] }) })).toBe(`D3 · "${long.slice(0, 40)}…"`)
  expect(line({ kind: 'carried_out', answer: answer(), text: 'posted in #infra' })).toBe('D3 · A · posted in #infra')
  expect(line({ kind: 'carried_out', answer: answer(), text: '' })).toBe('D3 · A')
  expect(ANSWERED_AT).not.toBe('')
  for (const word of ['sent', 'read', 'cancel', 'click']) expect(line({ kind: 'answered', answer: answer() })).not.toContain(word)
  expect(formatTime('2026-11-28T12:00:00.000Z', { locale: 'en-US', timeZone: 'UTC', now: new Date('2026-11-28T13:00:00.000Z') })).toBe('Nov 28, 12:00 PM UTC')
})

it('keeps a decision shown during the visit in place once it is finished, and lets a dropped or closed one go', () => {
  const done = { status: 'done' as const, text: 'x', at: LATER }
  const items = [
    decision(1), decision(2, { state: 'answered', consequence: done }), decision(3, { state: 'dropped' }),
    decision(4, { state: 'closed' }), decision(5, { state: 'answered', consequence: done }), decision(6, { urgency: { tier: 'now' } }),
    { kind: 'log' as const, id: 'dui_9' as never, sessionId: 's' as never, number: 9, entryKind: 'call' as const, title: 'x', text: 'x', at: 'x', loggedAt: 'x' },
  ]
  expect(shownDecisions(items, new Set()).map(item => item.number)).toEqual([6, 1])
  expect(shownDecisions(items, new Set(['dui_2', 'dui_3', 'dui_4', 'dui_9'])).map(item => item.number)).toEqual([6, 1, 2])
})

it('keeps the view state of each item, and draws the newer of the fetched and the returned record', () => {
  const store = createDecisionsViewStore().create()
  expect(store.getSnapshot()).toEqual({ items: {} })
  store.actions.setItem('dui_1', { pending: 'option:A' })
  expect(store.getSnapshot().items.dui_1).toEqual({ ...IDLE_ITEM, pending: 'option:A' })
  store.actions.setItem('dui_1', { pending: null, notice: 'stale' })
  expect(store.getSnapshot().items.dui_1).toEqual({ ...IDLE_ITEM, notice: 'stale' })
  const fetched = decision(1, { updatedAt: '2026-11-28T10:00:00.000Z' })
  expect(latestRecord(fetched, null)).toBe(fetched)
  expect(latestRecord(fetched, undefined)).toBe(fetched)
  const same = decision(1, { title: 'same instant' })
  expect(latestRecord(fetched, same)).toBe(same)
  const older = decision(1, { updatedAt: '2026-11-28T09:00:00.000Z' })
  expect(latestRecord(fetched, older)).toBe(fetched)
})
