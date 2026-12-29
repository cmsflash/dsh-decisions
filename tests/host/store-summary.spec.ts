/** Catalog rows: whose move an item is in every state, and what a thread's row carries. */
import { expect, it } from 'vitest'
import { moveOf, summaryOf, threadSummaryOf, threadView } from '../../src/host/summary.ts'
import type { ThreadRecord } from '../../src/host/types.ts'
import { content, one, openStore, START, two } from './store.fixture.ts'

it('gives an open decision to the user, to the thread while a follow-up is unanswered, and to a report while one works on it', async () => {
  const { store } = await openStore()
  const decision = await store.raiseDecision(one, content(), {})
  expect(moveOf(decision)).toBe('user')
  const { item: asked } = await store.addFollowUp(decision.id, { question: 'Why?', askedIn: 'view' })
  expect(moveOf(asked)).toBe('thread')
  expect(moveOf(await store.answerEntry(decision.id, 1, { dispatchedTo: 'Sandboxes' }))).toBe('report')
  expect(moveOf(await store.answerEntry(decision.id, 1, { answer: 'Because.' }))).toBe('user')
  await store.addFollowUp(decision.id, { question: 'And then?', askedIn: 'view' })
  expect(moveOf(await store.drop(decision.id, 'user', 2))).toBe('user')
  expect(moveOf(await store.rewriteDecision(decision.id, {}, { waitingOn: 'Atlas rollout' }))).toBe('report')
  const projected = summaryOf(store.item(decision.id)!, store.thread(one)!)
  expect(projected).toMatchObject({ move: 'report' })
  expect(moveOf(projected!)).toBe('report')
})

it('gives an answered decision to the thread until it reports done, and a settled one to nobody', async () => {
  const { store } = await openStore()
  const decision = await store.raiseDecision(one, content(), {})
  expect(moveOf((await store.recordAnswer(decision.id, { words: 'A', options: ['A'], givenIn: 'view' })).item)).toBe('thread')
  expect(moveOf(await store.setConsequence(decision.id, 'acting', 'Posting.'))).toBe('thread')
  expect(moveOf(await store.setConsequence(decision.id, 'done', 'Posted.'))).toBe('none')
  await expect(store.addFollowUp(decision.id, { question: 'Can you reverse it?', askedIn: 'view' }))
    .rejects.toMatchObject({ code: 'DECISIONS_ARCHIVED' })
  await store.restore(decision.id, 'user')
  expect(moveOf((await store.addFollowUp(decision.id, { question: 'Can you reverse it?', askedIn: 'view' })).item)).toBe('thread')
  expect(moveOf(await store.answerEntry(decision.id, 1, { answer: 'Reversed.' }))).toBe('user')
  await store.addFollowUp(decision.id, { question: 'Sure?', askedIn: 'view' })
  expect(moveOf(await store.drop(decision.id, 'user'))).toBe('none')
  const closed = await store.raiseDecision(one, content(), {})
  expect(moveOf(await store.closeDecision(closed.id, 'moot', 'Gone.'))).toBe('none')
  await expect(store.addFollowUp(closed.id, { question: 'Why gone?', askedIn: 'view' }))
    .rejects.toMatchObject({ code: 'DECISIONS_ARCHIVED' })
  expect(moveOf(await store.log(one, { entryKind: 'call', title: 'Rebased', text: 'Rebased.' }))).toBe('none')
})

it('gives a question to the thread while an entry is unanswered, to a report when every pending entry is dispatched', async () => {
  const { store } = await openStore()
  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'view' })
  expect(moveOf(family)).toBe('thread')
  expect(moveOf(await store.answerEntry(family.id, 0, { dispatchedTo: 'Sandboxes' }))).toBe('report')
  expect(moveOf((await store.addFollowUp(family.id, { question: 'And Envoy?', askedIn: 'view' })).item)).toBe('thread')
  expect(moveOf(await store.drop(family.id, 'user', 1))).toBe('report')
  expect(moveOf(await store.answerEntry(family.id, 0, { answer: 'A service mesh.' }))).toBe('none')
  await store.restore(family.id, 'user', 1)
  expect(moveOf(await store.drop(family.id, 'user'))).toBe('none')
})

