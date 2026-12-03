import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { fixture, NOW, seedDecision } from './tools-a.fixture.ts'

const sessionId = SessionId('root')

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) }) })
afterEach(() => { vi.useRealTimers() })

async function setup() {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId })).agent
  return {
    ...f,
    root,
    drop: (args: object) => f.run('drop_items', args, root),
    ask: () => f.store.askQuestion(sessionId, { question: 'What is ISTIO?', askedIn: 'chat' }),
    followUp: (id: Parameters<typeof f.store.addFollowUp>[0], question = 'And on ARM?') =>
      f.store.addFollowUp(id, { question, askedIn: 'chat' }),
  }
}

it('drops a family with its follow-ups and a decision in one call', async () => {
  const f = await setup()
  const family = await f.ask()
  await f.followUp(family.id)
  await f.followUp(family.id, 'And on Intel?')
  const decision = await seedDecision(f.store, sessionId)
  expect(await f.drop({ ids: ['q1', 'd1'], words: 'Drop Q1 and D1', at: '2026-11-28T21:14:00-08:00' }))
    .toBe('Dropped Q1 (with Q1.1, Q1.2) and D1.')
  const dropped = { at: '2026-11-29T05:14:00.000Z', by: 'thread', what: 'dropped', note: 'Drop Q1 and D1' }
  expect(f.store.readableItem(family.id)).toMatchObject({ state: 'dropped', history: [{}, {}, {}, dropped] })
  expect(f.store.readableItem(decision.id)).toMatchObject({ state: 'dropped', history: [{}, dropped] })
  expect(await f.run('read_decisions', { id: 'D1' }, f.root)).toContain('State: dropped Nov 28, 9:14 PM PST: "Drop Q1 and D1", revision 1.')
  expect(f.store.thread(sessionId)?.notices).toEqual([])
})

it('drops one follow-up and a family without follow-ups', async () => {
  const f = await setup()
  const first = await f.ask()
  const second = await f.ask()
  await f.followUp(second.id)
  expect(await f.drop({ ids: ['Q1'], words: 'Drop Q1' })).toBe('Dropped Q1.')
  expect(await f.drop({ ids: ['Q2.1'], words: 'Drop Q2.1' })).toBe('Dropped Q2.1.')
  expect(f.store.readableItem(first.id)).toMatchObject({ state: 'dropped' })
  expect(f.store.readableItem(second.id)).toMatchObject({
    state: 'live', entries: [{}, { dropped: { by: 'thread' } }], history: [{}, {}, { what: 'dropped', note: 'Drop Q2.1', entryIndex: 1 }],
  })
})

it('does not name an already dropped follow-up in the family cascade', async () => {
  const f = await setup()
  const family = await f.ask()
  await f.followUp(family.id)
  await f.followUp(family.id, 'And on Intel?')
  await f.store.drop(family.id, 'thread', 1)
  expect(await f.drop({ ids: ['Q1'], words: 'Drop Q1' })).toBe('Dropped Q1 (with Q1.2).')
})

it('resolves every label before writing and refuses logged calls without partial drops', async () => {
  const f = await setup()
  const decision = await seedDecision(f.store, sessionId)
  await expect(f.drop({ ids: ['D1', 'Q99'], words: 'Drop both' })).rejects.toMatchObject({
    code: 'DECISIONS_UNKNOWN_LABEL', message: 'Q99 does not exist in this thread. List items with read_decisions.',
  })
  expect(f.store.readableItem(decision.id)).toMatchObject({ state: 'open' })
  await f.store.log(sessionId, { entryKind: 'call', title: 'Rebased', text: 'Rebased on main.' })
  await expect(f.drop({ ids: ['D1', 'S1'], words: 'Drop both' })).rejects.toMatchObject({
    code: 'DECISIONS_UNKNOWN_LABEL', message: 'S1 is a logged call, not a decision or a question.',
  })
  expect(f.store.readableItem(decision.id)).toMatchObject({ state: 'open' })
})

it('refuses an empty bundle, missing words and a bad time before writing', async () => {
  const f = await setup()
  const family = await f.ask()
  await expect(f.drop({ ids: [], words: 'Drop nothing' })).rejects.toMatchObject({
    code: 'DECISIONS_INVALID_CONTENT', message: 'Give at least one label to drop.',
  })
  await expect(f.drop({ ids: ['Q1'] })).rejects.toMatchObject({ code: 'INVALID_ARGS' })
  await expect(f.drop({ ids: ['Q1'], words: '  ' })).rejects.toThrow('drop_items needs words: the user\'s message verbatim.')
  await expect(f.drop({ ids: ['Q1'], words: 'Drop Q1', at: 'last night' }))
    .rejects.toThrow('at must be an ISO 8601 time with an offset or Z, such as 2026-11-28T21:14:00-08:00. Nothing recorded.')
  expect(f.store.readableItem(family.id)).toMatchObject({ state: 'live' })
})

it('reports fresh drops together with already dropped ones', async () => {
  const f = await setup()
  const family = await f.ask()
  await f.followUp(family.id)
  await f.store.drop(family.id, 'thread', 1)
  await seedDecision(f.store, sessionId)
  expect(await f.drop({ ids: ['D1', 'Q1.1'], words: 'Drop both' }))
    .toBe('Dropped D1. Q1.1 was already dropped. Nothing changed there.')
})

it('uses the plural form when every target was already dropped individually', async () => {
  const f = await setup()
  const family = await f.ask()
  await f.followUp(family.id)
  await f.followUp(family.id, 'Another follow-up?')
  await f.store.drop(family.id, 'thread', 1)
  await f.store.drop(family.id, 'thread', 2)
  expect(await f.drop({ ids: ['Q1.1', 'Q1.2'], words: 'Drop both again' }))
    .toBe('Q1.1 and Q1.2 were already dropped. Nothing changed.')
})

it('appends a user drop notice once to a successful result', async () => {
  const f = await setup()
  const first = await f.ask()
  const second = await f.ask()
  await f.store.drop(second.id, 'user')
  expect(await f.drop({ ids: ['Q1'], words: 'Drop Q1' }))
    .toBe('Dropped Q1.\n\nSince your last call: the user dropped Q2 (Nov 28, 9:14 PM PST).')
  expect(f.store.readableItem(first.id)).toMatchObject({ state: 'dropped' })
  expect(f.store.thread(sessionId)?.notices).toEqual([])
})
