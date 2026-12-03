import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { fixture, LATER, NOW, seedDecision, T0 } from './tools-a.fixture.ts'

const sessionId = SessionId('root')
const FIFTY_MINUTES = 50 * 60_000

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) }) })
afterEach(() => { vi.useRealTimers() })

async function setup() {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId })).agent
  return {
    ...f, root,
    seed: (...states: Parameters<typeof seedDecision>[2][]) => states.reduce(async (earlier, state) => {
      await earlier
      await seedDecision(f.store, sessionId, state)
    }, Promise.resolve()),
    update: ({ action, ...rest }: { action: string } & Record<string, unknown>) =>
      action === 'record_answer' ? f.run('record_answer', rest, root) : f.run('update_decision', { action, ...rest }, root),
    item: (index = 0) => f.store.readableItems(sessionId)[index],
  }
}

it('records an answer the user gave in chat, with the letters it chose', async () => {
  const f = await setup()
  await f.seed('open')
  await f.run('revise_decision', { id: 'D1', context: 'CI went red.' }, f.root)
  expect(await f.update({ id: 'd1', action: 'record_answer', words: 'B, and restack and smoke', options: [' b '], at: '2026-11-28T21:14:00-08:00' }))
    .toBe('D1: answer recorded ("B, and restack and smoke", option B).')
  expect(f.item()).toMatchObject({
    state: 'answered', answers: [{ words: 'B, and restack and smoke', options: ['B'], revision: 2, givenIn: 'chat', at: T0 }],
  })
})

it('records a relayed answer, an answer without a letter, and one with several', async () => {
  const f = await setup()
  await f.seed('open', 'open')
  f.clock.advance(FIFTY_MINUTES)
  expect(await f.update({ id: 'D1', action: 'record_answer', words: '  A better idea is\nto wait.  ', relayed_from: 'Atlas rollout' }))
    .toBe('D1: answer recorded ("A better idea is to wait.").')
  expect(f.item()).toMatchObject({ answers: [{ words: '  A better idea is\nto wait.  ', options: [], givenIn: 'relay', relayedFrom: 'Atlas rollout', at: LATER }] })
  expect(await f.update({ id: 'D2', action: 'record_answer', words: 'both', options: ['A', 'B'] })).toBe('D2: answer recorded ("both", options A, B).')
})

it('refuses an answer without words, with an unknown letter, with a bad time, or on a decision that is not open', async () => {
  const f = await setup()
  await f.seed('open', 'answered')
  await expect(f.update({ id: 'D1', action: 'record_answer' })).rejects.toThrow('missing required property "words"')
  await expect(f.update({ id: 'D1', action: 'record_answer', words: '  ' })).rejects.toMatchObject({
    code: 'DECISIONS_INVALID_CONTENT', message: 'record_answer needs words: the user\'s message verbatim.',
  })
  await expect(f.run('update_decision', { id: 'D1', action: 'record_answer', consequence: 'x' }, f.root)).rejects.toThrow('invalid arguments')
  await expect(f.update({ id: 'D1', action: 'record_answer', words: 'E', options: ['E'] })).rejects.toMatchObject({
    code: 'DECISIONS_INVALID_CONTENT', message: 'D1 has no option E. Its options are A, B.',
  })
  await expect(f.update({ id: 'D1', action: 'record_answer', words: 'C or E', options: ['C', 'A', 'E'] }))
    .rejects.toThrow('D1 has no options C, E. Its options are A, B.')
  await expect(f.update({ id: 'D1', action: 'record_answer', words: 'A', at: 'last night' }))
    .rejects.toThrow('at must be an ISO 8601 time with an offset or Z, such as 2026-11-28T21:14:00-08:00. Nothing recorded.')
  await f.seed('closed')
  await expect(f.update({ id: 'D3', action: 'record_answer', words: 'A' })).rejects.toMatchObject({
    code: 'DECISIONS_ARCHIVED', message: 'D3 is not open: closed Nov 28, 9:14 PM PST (moot). Read it with read_decisions.',
  })
  expect(f.item()).toMatchObject({ state: 'open', answers: [] })
})

