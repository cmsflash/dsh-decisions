/** What an import marks as seen, what a drop keeps of the user's words, and which answers the store takes as corrections. */
import { expect, it } from 'vitest'
import { renderItem } from '../../src/host/render.ts'
import { summaryOf } from '../../src/host/summary.ts'
import type { DecisionRecord, QaFamilyRecord, StoreChange } from '../../src/host/index.ts'
import { content, one, openStore, START } from './store.fixture.ts'

const TIME_ZONE = 'America/Los_Angeles'
const SAID_AT = '2026-11-29T08:30:00.000Z'

it('marks the answers of an imported thread as seen', async () => {
  const { store, clock } = await openStore()
  const result = await store.importThread({
    sessionId: one, next: { decision: 1, qa: 2, log: 1 }, decisions: [],
    questions: [{ number: 1, entries: [{ index: 0, question: 'Q?', askedAt: '2026-11-20T05:14:00.000Z', answer: 'A.' }] }],
    legacy: { migratedAt: START },
  })
  expect(result.outcome).toBe('imported')
  expect(store.thread(one)?.qaSeenAt).toBe(START)
  const family = store.items(one)[0]!
  expect(summaryOf(family, store.threadOrDefault(one)).unseenAnswer).toBe(false)
  clock.advance(1000)
  const asked = await store.addFollowUp(family.id, { question: 'And now?', askedIn: 'view' })
  await store.answerEntry(family.id, asked.entry.index, { answer: 'Later.' })
  expect(summaryOf(store.items(one)[0]!, store.threadOrDefault(one)).unseenAnswer).toBe(true)
})

it('tells followers which items a failed import took back', async () => {
  const { store } = await openStore()
  const changes: StoreChange[] = []
  let puts = 0
  store.onChange((change) => {
    changes.push(change)
    if (change.item !== undefined && ++puts === 2) throw new Error('listener failed')
  })
  await expect(store.importThread({
    sessionId: one, next: { decision: 1, qa: 3, log: 1 }, decisions: [],
    questions: [1, 2].map(number => ({ number, entries: [{ index: 0, question: `Q${number}?` }] })),
    legacy: { migratedAt: START },
  })).rejects.toThrow('listener failed')
  const put = changes.flatMap(change => change.item === undefined ? [] : [change.item.id])
  expect(changes.flatMap(change => change.removedItem === undefined ? [] : [change.removedItem.id])).toEqual(put)
  expect(put).toHaveLength(2)
  expect(store.items(one)).toEqual([])
})

it('keeps the user\'s words and their time on the history entry of a drop, for an item and for one follow-up', async () => {
  const { store } = await openStore()
  const thread = (): ReturnType<typeof store.threadOrDefault> => store.threadOrDefault(one)
  const decision = await store.raiseDecision(one, content(), {})
  await store.addFollowUp(decision.id, { question: 'Why?', askedIn: 'chat' })
  const said = { words: 'D1.1: drop that,\nit is moot', at: SAID_AT }
  const entryDropped = await store.drop(decision.id, 'thread', 1, said) as DecisionRecord
  expect(entryDropped.followUps[0]!.dropped).toEqual({ at: SAID_AT, by: 'thread' })
  expect(entryDropped.history.at(-1)).toEqual({ at: SAID_AT, by: 'thread', what: 'dropped', note: said.words, entryIndex: 1 })
  expect(renderItem(entryDropped, thread(), TIME_ZONE)).toContain('Why? Dropped Nov 29, 12:30 AM PST: "D1.1: drop that, it is moot".')

  const dropped = await store.drop(decision.id, 'thread', undefined, { words: 'D1: Drop' }) as DecisionRecord
  expect(dropped).toMatchObject({ state: 'dropped', droppedFrom: 'open' })
  expect(dropped.history.at(-1)).toEqual({ at: START, by: 'thread', what: 'dropped', note: 'D1: Drop' })
  expect(renderItem(dropped, thread(), TIME_ZONE)).toContain('State: dropped Nov 29, 1:00 AM PST: "D1: Drop", revision 1.')
  const restored = await store.restore(decision.id, 'user') as DecisionRecord
  expect(restored.state).toBe('open')
  expect(restored).not.toHaveProperty('droppedFrom')

  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'chat' })
  const gone = await store.drop(family.id, 'thread', undefined, said) as QaFamilyRecord
  expect(gone.history.at(-1)).toEqual({ at: SAID_AT, by: 'thread', what: 'dropped', note: said.words })
  expect(renderItem(gone, thread(), TIME_ZONE).split('\n')[0]).toBe('Archived Nov 29, 1:00 AM PST (dropped).')
})

