/** Questions, follow-ups, drops and restores with their notices, the log, and the Q&A seen mark. */
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller/types'
import { expect, it } from 'vitest'
import { DecisionsError, type DecisionsRefusal } from '../../src/host/errors.ts'
import type { DecisionRecord, QaFamilyRecord } from '../../src/host/types.ts'
import { content, one, openStore, START, two } from './store.fixture.ts'

async function refusal(work: Promise<unknown>): Promise<[DecisionsRefusal, string]> {
  const error = await work.then(() => { throw new Error('expected a refusal') }, (thrown: unknown) => thrown)
  if (!(error instanceof DecisionsError)) throw error
  return [error.code, error.message]
}

const delivery = { requestId: brandString<SessionRequestId>('dui-q'), stage: 'recorded' as const }

it('records a question as a family whose entry 0 is the question', async () => {
  const { store, clock } = await openStore()
  const asked = '2026-11-28T05:14:00.000Z'
  const answered = await store.askQuestion(one, {
    question: 'QA: what is ISTIO?', askedAt: asked, askedIn: 'chat', answer: 'A service mesh.', dispatchedTo: 'ignored',
    about: '#10342', origin: { thread: 'Atlas rollout', label: 'Q24' },
  })
  expect(answered).toEqual({
    kind: 'qa', id: answered.id, sessionId: one, number: 1,
    entries: [{ index: 0, question: 'QA: what is ISTIO?', summary: 'QA: what is ISTIO?', askedAt: asked, askedIn: 'chat', answer: 'A service mesh.', answeredAt: START }],
    about: '#10342', state: 'live', links: { origin: { thread: 'Atlas rollout', label: 'Q24' } },
    raisedAt: START, updatedAt: START, history: [{ at: START, by: 'user', what: 'raised' }],
  })
  const later = clock.advance(1000)
  const fromView = await store.askQuestion(one, { question: 'And on ARM?', askedIn: 'view', delivery })
  expect(fromView.entries).toEqual([{ index: 0, question: 'And on ARM?', summary: 'And on ARM?', askedAt: later, askedIn: 'view', delivery }])
  expect(fromView.links).toEqual({})
  const dispatched = await store.askQuestion(one, { question: 'And cost?', askedIn: 'chat', dispatchedTo: 'Sandboxes' })
  expect(dispatched.entries[0]).toMatchObject({ dispatchedTo: 'Sandboxes' })
})

it('numbers follow-ups from 1 under a family and under a decision', async () => {
  const { store, clock } = await openStore()
  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'chat' })
  const decision = await store.raiseDecision(one, content(), {})
  const later = clock.advance(1000)
  const first = await store.addFollowUp(family.id, { question: 'And Envoy?', askedIn: 'view', delivery })
  expect(first.entry).toEqual({ index: 1, question: 'And Envoy?', summary: 'And Envoy?', askedAt: later, askedIn: 'view', delivery })
  expect(first.item).toMatchObject({ kind: 'qa', updatedAt: later, entries: [{ index: 0 }, first.entry] })
  expect(first.item.history.at(-1)).toEqual({ at: later, by: 'user', what: 'follow_up_asked', note: 'Q1.1' })
  expect((await store.addFollowUp(family.id, { question: 'And Linkerd?', askedIn: 'chat' })).entry.index).toBe(2)
  const under = await store.addFollowUp(decision.id, { question: 'Why is it a problem?', askedIn: 'page', answer: 'Only when the policy collapses.' })
  expect(under.entry).toMatchObject({ index: 1, answer: 'Only when the policy collapses.', answeredAt: later })
  expect(under.item).toMatchObject({ kind: 'decision', state: 'open', followUps: [under.entry] })
  expect(under.item.history.at(-1)).toMatchObject({ what: 'follow_up_asked', note: 'D1.1' })
  expect((await store.addFollowUp(decision.id, { question: 'And then?', askedIn: 'chat' })).entry.index).toBe(2)
})

