import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { fixture, LATER, NOW, seedDecision, T0 } from './tools-a.fixture.ts'

const sessionId = SessionId('root')
const askedAt = '2026-11-28T21:14:00-08:00'

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) }) })
afterEach(() => { vi.useRealTimers() })

async function setup() {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId })).agent
  return {
    ...f,
    root,
    write: ({ question, ...rest }: Record<string, unknown>) =>
      'id' in rest ? f.run('answer_question', rest, root) : f.run('record_question', question === undefined ? rest : { words: question, ...rest }, root),
    ask: (question = 'What is ISTIO?') => f.store.askQuestion(sessionId, { question, askedIn: 'chat' }),
    followUp: (id: Parameters<typeof f.store.addFollowUp>[0]) =>
      f.store.addFollowUp(id, { question: 'And on ARM?', askedIn: 'chat' }),
  }
}

it('records a top-level question with its answer, about and relay origin', async () => {
  const f = await setup()
  expect(await f.write({
    question: '  What is ISTIO?\n', asked_at: askedAt, answer: 'A service mesh.', about: '#10342',
    origin: { thread: 'Atlas rollout', label: 'Q10' },
  })).toBe('Q1 recorded with its answer.')
  expect(f.store.items(sessionId)[0]).toMatchObject({
    kind: 'qa', number: 1, about: '#10342', links: { origin: { thread: 'Atlas rollout', label: 'Q10' } },
    entries: [{
      index: 0, question: '  What is ISTIO?\n', askedAt: T0, askedIn: 'relay', answer: 'A service mesh.', answeredAt: T0,
    }],
  })
})

it('records a question dispatched without an answer', async () => {
  const f = await setup()
  expect(await f.write({ question: 'And on ARM?', asked_at: LATER, dispatched_to: 'Sandboxes On ARM' })).toBe('Q1 recorded.')
  expect(f.store.items(sessionId)[0]).toMatchObject({
    entries: [{ question: 'And on ARM?', askedAt: LATER, askedIn: 'chat', dispatchedTo: 'Sandboxes On ARM' }],
  })
})

it('records follow-ups under a family and a decision', async () => {
  const f = await setup()
  const family = await f.ask()
  const decision = await seedDecision(f.store, sessionId)
  expect(await f.write({ under: 'q1', question: 'And on ARM?', asked_at: askedAt, answer: 'One node.' }))
    .toBe('Q1.1 recorded with its answer.')
  expect(await f.write({ under: 'D1', question: 'Why is it a problem?', asked_at: askedAt, dispatched_to: 'Atlas rollout' }))
    .toBe('D1.1 recorded.')
  expect(f.store.item(family.id)).toMatchObject({ entries: [{ index: 0 }, { index: 1, answer: 'One node.' }] })
  expect(f.store.item(decision.id)).toMatchObject({
    followUps: [{ index: 1, question: 'Why is it a problem?', dispatchedTo: 'Atlas rollout' }],
  })
})

it('answers a top-level question and a decision follow-up, and marks another entry dispatched', async () => {
  const f = await setup()
  const family = await f.ask()
  await f.followUp(family.id)
  const decision = await seedDecision(f.store, sessionId)
  await f.followUp(decision.id)
  expect(await f.write({ id: 'q1', answer: 'A service mesh.' })).toBe(
    'Q1 answered (the question itself). Still unanswered: Q1.1 "And on ARM?". '
    + 'If this was meant for it, call answer_question again with id Q1.1 and re-answer Q1.',
  )
  expect(await f.write({ id: 'Q1.1', dispatched_to: 'Sandboxes On AMD Or ARM' }))
    .toBe('Q1.1 marked as dispatched to "Sandboxes On AMD Or ARM".')
  expect(await f.write({ id: 'd1.1', answer: 'Only in the fallback.' })).toBe('D1.1 answered.')
  expect(f.store.item(family.id)).toMatchObject({
    entries: [{ answer: 'A service mesh.' }, { dispatchedTo: 'Sandboxes On AMD Or ARM' }],
  })
  expect(f.store.item(decision.id)).toMatchObject({ followUps: [{ answer: 'Only in the fallback.' }] })
})

it('refuses an existing entry without exactly one outcome', async () => {
  const f = await setup()
  await f.ask()
  await expect(f.write({ id: 'Q1', answer: 'One.', dispatched_to: 'Atlas rollout' })).rejects.toMatchObject({
    code: 'DECISIONS_INVALID_CONTENT', message: 'Give answer or dispatched_to, not both.',
  })
  await expect(f.write({ id: 'Q1' })).rejects.toMatchObject({
    code: 'DECISIONS_INVALID_CONTENT', message: 'Give answer or dispatched_to.',
  })
  expect(f.store.items(sessionId)[0]).toMatchObject({ entries: [{ question: 'What is ISTIO?' }] })
  expect(f.store.items(sessionId)[0]).not.toHaveProperty('entries[0].answer')
})

