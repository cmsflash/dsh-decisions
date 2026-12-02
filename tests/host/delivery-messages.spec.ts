/** The exact text a thread reads for each action the user takes in a view. */
import { expect, it } from 'vitest'
import { answerMessage, askMessage, entered, followUpMessage, stopMessage } from '../../src/host/messages.ts'
import type { DecisionAnswer, QaEntry, QaFamilyRecord, ThreadRecord } from '../../src/host/index.ts'
import { content, one, openStore } from './store.fixture.ts'

async function seeded() {
  const { store, clock } = await openStore()
  const raised = await store.raiseDecision(one, content({
    options: [{ text: 'Post the reply and resolve his "thread".' }, { text: 'Leave it.' }],
  }), {})
  const item = await store.rewriteDecision(raised.id, { title: 'Rin on #7913' }, {})
  const thread: ThreadRecord = store.threadOrDefault(one)
  const answer = (overrides: Partial<DecisionAnswer> = {}): DecisionAnswer => ({
    id: 'dua_1' as DecisionAnswer['id'], at: clock.now(), words: 'A', options: ['A'], revision: 2, givenIn: 'view', ...overrides,
  })
  const entry = (overrides: Partial<QaEntry> = {}): QaEntry => ({
    index: 2, question: 'Why is it a problem?', askedAt: clock.now(), askedIn: 'view', ...overrides,
  })
  const family: QaFamilyRecord = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'view' })
  return { item, thread, answer, entry, family }
}

it('sends a clicked letter bare and typed words between quotes exactly as entered, under the thread\'s own letter', async () => {
  const { item, thread, answer } = await seeded()
  expect(answerMessage(item, answer(), thread)).toBe('D1: A')
  expect(answerMessage(item, answer({ words: 'A + B', options: ['A', 'B'] }), thread)).toBe('D1: A + B')
  expect(answerMessage(item, answer({ words: 'B, and restack and smoke', options: [], givenIn: 'page' }), thread)).toBe('D1: "B, and restack and smoke"')
  expect(answerMessage(item, answer({ words: 'Say "no"\n  and wait ', options: [] }), thread)).toBe('D1: "Say "no"\n  and wait "')
  expect(answerMessage(item, answer(), { ...thread, letters: { ...thread.letters, decision: 'T' } })).toBe('T1: A')
})

it('sends a follow-up under its parent\'s id without the follow-up\'s number, whatever the parent\'s state', async () => {
  const { item, thread, entry, family } = await seeded()
  expect(followUpMessage(item, entry(), thread)).toBe('D1 follow-up: "Why is it a problem?"')
  expect(followUpMessage({ ...item, state: 'answered' }, entry({ askedIn: 'page' }), thread)).toBe('D1 follow-up: "Why is it a problem?"')
  expect(followUpMessage(family, entry({ index: 3, question: 'And on "ARM"?' }), thread)).toBe('Q1 follow-up: "And on "ARM"?"')
  expect(followUpMessage(family, entry(), { ...thread, letters: { ...thread.letters, qa: 'P' } })).toBe('P1 follow-up: "Why is it a problem?"')
})

it('sends the Q&A input\'s text as QA and the quoted text, with no number', () => {
  expect(askMessage('What is ISTIO?')).toBe('QA: "What is ISTIO?"')
  expect(askMessage('1. Why "red"?\n2. And on ARM?')).toBe('QA: "1. Why "red"?\n2. And on ARM?"')
  expect(entered('')).toBe('""')
})

it('retracts a read answer by its letters, or by the typed words between quotes', async () => {
  const { item, thread, answer } = await seeded()
  expect(stopMessage(item, answer(), thread)).toBe('D1 retracted from A')
  expect(stopMessage(item, answer({ words: 'A and D', options: ['A', 'D'] }), thread)).toBe('D1 retracted from A + D')
  expect(stopMessage(item, answer({ words: 'Use GitHub directly', options: [] }), thread)).toBe('D1 retracted from "Use GitHub directly"')
})