it('records a correction on an answered decision and keeps the earlier answer', async () => {
  const f = await setup()
  await f.seed('answered')
  f.clock.advance(FIFTY_MINUTES)
  expect(await f.update({ id: 'D1', action: 'record_answer', words: 'A actually', options: ['A'] }))
    .toBe('D1: answer recorded ("A actually", option A). It replaces the answer "B, and restack", which stays in the history.')
  const item = f.item()
  expect(item).toMatchObject({
    state: 'answered',
    answers: [{ words: 'B, and restack', options: ['B'], at: T0 }, { words: 'A actually', options: ['A'], at: LATER, givenIn: 'chat' }],
  })
  expect(item?.kind === 'decision' ? item.history.filter(entry => entry.what === 'answered').map(entry => entry.note) : [])
    .toEqual(['B, and restack', 'A actually'])
  expect(await f.run('read_decisions', { id: 'D1' }, f.root)).toContain(
    '**Answers.**\n- Nov 28, 9:14 PM PST: "B, and restack" (option B)\n- Nov 28, 10:04 PM PST: "A actually" (option A)',
  )
})

it('refuses a correction once acting or done is recorded, and says to reopen first', async () => {
  const f = await setup()
  await f.seed('answered', 'answered')
  f.clock.advance(FIFTY_MINUTES)
  await f.update({ id: 'D1', action: 'acting', consequence: 'Posting the reply.' })
  await f.update({ id: 'D2', action: 'done', consequence: 'Posted.' })
  await expect(f.update({ id: 'D1', action: 'record_answer', words: 'A actually', options: ['A'] })).rejects.toMatchObject({
    code: 'DECISIONS_NOT_OPEN',
    message: 'D1 is answered and you recorded acting Nov 28, 10:04 PM PST. To record a new answer, call update_decision with action reopen first.',
  })
  await expect(f.update({ id: 'D2', action: 'record_answer', words: 'A actually' })).rejects.toThrow(
    'D2 is answered and you recorded done Nov 28, 10:04 PM PST. To record a new answer, call update_decision with action reopen first.',
  )
  expect(f.item()).toMatchObject({ answers: [{ words: 'B, and restack' }] })
  await f.update({ id: 'D1', action: 'reopen', consequence: 'The user changed the answer.' })
  expect(await f.update({ id: 'D1', action: 'record_answer', words: 'A actually', options: ['A'] })).toBe('D1: answer recorded ("A actually", option A).')
  expect(f.item()).toMatchObject({ state: 'answered', answers: [{ words: 'B, and restack' }, { words: 'A actually' }] })
})

it('records acting and done on a standing answer', async () => {
  const f = await setup()
  await f.seed('answered')
  expect(await f.update({ id: 'D1', action: 'acting', consequence: 'Posting the reply.' }))
    .toBe('D1: acting recorded. The answer can no longer be cancelled.')
  expect(f.item()).toMatchObject({ consequence: { status: 'acting', text: 'Posting the reply.' } })
  expect(await f.update({ id: 'D1', action: 'done', consequence: 'Posted: https://example.test/c/2' })).toBe('D1: done.')
  expect(f.item()).toMatchObject({ consequence: { status: 'done', text: 'Posted: https://example.test/c/2' } })
})

it('refuses to act on a cancelled answer, and settles a stop that came too late', async () => {
  const f = await setup()
  await f.seed('stopped', 'undone')
  await expect(f.update({ id: 'D1', action: 'acting', consequence: 'Posting.' })).rejects.toMatchObject({
    code: 'DECISIONS_ANSWER_CANCELLED', message: 'D1: the answer was cancelled Nov 28, 10:04 PM PST. Do not act on it.',
  })
  await expect(f.update({ id: 'D2', action: 'acting', consequence: 'Posting.' })).rejects.toMatchObject({ code: 'DECISIONS_ANSWER_CANCELLED' })
  await expect(f.update({ id: 'D2', action: 'done', consequence: 'Posted.' }))
    .rejects.toThrow('D2: the answer was cancelled Nov 28, 10:04 PM PST. Do not act on it.')
  expect(await f.update({ id: 'D1', action: 'done', consequence: 'It was already posted.' }))
    .toBe('D1: done. The user\'s cancel came too late and is marked so.')
  expect(f.item()).toMatchObject({ state: 'answered', answers: [{ cancel: { kind: 'too_late' } }], consequence: { status: 'done' } })
})