it('refuses a new question without its required fields or with a bad time', async () => {
  const f = await setup()
  await expect(f.write({})).rejects.toThrow('missing required property "words"')
  await expect(f.write({ question: 'Why?' })).rejects.toThrow('missing required property "asked_at"')
  await expect(f.write({ question: ' ', asked_at: askedAt })).rejects.toMatchObject({
    code: 'DECISIONS_INVALID_CONTENT', message: 'record_question needs words: the user\'s question verbatim, or images.',
  })
  await expect(f.write({ question: 'Why?', asked_at: askedAt, answer: 'x', dispatched_to: 'y' })).rejects.toThrow('Give answer or dispatched_to, not both.')
  await expect(f.write({ question: 'Why?', asked_at: 'last night' }))
    .rejects.toThrow('asked_at must be an ISO 8601 time with an offset or Z, such as 2026-11-28T21:14:00-08:00. Nothing recorded.')
  expect(f.store.items(sessionId)).toEqual([])
})

it('refuses labels that are not entries or parents', async () => {
  const f = await setup()
  const family = await f.ask()
  await f.followUp(family.id)
  await seedDecision(f.store, sessionId)
  await f.store.log(sessionId, { entryKind: 'call', title: 'Rebased', text: 'Rebased on main.' })
  await expect(f.write({ id: 'S1', answer: 'No.' })).rejects.toMatchObject({
    code: 'DECISIONS_UNKNOWN_LABEL', message: 'S1 is not a question or follow-up. List items with read_decisions.',
  })
  await expect(f.write({ id: 'D1', answer: 'No.' })).rejects.toThrow('D1 has no unanswered follow-up.')
  await expect(f.write({ under: 'S1', question: 'Why?', asked_at: askedAt })).rejects.toThrow(
    'S1 is not a question or follow-up. List items with read_decisions.',
  )
  await expect(f.write({ under: 'Q1.1', question: 'Why?', asked_at: askedAt })).rejects.toThrow(
    'Q1.1 is not a question or follow-up. List items with read_decisions.',
  )
  await expect(f.write({ id: 'Q9', answer: 'No.' })).rejects.toThrow(
    'Q9 does not exist in this thread. The unanswered questions of this thread are Q1, Q1.1.',
  )
})

it('refuses dropped families, entries and decision follow-ups with the drop time', async () => {
  const f = await setup()
  const family = await f.ask()
  await f.followUp(family.id)
  await f.store.drop(family.id, 'thread', 1)
  await expect(f.write({ id: 'Q1.1', answer: 'No.' })).rejects.toMatchObject({
    code: 'DECISIONS_DROPPED', message: 'Q1.1 was dropped Nov 28, 9:14 PM PST. Nothing recorded.',
  })
  await f.store.drop(family.id, 'thread')
  await expect(f.write({ id: 'Q1', answer: 'No.' })).rejects.toThrow('Q1 is archived: the user removed it. Only the user can restore it.')
  await expect(f.write({ under: 'Q1', question: 'Why?', asked_at: askedAt }))
    .rejects.toThrow('Q1 is archived: the user removed it. Only the user can restore it.')
  const decision = await seedDecision(f.store, sessionId)
  await f.followUp(decision.id)
  await f.store.drop(decision.id, 'thread')
  await expect(f.write({ id: 'D1.1', answer: 'No.' }))
    .rejects.toThrow('D1.1 is archived: the user removed it. Only the user can restore it.')
})

it('refuses a new question under a legacy dropped family', async () => {
  const f = await setup()
  const family = await f.ask()
  const domain = Reflect.get(f.store, 'domain')
  await domain.table('items').put(family.id, { ...family, state: 'dropped' })
  await expect(f.write({ under: 'Q1', question: 'Why?', asked_at: askedAt }))
    .rejects.toThrow('Q1 was dropped Nov 28, 9:14 PM PST. Nothing recorded.')
})

it('appends a user drop notice once to a successful result', async () => {
  const f = await setup()
  const family = await f.ask()
  await f.store.drop(family.id, 'user')
  expect(await f.write({ question: 'Next question?', asked_at: askedAt, answer: 'Next answer.' }))
    .toBe('Q2 recorded with its answer.\n\nSince your last call: the user dropped Q1 (Nov 28, 9:14 PM PST).')
  expect(await f.write({ question: 'One more?', asked_at: askedAt })).toBe('Q3 recorded.')
})
