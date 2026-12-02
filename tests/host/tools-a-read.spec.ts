import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { renderItem, renderList } from '../../src/host/render.ts'
import { answerRecord, decisionRecord, familyRecord, fixture, LATER, logRecord, NOW, seedDecision, T0, threadRecord, TIME_ZONE } from './tools-a.fixture.ts'
import type { DecisionStore } from '../../src/host/store.ts'

const sessionId = SessionId('root')

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) }) })
afterEach(() => { vi.useRealTimers() })

async function setup() {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId })).agent
  return { ...f, root, read: (args: object = {}) => f.run('read_decisions', args, root) }
}

async function seedMixed(store: DecisionStore): Promise<void> {
  for (const state of ['open', 'answered', 'closed', 'dropped'] as const) await seedDecision(store, sessionId, state)
  await store.askQuestion(sessionId, { question: 'What is ISTIO?', askedIn: 'chat', answer: 'A service mesh.' })
  const dropped = await store.askQuestion(sessionId, { question: 'Do we run it?', askedIn: 'chat' })
  await store.drop(dropped.id, 'thread')
  await store.log(sessionId, { entryKind: 'call', title: 'Rebased', text: 'Rebased on main.' })
}

const labels = (text: string): string[] => text.split('\n').filter(line => line.includes(' | ')).map(line => line.split(' | ')[0]!)

it('says so when nothing matches, and refuses a label the thread does not have', async () => {
  const f = await setup()
  expect(await f.read()).toBe('No items match in this thread.')
  await expect(f.read({ id: 'D12' })).rejects.toMatchObject({
    code: 'DECISIONS_UNKNOWN_LABEL', message: 'D12 does not exist in this thread. List items with read_decisions.',
  })
  expect(await f.read({ scope: 'reports' })).toBe('Thread nesting is not available in this composition, so report items cannot be read.')
  expect(f.store.thread(sessionId)).toBeUndefined()
})

it('lists open decisions and live questions by default, one line each', async () => {
  const f = await setup()
  await seedMixed(f.store)
  expect(await f.read()).toBe([
    'Items 1 to 2 of 2.',
    'D1 | Choice 1 | open | the user\'s move | raised Nov 28, 9:14 PM PST (2h ago)',
    'Q1 | What is ISTIO? | live | nothing owed | raised Nov 28, 9:14 PM PST (2h ago)',
  ].join('\n'))
})

it('filters by state and kind; logged calls are listed by kind or with all', async () => {
  const f = await setup()
  await seedMixed(f.store)
  expect(labels(await f.read({ state: 'answered' }))).toEqual(['D2'])
  expect(labels(await f.read({ state: 'closed' }))).toEqual(['D3', 'D4', 'Q2'])
  expect(labels(await f.read({ state: 'all' }))).toEqual(['D1', 'D2', 'D3', 'D4', 'Q1', 'Q2', 'S1'])
  expect(labels(await f.read({ kind: 'decision' }))).toEqual(['D1'])
  expect(labels(await f.read({ kind: 'qa', state: 'closed' }))).toEqual(['Q2'])
  expect(labels(await f.read({ kind: 'log' }))).toEqual(['S1'])
  expect(await f.read({ kind: 'qa', state: 'answered' })).toBe('No items match in this thread.')
  expect(await f.read({ state: 'answered' })).toContain('D2 | Choice 2 | answered | your move | ')
})

it('pages with a limit and the cursor of the previous page', async () => {
  const f = await setup()
  for (let number = 1; number <= 55; number += 1) await seedDecision(f.store, sessionId)
  const first = await f.read()
  expect(first.split('\n')[0]).toBe('Items 1 to 20 of 55.')
  expect(first.split('\n').at(-1)).toBe('More: call read_decisions again with cursor "20".')
  expect(labels(await f.read({ cursor: '20', limit: 2 }))).toEqual(['D21', 'D22'])
  expect((await f.read({ limit: 500 })).split('\n')[0]).toBe('Items 1 to 50 of 55.')
  expect(labels(await f.read({ limit: 0 }))).toEqual(['D1'])
  const last = await f.read({ cursor: '50' })
  expect(last.split('\n')[0]).toBe('Items 51 to 55 of 55.')
  expect(last).not.toContain('More:')
  expect(await f.read({ cursor: '55' })).toBe('No items from 56 on; 55 match.')
  await expect(f.read({ cursor: 'next' })).rejects.toMatchObject({
    code: 'DECISIONS_INVALID_CONTENT', message: 'cursor is not one read_decisions returned. Omit it to start from the first item.',
  })
})

