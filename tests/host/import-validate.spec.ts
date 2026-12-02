/** Validation of an import request: letters, numbers, counters, content, entry indexes and times. */
import { expect, it } from 'vitest'
import { validateImport } from '../../src/host/import.ts'
import type { ImportRequest, ImportedDecision, ImportedQuestion } from '../../src/host/types.ts'
import { content, one, openStore } from './store.fixture.ts'

function importedDecision(number: number, overrides: Partial<ImportedDecision> = {}): ImportedDecision {
  return {
    number,
    title: 'Ship on Friday',
    context: 'The build is green.',
    options: [{ letter: 'A', text: 'Ship it.', draftReply: 'Shipped.' }, { letter: 'B', text: 'Wait.' }],
    recommendation: { option: 'A', reason: 'Verified.' },
    followUps: [],
    ...overrides,
  }
}

function importedQuestion(number: number, overrides: Partial<ImportedQuestion> = {}): ImportedQuestion {
  return {
    number,
    entries: [{ index: 0, question: 'What is ISTIO?', askedAt: '2026-11-20T05:14:00.000Z' }],
    ...overrides,
  }
}

function request(overrides: Partial<ImportRequest> = {}): ImportRequest {
  return {
    sessionId: one,
    next: { decision: 3, qa: 2, log: 1 },
    decisions: [importedDecision(1), importedDecision(2)],
    questions: [importedQuestion(1)],
    legacy: { migratedAt: '2026-11-29T09:02:54.000Z' },
    ...overrides,
  }
}

it('accepts a request whose letters, numbers, counters, content and entries are in order', () => {
  const good = request({
    letters: { decision: 'T', qa: 'P' },
    next: { decision: 4, qa: 3, log: 9 },
    decisions: [importedDecision(3, {
      raisedAt: '2026-11-19T05:00:00.000Z',
      followUps: [{ index: 1, question: 'Why Friday?', answer: 'The freeze.' }],
    })],
    questions: [importedQuestion(2, { entries: [{ index: 0, question: 'What is ISTIO?' }, { index: 1, question: 'And on ARM?' }] })],
  })
  expect(validateImport(good, [])).toEqual([])
})

it('refuses letters that are not one capital, and one letter given to two kinds', () => {
  expect(validateImport(request({ letters: { decision: 't', qa: 'Q', log: 's' } }), [])).toEqual([
    'The decision letter must be one capital letter.',
    'The log letter must be one capital letter.',
  ])
  expect(validateImport(request({ letters: { decision: 'Q' } }), [])).toEqual(['Two item kinds share the letter Q.'])
})

it('refuses numbers that are not positive whole numbers, or appear twice', () => {
  expect(validateImport(request({ decisions: [importedDecision(0), importedDecision(2.5)] }), [])).toEqual([
    'D0 is not a positive whole number.',
    'D2.5 is not a positive whole number.',
  ])
  expect(validateImport(request({ decisions: [importedDecision(1), importedDecision(1)] }), [])).toEqual([
    'D1 appears twice in the request.',
  ])
  expect(validateImport(request({ questions: [importedQuestion(1), importedQuestion(1)] }), [])).toEqual([
    'Q1 appears twice in the request.',
  ])
})

it('refuses a number that an item of the thread already holds', async () => {
  const { store } = await openStore()
  await store.raiseDecision(one, content(), {})
  await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'chat' })
  expect(validateImport(request(), store.items(one))).toEqual([
    'D1 already exists in this thread.',
    'Q1 already exists in this thread.',
  ])
})

it('reports each content problem under the item label', () => {
  expect(validateImport(request({
    decisions: [importedDecision(1, {
      title: '  ',
      options: [{ letter: 'A', text: ' ' }, { letter: 'B', text: 'Wait.' }],
      recommendation: { option: 'C', reason: 'Dark.' },
    })],
  }), [])).toEqual([
    'D1: The title is empty.',
    'D1: Option A has no text.',
    'D1: The recommendation names option "C", which is not one of the options.',
  ])
})

it('accepts a time with an offset or Z, and refuses one without either in the words the tools use', () => {
  expect(validateImport(request({
    decisions: [importedDecision(1, { raisedAt: '2026-11-29T09:02:54Z' })],
    questions: [importedQuestion(1, {
      entries: [{ index: 0, question: 'What is ISTIO?', askedAt: '2026-11-28T21:14:00-08:00' }, { index: 1, question: 'And ARM?', askedAt: '2026-11-29T05:14:00.000Z' }],
    })],
    legacy: { migratedAt: '2026-11-29T01:00:00-08:00' },
  }), [])).toEqual([])
  expect(validateImport(request({
    decisions: [importedDecision(1, { raisedAt: '2026-11-29T09:02:54' })],
    questions: [importedQuestion(1, {
      entries: [{ index: 0, question: 'What is ISTIO?' }, { index: 1, question: 'And ARM?', askedAt: '2026-11-29 09:02:54.000Z' }],
    })],
  }), [])).toEqual([
    'D1: raised-at must be an ISO 8601 time with an offset or Z, such as 2026-11-28T21:14:00-08:00.',
    'Q1.1: asked-at must be an ISO 8601 time with an offset or Z, such as 2026-11-28T21:14:00-08:00.',
  ])
})

it('requires entries numbered from 0 under a family and from 1 under a decision', () => {
  expect(validateImport(request({
    next: { decision: 2, qa: 4, log: 1 },
    decisions: [importedDecision(1, { followUps: [{ index: 2, question: 'Why?' }] })],
    questions: [importedQuestion(1), importedQuestion(2, { entries: [{ index: 1, question: 'What is ISTIO?' }] }),
      importedQuestion(3, { entries: [] })],
  }), [])).toEqual([
    "D1's follow-ups are not numbered from 1 in order.",
    "Q2's entries are not numbered from 0 in order.",
    'Q3 has no entries.',
  ])
})

it('requires each counter above every number of its kind, and a valid migration time', () => {
  expect(validateImport(request({ next: { decision: 2, qa: 0, log: 2.5 } }), [])).toEqual([
    'The next decision number 2 is not above D2.',
    'The next question number must be a positive whole number.',
    'The next log number must be a positive whole number.',
  ])
  expect(validateImport(request({ legacy: { migratedAt: 'Nov 29' } }), [])).toEqual([
    'The migration time must be an ISO 8601 time with an offset or Z, such as 2026-11-28T21:14:00-08:00.',
  ])
})