it('gives a closed decision to the thread while one of its follow-ups is unanswered', async () => {
  const { store } = await openStore()
  const item = await store.raiseDecision(one, content(), {})
  await store.addFollowUp(item.id, { question: 'Still open?', askedIn: 'view' })
  expect(moveOf(await store.closeDecision(item.id, 'moot', 'Closed with a pending follow-up.'))).toBe('thread')
})

it('projects each kind of item to its catalog row', async () => {
  const { store, clock } = await openStore()
  const thread: ThreadRecord = { ...await store.enable(one, 'skill'), letters: { decision: 'T', qa: 'P', log: 'S' } }
  const decision = await store.raiseDecision(one, content(), { urgency: { tier: 'now' } })
  expect(summaryOf(decision, thread)).toEqual({
    id: decision.id, sessionId: one, kind: 'decision', number: 1, label: 'T1', title: 'Where the arm64 base images are stored',
    summary: 'Where the arm64 base images are stored', state: 'open', move: 'user', urgency: 'now', raisedAt: START, updatedAt: START,
  })
  const later = clock.advance(1000)
  const plain = await store.raiseDecision(one, content(), {})
  expect(summaryOf((await store.recordAnswer(plain.id, { words: 'A', options: ['A'], givenIn: 'view' })).item, thread)).toEqual({
    id: plain.id, sessionId: one, kind: 'decision', number: 2, label: 'T2', title: 'Where the arm64 base images are stored',
    summary: 'Where the arm64 base images are stored', state: 'answered', move: 'thread', raisedAt: later, updatedAt: later,
  })
  const long = `What   is\nISTIO? ${'x'.repeat(200)}`
  const family = await store.askQuestion(one, { question: long, askedIn: 'view' })
  expect(summaryOf(family, thread)).toEqual({
    id: family.id, sessionId: one, kind: 'qa', number: 1, label: 'P1', title: `What is ISTIO? ${'x'.repeat(145)}`,
    summary: `What is ISTIO? ${'x'.repeat(200)}`, state: 'live', move: 'thread', unseenAnswer: false, raisedAt: later, updatedAt: later,
  })
  const log = await store.log(one, { entryKind: 'call', title: 'Rebased on main', text: 'Rebased.', at: START })
  expect(summaryOf(log, thread)).toEqual({
    id: log.id, sessionId: one, kind: 'log', number: 1, label: 'S1', title: 'Rebased on main', state: 'logged', move: 'none',
    raisedAt: later, updatedAt: later,
  })
})

it('marks a question unseen while it holds an answer newer than the last time the Q&A view was opened', async () => {
  const { store, clock } = await openStore()
  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'view' })
  const unseen = () => summaryOf(store.readableItem(family.id)!, store.threadOrDefault(one)).unseenAnswer
  expect(unseen()).toBe(false)
  await store.answerEntry(family.id, 0, { answer: 'A service mesh.' })
  expect(unseen()).toBe(true)
  clock.advance(1000)
  await store.markQaSeen(one)
  expect(unseen()).toBe(false)
  await store.addFollowUp(family.id, { question: 'And Envoy?', askedIn: 'view' })
  clock.advance(1000)
  await store.answerEntry(family.id, 1, { answer: 'A proxy.' })
  expect(unseen()).toBe(true)
  await store.drop(family.id, 'user', 1)
  expect(unseen()).toBe(false)
  await store.restore(family.id, 'user', 1)
  await store.drop(family.id, 'user')
  expect(unseen()).toBe(false)
})

it('projects a thread record to its catalog row and reads a thread in full', async () => {
  const { store } = await openStore()
  expect(threadView(store, one)).toEqual({ thread: null, items: [] })
  const decision = await store.raiseDecision(one, content(), {})
  await store.raiseDecision(two, content(), {})
  const bare = { sessionId: one, enabled: false, letters: { decision: 'D', qa: 'Q', log: 'S' } }
  expect(threadView(store, one)).toEqual({ thread: bare, items: [decision] })
  await store.enable(one, 'view')
  await store.markQaSeen(one)
  const legacy = { migratedAt: START, decisionsPath: '/w/decisions.md' }
  expect(threadSummaryOf({ ...store.threadOrDefault(one), legacy })).toEqual({ ...bare, enabled: true, qaSeenAt: START, legacy })
})