it('answers an entry, or records which thread is working on its answer', async () => {
  const { store, clock } = await openStore()
  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'chat' })
  const dispatched = await store.answerEntry(family.id, 0, { dispatchedTo: 'Sandboxes On AMD Or ARM' }) as QaFamilyRecord
  expect(dispatched.entries[0]).toMatchObject({ dispatchedTo: 'Sandboxes On AMD Or ARM' })
  expect(dispatched.history.at(-1)).toMatchObject({ by: 'thread', what: 'follow_up_dispatched', note: 'Q1' })
  const later = clock.advance(1000)
  const answered = await store.answerEntry(family.id, 0, { answer: 'A service mesh.', dispatchedTo: 'ignored' }) as QaFamilyRecord
  expect(answered.entries[0]).toEqual({ index: 0, question: 'What is ISTIO?', summary: 'What is ISTIO?', askedAt: START, askedIn: 'chat', answer: 'A service mesh.', answeredAt: later })
  expect(answered.history.at(-1)).toEqual({ at: later, by: 'thread', what: 'follow_up_answered', note: 'Q1' })
  const decision = await store.raiseDecision(one, content(), {})
  await store.addFollowUp(decision.id, { question: 'Why?', askedIn: 'view' })
  const under = await store.answerEntry(decision.id, 1, { answer: 'Because.' }) as DecisionRecord
  expect(under.followUps[0]).toMatchObject({ answer: 'Because.', answeredAt: later })
  const sent = await store.setEntryDelivery(decision.id, 1, { ...delivery, stage: 'sent', sentAt: later }) as DecisionRecord
  expect(sent.followUps[0]?.delivery).toEqual({ ...delivery, stage: 'sent', sentAt: later })
  expect(sent.history).toEqual(under.history)
  const read = await store.setEntryDelivery(family.id, 0, { ...delivery, stage: 'read', readAt: later }) as QaFamilyRecord
  expect(read.entries[0]?.delivery?.stage).toBe('read')
})

it('refuses a write to an entry that does not exist, to a log entry, with nothing to record, or to what was dropped', async () => {
  const { store } = await openStore()
  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'chat' })
  await store.addFollowUp(family.id, { question: 'And Envoy?', askedIn: 'chat' })
  const log = await store.log(one, { entryKind: 'call', title: 'Rebased', text: 'Rebased.' })
  const unknown = ['DECISIONS_UNKNOWN_LABEL', 'Q1.7 does not exist in this thread. List items with read_decisions.']
  expect(await refusal(store.answerEntry(family.id, 7, { answer: 'x' }))).toEqual(unknown)
  expect(await refusal(store.setEntryDelivery(family.id, 7, delivery))).toEqual(unknown)
  expect(await refusal(store.drop(family.id, 'user', 7))).toEqual(unknown)
  expect(await refusal(store.restore(family.id, 'user', 7))).toEqual(unknown)
  const logged = ['DECISIONS_UNKNOWN_LABEL', 'S1 is a logged call, not a decision or a question.']
  expect(await refusal(store.addFollowUp(log.id, { question: 'Why?', askedIn: 'chat' }))).toEqual(logged)
  expect(await refusal(store.drop(log.id, 'thread'))).toEqual(logged)
  expect(await refusal(store.answerEntry(family.id, 1, {}))).toEqual(['DECISIONS_INVALID_CONTENT', 'Give answer or dispatched_to.'])
  await store.drop(family.id, 'user', 1)
  expect(await refusal(store.answerEntry(family.id, 1, { answer: 'x' }))).toEqual(['DECISIONS_DROPPED', 'Q1.1 was dropped. Nothing recorded.'])
  await store.drop(family.id, 'user')
  expect(await refusal(store.answerEntry(family.id, 0, { answer: 'x' }))).toEqual(['DECISIONS_ARCHIVED', 'Q1 was dropped. Use restore_question only on explicit user request.'])
  expect(await refusal(store.addFollowUp(family.id, { question: 'More?', askedIn: 'chat' }))).toEqual(['DECISIONS_ARCHIVED', 'Q1 was dropped. Use restore_question only on explicit user request.'])
})