it('shows no words for a drop the user made in a view, and restores a decision to the state it was dropped from', async () => {
  const { store, domain } = await openStore()
  const thread = store.threadOrDefault(one)
  const decision = await store.raiseDecision(one, content(), {})
  await store.recordAnswer(decision.id, { words: 'A', options: ['A'], givenIn: 'chat' })
  const dropped = await store.drop(decision.id, 'user') as DecisionRecord
  expect(dropped).toMatchObject({ state: 'dropped', droppedFrom: 'answered' })
  expect(dropped.history.at(-1)).toEqual({ at: START, by: 'user', what: 'dropped' })
  expect(renderItem(dropped, thread, TIME_ZONE)).toContain('State: dropped Nov 29, 1:00 AM PST, revision 1.')
  expect(await store.restore(decision.id, 'user')).toMatchObject({ state: 'answered' })
  const closed = await store.raiseDecision(one, content(), {})
  const closedArchived = await store.closeDecision(closed.id, 'moot', 'Gone.')
  await domain.table('archive').put(closed.id, {
    ...closedArchived, state: 'dropped', droppedFrom: 'closed', archivedAt: closedArchived.updatedAt, archivedReason: 'dropped',
  })
  const restoredClosed = await store.restore(closed.id, 'user') as DecisionRecord
  expect(restoredClosed).toMatchObject({ state: 'closed', closeReason: 'moot' })
  const { droppedFrom, ...unmarked } = restoredClosed
  expect(droppedFrom).toBeUndefined()
  await domain.table('archive').put(unmarked.id, {
    ...unmarked, state: 'dropped', archivedAt: closedArchived.updatedAt, archivedReason: 'dropped',
  })
  expect(await store.restore(closed.id, 'user')).toMatchObject({ state: 'open' })
  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'chat' })
  await store.addFollowUp(family.id, { question: 'And Envoy?', askedIn: 'chat' })
  const entryDropped = await store.drop(family.id, 'user', 1) as QaFamilyRecord
  expect(renderItem(entryDropped, thread, TIME_ZONE)).toContain('And Envoy? Dropped Nov 29, 1:00 AM PST.')
})

it('takes a second answer only as a correction, and never once a consequence is recorded', async () => {
  const { store } = await openStore()
  const decision = await store.raiseDecision(one, content(), {})
  await store.recordAnswer(decision.id, { words: 'B', options: ['B'], givenIn: 'chat' })
  await expect(store.recordAnswer(decision.id, { words: 'A', options: ['A'], givenIn: 'view' }))
    .rejects.toMatchObject({ code: 'DECISIONS_NOT_OPEN' })
  const corrected = await store.recordAnswer(decision.id, { words: 'A actually', options: ['A'], givenIn: 'chat', correction: true })
  expect(corrected.item.answers.map(answer => answer.words)).toEqual(['B', 'A actually'])
  expect(corrected.item.answers.at(-1)).toBe(corrected.answer)
  await store.setConsequence(decision.id, 'acting', 'Posting.')
  await expect(store.recordAnswer(decision.id, { words: 'B again', options: ['B'], givenIn: 'chat', correction: true }))
    .rejects.toMatchObject({ code: 'DECISIONS_NOT_OPEN' })
})
