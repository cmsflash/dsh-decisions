import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { fixture, NOW, seedDecision } from './tools-a.fixture.ts'

const sessionId = SessionId('root')
const raise = {
  title: 'Merge or wait', context: 'CI is green.',
  options: [{ text: 'Merge now.', draft_reply: 'Merging.', irreversible: true }, { text: 'Wait for review.' }],
  recommendation: { option: ' b ', reason: 'A review is cheap.' },
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) }) })
afterEach(() => { vi.useRealTimers() })

async function setup() {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId })).agent
  return { ...f, root, write: (args: object) => f.run('id' in args ? 'revise_decision' : 'raise_decision', args, root) }
}

it('raises a decision with the next number and counts the open ones', async () => {
  const f = await setup()
  expect(await f.write(raise)).toBe('D1 raised. 1 decision open in this thread.')
  expect(await f.write({
    ...raise, title: 'Second', comment: { author: 'Riley', date: 'Nov 28', url: 'https://example.test/c/1', text: 'Why?' },
    waiting_on: 'Atlas rollout', urgency: { tier: 'now', reason: 'Blocks the run.' }, origin: { thread: 'Atlas rollout', label: 'Q10' },
  })).toBe('D2 raised. 2 decisions open in this thread.')
  expect(await f.write({ ...raise, title: 'Third', urgency: { tier: 'low' } })).toBe('D3 raised. 3 decisions open in this thread.')
  const [first, second, third] = f.store.readableItems(sessionId)
  expect(first).toMatchObject({
    kind: 'decision', number: 1, title: 'Merge or wait', context: 'CI is green.', revision: 1, state: 'open',
    options: [{ letter: 'A', text: 'Merge now.', draftReply: 'Merging.', irreversible: true }, { letter: 'B', text: 'Wait for review.' }],
    recommendation: { option: 'B', reason: 'A review is cheap.' }, links: {},
  })
  expect(first).not.toHaveProperty('comment')
  expect(first).not.toHaveProperty('urgency')
  expect(second).toMatchObject({
    comment: { author: 'Riley', date: 'Nov 28', url: 'https://example.test/c/1', text: 'Why?' }, waitingOn: 'Atlas rollout',
    urgency: { tier: 'now', reason: 'Blocks the run.' }, links: { origin: { thread: 'Atlas rollout', label: 'Q10' } },
  })
  expect(third).toMatchObject({ urgency: { tier: 'low' } })
})

it('closes the open decisions a new one replaces as superseded', async () => {
  const f = await setup()
  await seedDecision(f.store, sessionId)
  await seedDecision(f.store, sessionId)
  expect(await f.write({ ...raise, replaces: ['D1', 'd2'] })).toBe('D3 raised. 1 decision open in this thread.')
  expect(f.store.readableItems(sessionId).map(item => item.kind === 'decision' && [item.state, item.closeReason, item.links]))
    .toEqual([['closed', 'superseded', { supersededBy: 3 }], ['closed', 'superseded', { supersededBy: 3 }], ['open', undefined, { supersedes: [1, 2] }]])
})

it('names an answered or dropped decision of the thread with the same title', async () => {
  const f = await setup()
  await seedDecision(f.store, sessionId, 'answered', ' merge or WAIT')
  await seedDecision(f.store, sessionId, 'dropped', 'Merge or wait')
  await seedDecision(f.store, sessionId, 'closed', 'Merge or wait')
  await seedDecision(f.store, sessionId, 'open', 'Merge or wait')
  await seedDecision(f.store, sessionId, 'dropped', 'Another choice')
  expect(await f.write(raise)).toBe(
    'D6 raised. 2 decisions open in this thread. D1 has the same title: answered Nov 28, 9:14 PM PST: "B, and restack".'
    + ' D2 has the same title: dropped Nov 28, 9:14 PM PST.',
  )
})

it('refuses a raise that lacks a required field, and passes on the store\'s own refusal', async () => {
  const f = await setup()
  await expect(f.write({ title: 'Merge or wait' })).rejects.toThrow('missing required property "context"')
  await expect(f.write({ ...raise, title: ' ', context: '' })).rejects.toMatchObject({
    code: 'DECISIONS_INVALID_CONTENT', message: 'raise_decision needs title and context.',
  })
  await expect(f.write({ ...raise, context: ' ' })).rejects.toThrow('raise_decision needs context.')
  await expect(f.write({ ...raise, options: [{ text: 'Only one.' }], recommendation: { option: 'A', reason: 'r' } })).rejects.toMatchObject({
    code: 'DECISIONS_INVALID_CONTENT', message: 'Give at least two options.',
  })
  expect(f.store.readableItems(sessionId)).toEqual([])
})

it('rewrites the fields given on an open decision and reports the revision', async () => {
  const f = await setup()
  await seedDecision(f.store, sessionId)
  expect(await f.write({ id: 'd1', context: 'CI went red.', options: [{ text: 'Fix.' }, { text: 'Revert.' }, { text: 'Wait.' }] }))
    .toBe('D1 revised (revision 2).')
  expect(f.store.readableItems(sessionId)[0]).toMatchObject({
    title: 'Choice 1', context: 'CI went red.', revision: 2,
    options: [{ letter: 'A', text: 'Fix.' }, { letter: 'B', text: 'Revert.' }, { letter: 'C', text: 'Wait.' }],
  })
  expect(await f.write({ id: 'D1', waiting_on: 'Atlas rollout', urgency: { tier: 'soon' } })).toBe('D1 updated; its content is unchanged (revision 2).')
  expect(f.store.readableItems(sessionId)[0]).toMatchObject({ waitingOn: 'Atlas rollout', urgency: { tier: 'soon' } })
  expect(await f.write({ id: 'D1', waiting_on: '', recommendation: { option: 'c', reason: 'Safest.' } })).toBe('D1 revised (revision 3).')
  expect(f.store.readableItems(sessionId)[0]).toMatchObject({ recommendation: { option: 'C', reason: 'Safest.' } })
  expect(f.store.readableItems(sessionId)[0]).not.toHaveProperty('waitingOn')
})

it('refuses a rewrite of what is not an open decision', async () => {
  const f = await setup()
  await seedDecision(f.store, sessionId, 'answered')
  await seedDecision(f.store, sessionId, 'dropped')
  await f.store.askQuestion(sessionId, { question: 'What is ISTIO?', askedIn: 'chat' })
  await expect(f.write({ id: 'D1', context: 'New.' })).rejects.toMatchObject({
    code: 'DECISIONS_NOT_OPEN', message: 'D1 is not open: answered Nov 28, 9:14 PM PST: "B, and restack". Read it with read_decisions.',
  })
  await expect(f.write({ id: 'D2', context: 'New.' })).rejects.toMatchObject({
    code: 'DECISIONS_ARCHIVED', message: 'D2 is archived; restore it from the Archived list before changing it.',
  })
  await expect(f.write({ id: 'Q1', context: 'New.' })).rejects.toThrow('Q1 is not a decision. List decisions with read_decisions.')
  await expect(f.write({ id: 'D99', context: 'New.' })).rejects.toThrow('D99 does not exist in this thread. List items with read_decisions.')
})

it('ends a result with the notices of the thread', async () => {
  const f = await setup()
  const family = await f.store.askQuestion(sessionId, { question: 'What is ISTIO?', askedIn: 'chat' })
  await f.store.drop(family.id, 'user')
  expect(await f.write(raise)).toBe('D1 raised. 1 decision open in this thread.\n\nSince your last call: the user dropped Q1 (Nov 28, 9:14 PM PST).')
})