it('refuses acting and done without an answer, without a consequence, or on a closed or dropped decision', async () => {
  const f = await setup()
  await f.seed('open', 'answered', 'closed', 'dropped')
  await expect(f.update({ id: 'D1', action: 'acting', consequence: 'Posting.' })).rejects.toMatchObject({
    code: 'DECISIONS_NOT_OPEN', message: 'D1 is open: the user has not answered it.',
  })
  await expect(f.update({ id: 'D1', action: 'done', consequence: 'Posted.' })).rejects.toThrow('D1 is open: the user has not answered it.')
  await expect(f.update({ id: 'D2', action: 'acting' })).rejects.toThrow('missing required property "consequence"')
  await expect(f.update({ id: 'D2', action: 'acting', consequence: '' })).rejects.toMatchObject({
    code: 'DECISIONS_INVALID_CONTENT', message: 'acting needs consequence: what you are about to do.',
  })
  await expect(f.update({ id: 'D2', action: 'done', consequence: ' ' })).rejects.toThrow('done needs consequence: what you did.')
  await expect(f.update({ id: 'D3', action: 'acting', consequence: 'Posting.' }))
    .rejects.toThrow('D3 is not open: closed Nov 28, 9:14 PM PST (moot). Read it with read_decisions.')
  await expect(f.update({ id: 'D4', action: 'done', consequence: 'Posted.' })).rejects.toThrow('D4 is archived: the user removed it. Only the user can restore it.')
})

it('closes an open decision with a reason and a sentence', async () => {
  const f = await setup()
  await f.seed('open', 'answered')
  await expect(f.update({ id: 'D1', action: 'close', consequence: 'The PR merged.' })).rejects.toMatchObject({
    code: 'DECISIONS_INVALID_CONTENT', message: 'close needs reason: moot, handed_over or withdrawn.',
  })
  await expect(f.update({ id: 'D1', action: 'close', reason: 'moot', consequence: ' ' })).rejects.toThrow('close needs consequence: why, in a sentence.')
  await expect(f.update({ id: 'D2', action: 'close', reason: 'moot', consequence: 'x' })).rejects.toMatchObject({ code: 'DECISIONS_NOT_OPEN' })
  expect(await f.update({ id: 'D1', action: 'close', reason: 'withdrawn', consequence: 'The PR merged.' })).toBe('D1: closed (withdrawn).')
  expect(f.item()).toMatchObject({ state: 'closed', closeReason: 'withdrawn', stateNote: 'The PR merged.' })
})

it('reopens an answered decision live while closed and dropped decisions require archive restoration', async () => {
  const f = await setup()
  await f.seed('answered', 'closed', 'open', 'dropped')
  await expect(f.update({ id: 'D1', action: 'reopen', consequence: '' })).rejects.toThrow('reopen needs consequence: why, in a sentence.')
  expect(await f.update({ id: 'D1', action: 'reopen', consequence: 'The fix did not hold.' })).toBe('D1: open again.')
  await expect(f.update({ id: 'D2', action: 'reopen', consequence: 'It matters again.' })).rejects.toMatchObject({ code: 'DECISIONS_ARCHIVED' })
  await f.store.restore(f.store.resolve(sessionId, 'D2')!.item.id, 'user')
  expect(f.store.readableItems(sessionId).map(item => item.kind === 'decision' && item.state)).toEqual(['open', 'open', 'open', 'dropped'])
  await expect(f.update({ id: 'D3', action: 'reopen', consequence: 'x' })).rejects.toMatchObject({
    code: 'DECISIONS_NOT_OPEN', message: 'D3 is already open.',
  })
  await expect(f.update({ id: 'D4', action: 'reopen', consequence: 'x' })).rejects.toMatchObject({
    code: 'DECISIONS_ARCHIVED', message: 'D4 is archived: the user removed it. Only the user can restore it.',
  })
})