it('reads one item in full by its label or a follow-up\'s label, and ends with the notices', async () => {
  const f = await setup()
  const decision = await seedDecision(f.store, sessionId)
  await f.store.addFollowUp(decision.id, { question: 'Why is it a problem?', askedIn: 'chat', answer: 'It doubles the cost.' })
  await f.store.log(sessionId, { entryKind: 'call', title: 'Rebased', text: 'Rebased on main.' })
  const family = await f.store.askQuestion(sessionId, { question: 'What is ISTIO?', askedIn: 'chat' })
  await f.store.drop(family.id, 'user')
  expect(await f.read({ id: 'd1.1' })).toBe([
    'D1. Choice 1', 'State: open, revision 1.', '**Context.** The fix is pushed.', '**Options.**\n(A) Post the reply. [irreversible]\n(B) Leave it.',
    '**Draft reply.**\n(A) Done.', '**Follow-ups.**\nD1.1 (Nov 28, 9:14 PM PST). Why is it a problem?\nA. It doubles the cost.',
    '**Recommendation.** (A) The fix is verified.', 'Since your last call: the user dropped Q1 (Nov 28, 9:14 PM PST).',
  ].join('\n\n'))
  expect(await f.read({ id: 'S1' })).toBe('S1 (Nov 28, 9:14 PM PST, call). Rebased: Rebased on main.')
  await expect(f.read({ id: 'D99' })).rejects.toThrow('D99 does not exist in this thread. List items with read_decisions.')
})

it('writes a decision in the order the user sees it, with every section it has', () => {
  const thread = threadRecord(sessionId, { decision: 'T', qa: 'P', log: 'S' })
  const full = decisionRecord(sessionId, 12, {
    title: 'Reply to the review', revision: 3, state: 'answered', waitingOn: 'Atlas rollout', urgency: { tier: 'now', reason: 'Blocks the run.' },
    links: { origin: { thread: 'Atlas rollout', label: 'Q10' }, supersedes: [4, 5], supersededBy: 13 }, stateNote: 'Reopened after the fix failed.',
    comment: { author: 'Riley', date: 'Nov 28', url: 'https://example.test/c/1', text: 'Why not ARM?' },
    options: [{ letter: 'A', text: 'Post the reply.', draftReply: 'ARM is slower here.', irreversible: true }, { letter: 'B', text: 'Ask first.' }],
    followUps: [
      { index: 1, question: 'Why is it a problem?', askedAt: T0, askedIn: 'view', answer: 'It doubles the cost.', answeredAt: LATER },
      { index: 2, question: 'And on ARM?', askedAt: LATER, askedIn: 'chat', dispatchedTo: 'Sandboxes On AMD Or ARM' },
      { index: 3, question: 'Since when?', askedAt: LATER, askedIn: 'chat', dropped: { at: LATER, by: 'user' } },
    ],
    answers: [
      answerRecord({ words: 'A', options: ['A'], cancel: { at: LATER, kind: 'stop' } }),
      answerRecord({ words: 'B, and restack', options: [], relayedFrom: 'Atlas rollout', at: LATER }),
    ],
    consequence: { status: 'acting', text: 'Asking Riley.', at: LATER },
  })
  expect(renderItem(full, thread, TIME_ZONE)).toBe([
    'T12. Reply to the review',
    'State: answered Nov 28, 10:04 PM PST: "B, and restack", revision 3. Waiting on "Atlas rollout". Urgency: now (Blocks the run.).'
    + ' Came from Atlas rollout Q10. Replaces T4, T5. Replaced by T13. Note: Reopened after the fix failed.',
    '**Comment.** Riley, Nov 28, https://example.test/c/1\nWhy not ARM?',
    '**Context.** What is true now.',
    '**Options.**\n(A) Post the reply. [irreversible]\n(B) Ask first.',
    '**Draft reply.**\n(A) ARM is slower here.',
    [
      '**Follow-ups.**', 'T12.1 (Nov 28, 9:14 PM PST). Why is it a problem?', 'A. It doubles the cost.', '',
      'T12.2 (Nov 28, 10:04 PM PST). And on ARM?', 'A. Dispatched to "Sandboxes On AMD Or ARM".', '',
      'T12.3 (Nov 28, 10:04 PM PST). Since when? Dropped Nov 28, 10:04 PM PST.', 'A. Not answered yet.',
    ].join('\n'),
    '**Recommendation.** (A) It is cheap.',
    '**Answers.**\n- Nov 28, 9:14 PM PST: "A" (option A); cancelled Nov 28, 10:04 PM PST\n- Nov 28, 10:04 PM PST: "B, and restack", relayed from "Atlas rollout"',
    '**Consequence.** acting, Nov 28, 10:04 PM PST: Asking Riley.',
  ].join('\n\n'))
  expect(renderItem(decisionRecord(sessionId, 2, { urgency: { tier: 'low' } }), thread, TIME_ZONE)).toContain('State: open, revision 1. Urgency: low.')
})