it('drops a family with its follow-ups as a state change, tells the thread once, and restores it', async () => {
  const { store, clock } = await openStore()
  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'chat' })
  await store.addFollowUp(family.id, { question: 'And Envoy?', askedIn: 'chat' })
  await store.addFollowUp(family.id, { question: 'And Linkerd?', askedIn: 'chat' })
  const droppedAt = clock.advance(1000)
  const dropped = await store.drop(family.id, 'user') as QaFamilyRecord
  expect(dropped).toMatchObject({ state: 'dropped', updatedAt: droppedAt })
  expect(dropped.entries).toHaveLength(3)
  expect(dropped.history.at(-1)).toEqual({ at: droppedAt, by: 'user', what: 'dropped' })
  expect(store.readableItem(family.id)).toBe(dropped)
  expect(await store.drop(family.id, 'user')).toBe(dropped)
  expect(store.thread(one)?.notices).toEqual([{ at: droppedAt, what: 'dropped', labels: ['Q1', 'Q1.1', 'Q1.2'] }])
  expect(await store.takeNotices(one)).toEqual([{ at: droppedAt, what: 'dropped', labels: ['Q1', 'Q1.1', 'Q1.2'] }])
  expect(await store.takeNotices(one)).toEqual([])
  const restoredAt = clock.advance(1000)
  const restored = await store.restore(family.id, 'user') as QaFamilyRecord
  expect(restored).toMatchObject({ state: 'live' })
  expect(restored.history.at(-1)).toEqual({ at: restoredAt, by: 'user', what: 'restored' })
  expect(await store.restore(family.id, 'user')).toBe(restored)
  expect(await store.takeNotices(one)).toEqual([{ at: restoredAt, what: 'restored', labels: ['Q1', 'Q1.1', 'Q1.2'] }])
})

it('leaves no trace for the thread when a drop is restored before the thread has seen it', async () => {
  const { store } = await openStore()
  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'chat' })
  const decision = await store.raiseDecision(one, content(), {})
  await store.drop(decision.id, 'user')
  await store.drop(family.id, 'user')
  expect(store.thread(one)?.notices.map(notice => notice.labels)).toEqual([['D1'], ['Q1']])
  await store.restore(family.id, 'user')
  expect(store.thread(one)?.notices.map(notice => `${notice.what} ${notice.labels.join(' ')}`)).toEqual(['dropped D1'])
  await store.restore(decision.id, 'user')
  expect(store.thread(one)?.notices).toEqual([])
  expect(await store.takeNotices(one)).toEqual([])
  expect(await store.takeNotices(two)).toEqual([])
})

it('adds no notice for a drop or a restore the thread recorded itself', async () => {
  const { store } = await openStore()
  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'chat' })
  await store.drop(family.id, 'thread')
  await store.restore(family.id, 'host')
  expect(store.thread(one)?.notices).toEqual([])
  expect((store.readableItem(family.id) as QaFamilyRecord).history.slice(1)).toMatchObject([{ by: 'thread', what: 'dropped' }, { by: 'host', what: 'restored' }])
})

it('drops and restores one follow-up, under a family and under a decision', async () => {
  const { store, clock } = await openStore()
  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'chat' })
  await store.addFollowUp(family.id, { question: 'And Envoy?', askedIn: 'chat' })
  await store.addFollowUp(family.id, { question: 'And Linkerd?', askedIn: 'chat' })
  const at = clock.advance(1000)
  const dropped = await store.drop(family.id, 'user', 1) as QaFamilyRecord
  expect(dropped.state).toBe('live')
  expect(dropped.entries.map(entry => entry.dropped)).toEqual([undefined, { at, by: 'user' }, undefined])
  expect(dropped.history.at(-1)).toEqual({ at, by: 'user', what: 'dropped', note: 'Q1.1', entryIndex: 1 })
  expect(await store.drop(family.id, 'user', 1)).toBe(dropped)
  expect(await store.takeNotices(one)).toEqual([{ at, what: 'dropped', labels: ['Q1.1'] }])
  await store.drop(family.id, 'user')
  expect(await store.takeNotices(one)).toEqual([{ at, what: 'dropped', labels: ['Q1', 'Q1.2'] }])
  await store.restore(family.id, 'user', 0)
  const restored = await store.restore(family.id, 'user', 1) as QaFamilyRecord
  expect(restored.entries.every(entry => entry.dropped === undefined)).toBe(true)
  expect(restored.history.at(-1)).toEqual({ at, by: 'user', what: 'restored', note: 'Q1.1' })
  expect(await store.restore(family.id, 'user', 1)).toBe(restored)
  expect((await store.takeNotices(one)).map(notice => `${notice.what} ${notice.labels.join(' ')}`)).toEqual(['restored Q1 Q1.2', 'restored Q1.1'])
  const decision = await store.raiseDecision(one, content(), {})
  await store.addFollowUp(decision.id, { question: 'Why?', askedIn: 'chat' })
  const under = await store.drop(decision.id, 'thread', 1) as DecisionRecord
  expect(under).toMatchObject({ state: 'open', followUps: [{ dropped: { by: 'thread' } }] })
})