it('refuses a label that names no decision and ends a result with the notices', async () => {
  const f = await setup()
  await f.seed('answered', 'dropped')
  const family = await f.store.askQuestion(sessionId, { question: 'What is ISTIO?', askedIn: 'chat' })
  await expect(f.update({ id: 'Q1', action: 'done', consequence: 'x' })).rejects.toThrow('Q1 is not a decision. List decisions with read_decisions.')
  await expect(f.update({ id: 'D7', action: 'done', consequence: 'x' })).rejects.toMatchObject({
    code: 'DECISIONS_UNKNOWN_LABEL', message: 'D7 does not exist in this thread. List items with read_decisions.',
  })
  await f.store.drop(family.id, 'user')
  expect(await f.update({ id: 'D1', action: 'done', consequence: 'Posted.' }))
    .toBe('D1: done.\n\nSince your last call: the user dropped Q1 (Nov 28, 9:14 PM PST).')
})

it('refuses reopening a legacy dropped record that has not been migrated', async () => {
  const f = await setup()
  const item = await seedDecision(f.store, sessionId)
  const domain = Reflect.get(f.store, 'domain')
  await domain.table('items').put(item.id, { ...item, state: 'dropped', droppedFrom: 'open' })
  await expect(f.update({ id: 'D1', action: 'reopen', consequence: 'Reopen.' }))
    .rejects.toThrow('D1 was dropped Nov 28, 9:14 PM PST. Nothing recorded.')
  await expect(f.update({ id: 'D1', action: 'acting', consequence: 'Posting.' }))
    .rejects.toThrow('D1 was dropped Nov 28, 9:14 PM PST. Nothing recorded.')
})

it('refuses to record again an answer the user cancelled after the thread read it, until the user speaks again or the decision is rewritten', async () => {
  const f = await setup()
  await f.seed('stopped', 'undone', 'stopped')
  const again = { action: 'record_answer', words: 'B, and restack', options: ['B'] }
  await expect(f.update({ id: 'D1', ...again })).rejects.toMatchObject({
    code: 'DECISIONS_ANSWER_CANCELLED',
    message: 'D1: the user cancelled the answer "B, and restack" Nov 28, 10:04 PM PST, and D1 is open. '
      + 'Do not act on that answer or record it again unless the user answers again.',
  })
  await expect(f.update({ id: 'D1', action: 'record_answer', words: 'A' })).rejects.toMatchObject({ code: 'DECISIONS_ANSWER_CANCELLED' })
  expect(f.item(0)).toMatchObject({ state: 'open', answers: [{ cancel: { kind: 'stop' } }] })
  expect(await f.update({ id: 'D2', ...again }), 'a cancel the thread never read').toBe('D2: answer recorded ("B, and restack", option B).')
  await f.run('revise_decision', { id: 'D3', context: 'CI went red.' }, f.root)
  expect(await f.update({ id: 'D3', ...again }), 'a rewrite').toBe('D3: answer recorded ("B, and restack", option B).')
  f.spoke.at = LATER
  await expect(f.update({ id: 'D1', ...again }), 'a message at the cancel\'s own time').rejects.toMatchObject({ code: 'DECISIONS_ANSWER_CANCELLED' })
  f.spoke.at = '2026-11-29T06:05:00.000Z'
  expect(await f.update({ id: 'D1', ...again })).toBe('D1: answer recorded ("B, and restack", option B).')
  expect(f.item(0)).toMatchObject({ state: 'answered', answers: [{ cancel: { kind: 'stop' } }, { words: 'B, and restack' }] })
})