it('writes a question family with its follow-ups, and a logged call on one line', () => {
  const thread = threadRecord(sessionId)
  const family = familyRecord(sessionId, 3, {
    about: '#10342', state: 'dropped', links: { origin: { thread: 'Atlas rollout', label: 'Q24' } },
    entries: [
      { index: 0, question: 'What is ISTIO?', askedAt: T0, askedIn: 'chat', answer: 'A service mesh.', answeredAt: T0 },
      { index: 1, question: 'Do we run it?', askedAt: LATER, askedIn: 'view' },
    ],
  })
  expect(renderItem(family, thread, TIME_ZONE)).toBe([
    'Q3: dropped. About #10342. Came from Atlas rollout Q24.', '', 'Q3 (Nov 28, 9:14 PM PST). What is ISTIO?', 'A. A service mesh.', '',
    'Q3.1 (Nov 28, 10:04 PM PST). Do we run it?', 'A. Not answered yet.',
  ].join('\n'))
  expect(renderItem(familyRecord(sessionId, 4), thread, TIME_ZONE)).toBe('Q4: live.\n\nQ4 (Nov 28, 9:14 PM PST). What is ISTIO?\nA. A service mesh.')
  expect(renderItem(logRecord(sessionId, 14, { entryKind: 'instruction', reason: 'The user said so.', replaces: 3 }), thread, TIME_ZONE))
    .toBe('S14 (Nov 28, 9:14 PM PST, instruction). Rebased: Rebased on main. Reason: The user said so. Replaces S3.')
})

it('gives each list line an age in minutes, hours or days, and cuts a long quote', () => {
  const thread = threadRecord(sessionId)
  const items = [
    decisionRecord(sessionId, 1, { raisedAt: '2026-11-29T07:15:00.000Z' }),
    decisionRecord(sessionId, 2, { raisedAt: '2026-11-27T09:00:00.000Z', state: 'answered', answers: [answerRecord()] }),
    decisionRecord(sessionId, 3, { raisedAt: '2025-11-25T08:00:00.000Z', state: 'closed' }),
    decisionRecord(sessionId, 4, { raisedAt: '2026-11-29T09:00:00.000Z', waitingOn: 'Atlas rollout' }),
  ]
  const lines = renderList(items, thread, TIME_ZONE).split('\n')
  expect(lines).toEqual([
    'D1 | Choice 1 | open | the user\'s move | raised Nov 28, 11:15 PM PST (45m ago)',
    'D2 | Choice 2 | answered | your move | raised Nov 27, 1:00 AM PST (47h ago)',
    'D3 | Choice 3 | closed | nothing owed | raised Nov 25, 2025, 12:00 AM PST (369d ago)',
    'D4 | Choice 4 | open | a report\'s move | raised Nov 29, 1:00 AM PST (0m ago)',
  ])
  expect(renderList(items.slice(0, 1), thread, TIME_ZONE, '2026-11-29T07:16:00.000Z')).toContain('(1m ago)')
  const long = decisionRecord(sessionId, 5, { state: 'answered', answers: [answerRecord({ words: 'x'.repeat(200) })] })
  expect(renderItem(long, thread, TIME_ZONE)).toContain(`: "${'x'.repeat(119)}…", revision 1.`)
})