it('restores a decision to the state it was dropped from', async () => {
  const { store } = await openStore()
  const open = await store.raiseDecision(one, content(), {})
  await store.addFollowUp(open.id, { question: 'Why?', askedIn: 'chat' })
  const answered = await store.raiseDecision(one, content(), {})
  await store.recordAnswer(answered.id, { words: 'A', options: ['A'], givenIn: 'view' })
  const closed = await store.raiseDecision(one, content(), {})
  await store.closeDecision(closed.id, 'withdrawn', 'Not needed.')
  await store.drop(open.id, 'thread', 1)
  for (const item of [open, answered]) {
    const dropped = await store.drop(item.id, 'user') as DecisionRecord
    expect(dropped.state).toBe('dropped')
    expect(dropped.answers).toHaveLength(item === answered ? 1 : 0)
  }
  expect((await store.restore(open.id, 'user') as DecisionRecord).state).toBe('open')
  expect((await store.restore(answered.id, 'user') as DecisionRecord).state).toBe('answered')
  expect(await store.restore(closed.id, 'user')).toMatchObject({ state: 'open', stateNote: 'Restored from the archive.' })
  expect(store.thread(one)?.notices).toEqual([{ at: START, what: 'restored', labels: ['D3'] }])
})

it('logs a call or an instruction on the S sequence', async () => {
  const { store, clock } = await openStore()
  const call = await store.log(one, { entryKind: 'call', title: 'Rebased on main', text: 'Rebased.' })
  expect(call).toEqual({
    kind: 'log', id: call.id, sessionId: one, number: 1, entryKind: 'call', title: 'Rebased on main', text: 'Rebased.', at: START, loggedAt: START,
  })
  const later = clock.advance(1000)
  const instruction = await store.log(one, {
    entryKind: 'instruction', title: 'No force pushes', text: 'never force push', reason: 'Policy.', at: START, replaces: 1,
  })
  expect(instruction).toMatchObject({ number: 2, entryKind: 'instruction', reason: 'Policy.', at: START, replaces: 1, loggedAt: later })
})

it('records when the user last opened the Q&A view', async () => {
  const { store, clock } = await openStore()
  await store.markQaSeen(one)
  expect(store.thread(one)).toMatchObject({ enabled: false, qaSeenAt: START })
  const later = clock.advance(1000)
  await store.markQaSeen(one)
  expect(store.thread(one)?.qaSeenAt).toBe(later)
})

it('tells subscribers of every stored change in write order until they unsubscribe', async () => {
  const { store } = await openStore()
  const seen: string[] = []
  const off = store.onChange((change) => {
    const item = change.item ?? change.archivedItem
    seen.push(change.thread === undefined ? `item ${item?.kind} ${item?.number}` : `thread ${change.thread.next.qa}`)
  })
  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'chat' })
  await store.drop(family.id, 'user')
  expect(seen).toEqual(['thread 2', 'item qa 1', 'item qa 1', 'thread 2'])
  off()
  await store.restore(family.id, 'user')
  expect(seen).toHaveLength(4)
})

it('accepts image-only answers directly in askQuestion and answerEntry', async () => {
  const { store } = await openStore()
  const img = { attachmentId: `sha256:${'a'.repeat(64)}`, mediaType: 'image/png', bytes: 4, width: 2, height: 2 } as never
  const first = await store.askQuestion(one, { question: 'Show?', askedIn: 'chat', answerImages: [img] })
  expect(first.entries[0]).toMatchObject({ answer: '', answerImages: [img], answeredAt: START })
  const second = await store.askQuestion(one, { question: 'Later?', askedIn: 'chat' })
  const answered = await store.answerEntry(second.id, 0, { answerImages: [img] }) as QaFamilyRecord
  expect(answered.entries[0]).toMatchObject({ answer: '', answerImages: [img], answeredAt: START })
})
