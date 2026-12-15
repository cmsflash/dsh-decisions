import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { ToolExecutionToken } from '@deepseek-ai/dsh-tools'
import { compact, finish, isTopLevel, labelOf, parseTime, requireDecision, requireItem, requireOpen } from '../../src/host/tools/shared.ts'
import { openStore } from './store.fixture.ts'
import { answerRecord, decisionRecord, fixture, LATER, logRecord, NOW, seedDecision, T0, TIME_ZONE, TOOL_NAMES } from './tools-a.fixture.ts'

const sessionId = SessionId('root')
const args: Record<string, object> = {
  raise_decision: { title: 'T', context: 'C', options: [{ text: 'x' }, { text: 'y' }], recommendation: { option: 'A', reason: 'r' } },
  revise_decision: { id: 'D1' }, record_answer: { id: 'D1', words: 'A' }, update_decision: { id: 'D1', action: 'done', consequence: 'Posted.' },
  answer_question: { id: 'Q1', answer: 'Yes.' }, record_question: { words: 'Why?', asked_at: '2026-11-28T21:14:00-08:00' },
  restore_question: { id: 'Q3', words: 'Restore Q3' }, drop_items: { ids: ['Q3'], words: 'drop Q3' }, log_call: { kind: 'call', title: 'Rebased', text: 'Rebased on main.' }, read_decisions: {},
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) }) })
afterEach(() => { vi.useRealTimers() })

it('refuses a call from code and a call from an agent that is not a top-level thread, tool by tool', async () => {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId })).agent
  const child = (await f.ctx.agents.create({
    sessionId: SessionId('child'), meta: { origin: 'subagent', parentSession: root.id, delegationDepth: 1 },
  })).agent
  for (const name of TOOL_NAMES) {
    await expect(f.run(name, args[name]!)).rejects.toMatchObject({
      name: 'ToolContextUnavailableError', code: 'TOOL_CONTEXT_UNAVAILABLE', message: `Call ${name} directly, not from code.`,
    })
    await expect(f.run(name, args[name]!, root, Symbol('outer') as ToolExecutionToken)).rejects.toMatchObject({
      name: 'ToolContextUnavailableError', code: 'TOOL_CONTEXT_UNAVAILABLE', message: `Call ${name} directly, not from code.`,
    })
    await expect(f.run(name, args[name]!, child)).rejects.toMatchObject({
      name: 'DecisionsError', code: 'DECISIONS_ROOT_ONLY',
      message: 'Only the main thread keeps decisions and questions for the user. Put the question in your final result.',
    })
  }
})

it('counts a side conversation (a fork) as a top-level thread', async () => {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId })).agent
  const side = (await f.ctx.agents.create({ sessionId: SessionId('side'), meta: { origin: 'side', parentSession: root.id } })).agent
  expect(isTopLevel(f.ctx, root)).toBe(true)
  expect(isTopLevel(f.ctx, side)).toBe(true)
  expect(await f.run('read_decisions', {}, side)).toBe('No items match in this thread.')
})

it('resolves labels in the thread\'s letters and names what a label is not', async () => {
  const { store } = await openStore({ start: T0 })
  const decision = await seedDecision(store, sessionId)
  const family = await store.askQuestion(sessionId, { question: 'What is ISTIO?', askedIn: 'chat' })
  const { item: asked } = await store.addFollowUp(family.id, { question: 'Do we run it?', askedIn: 'chat' })
  expect(requireItem(store, sessionId, ' q1.1 ')).toEqual({ item: asked, entryIndex: 1 })
  expect(requireDecision(store, sessionId, 'd1')).toEqual({ item: decision, label: 'D1' })
  expect(() => requireItem(store, sessionId, ' D99 ')).toThrow(expect.objectContaining({
    code: 'DECISIONS_UNKNOWN_LABEL', message: 'D99 does not exist in this thread. List items with read_decisions.',
  }))
  expect(() => requireItem(store, SessionId('fork'), 'D1')).toThrow('D1 does not exist in this thread. List items with read_decisions.')
  expect(() => requireDecision(store, sessionId, 'Q1')).toThrow(expect.objectContaining({
    code: 'DECISIONS_UNKNOWN_LABEL', message: 'Q1 is not a decision. List decisions with read_decisions.',
  }))
  expect(() => requireDecision(store, sessionId, 'Q1.1')).toThrow('Q1.1 is not a decision. List decisions with read_decisions.')
  expect(labelOf(store, decision)).toBe('D1')
  expect(labelOf(store, asked, 1)).toBe('Q1.1')
  expect(labelOf(store, logRecord(SessionId('no-record'), 14))).toBe('S14')
})

it('says what is true now when a change needs an open decision', () => {
  const open = decisionRecord(sessionId, 12)
  expect(() => { requireOpen(open, 'D12', TIME_ZONE) }).not.toThrow()
  const answered = decisionRecord(sessionId, 12, { state: 'answered', answers: [answerRecord()] })
  expect(() => { requireOpen(answered, 'D12', TIME_ZONE) }).toThrow(expect.objectContaining({
    code: 'DECISIONS_NOT_OPEN', message: 'D12 is not open: answered Nov 28, 9:14 PM PST: "B, and restack". Read it with read_decisions.',
  }))
  const closed = decisionRecord(sessionId, 12, { state: 'closed', closeReason: 'moot', closedAt: LATER })
  expect(() => { requireOpen(closed, 'D12', TIME_ZONE) }).toThrow('D12 is not open: closed Nov 28, 10:04 PM PST (moot). Read it with read_decisions.')
  const imported = decisionRecord(sessionId, 12, { state: 'closed' })
  expect(() => { requireOpen(imported, 'D12', TIME_ZONE) }).toThrow('D12 is not open: closed Nov 28, 9:14 PM PST. Read it with read_decisions.')
  const stuck = decisionRecord(sessionId, 12, { state: 'answered' })
  expect(() => { requireOpen(stuck, 'D12', TIME_ZONE) }).toThrow('D12 is not open: answered. Read it with read_decisions.')
  const dropped = decisionRecord(sessionId, 12, {
    state: 'dropped', history: [{ at: T0, by: 'thread', what: 'raised' }, { at: LATER, by: 'user', what: 'dropped' }],
  })
  expect(() => { requireOpen(dropped, 'D12', TIME_ZONE) }).toThrow(expect.objectContaining({
    code: 'DECISIONS_DROPPED', message: 'D12 was dropped Nov 28, 10:04 PM PST. Nothing recorded.',
  }))
  expect(() => { requireOpen(decisionRecord(sessionId, 12, { state: 'dropped' }), 'D12', TIME_ZONE) }).toThrow('D12 was dropped Nov 28, 9:14 PM PST. Nothing recorded.')
})

it('reads a time the model gave and refuses text that is not one', () => {
  expect(parseTime('at', undefined)).toBeUndefined()
  expect(parseTime('at', '2026-11-28T21:14:00-08:00')).toBe(T0)
  expect(parseTime('at', '2026-11-29T05:14:00Z')).toBe(T0)
  expect(parseTime('at', ' 2026-11-28T21:14-08:00 ')).toBe(T0)
  expect(parseTime('at', '2026-11-28T21:14:00.000-08:00[America/Los_Angeles]')).toBe(T0)
  for (const refused of ['last night', 'Nov 28, 9:14 PM PST', '2026-11-28 21:14', '2026-11-28T21:14:00', '2026-11-28', '2026-13-45T21:14:00Z']) {
    expect(() => parseTime('asked_at', refused)).toThrow(expect.objectContaining({
      code: 'DECISIONS_INVALID_CONTENT',
      message: 'asked_at must be an ISO 8601 time with an offset or Z, such as 2026-11-28T21:14:00-08:00. Nothing recorded.',
    }))
  }
})

it('leaves out the keys a caller did not give', () => {
  expect(compact({ title: 'A', context: undefined, flag: false })).toEqual({ title: 'A', flag: false })
  expect(Object.keys(compact({ context: undefined }))).toEqual([])
})

it('ends a result with what the user did since the last call, once', async () => {
  const { store, clock } = await openStore({ start: T0 })
  expect(await finish(store, sessionId, 'S14 logged.', TIME_ZONE)).toEqual({ text: 'S14 logged.' })
  const family = await store.askQuestion(sessionId, { question: 'What is ISTIO?', askedIn: 'chat' })
  await store.addFollowUp(family.id, { question: 'Do we run it?', askedIn: 'chat' })
  const decision = await seedDecision(store, sessionId, 'dropped')
  await store.drop(family.id, 'user')
  clock.advance(6 * 60_000)
  await store.restore(decision.id, 'user')
  expect(await finish(store, sessionId, 'S14 logged.', TIME_ZONE)).toEqual({
    text: 'S14 logged.\n\nSince your last call: the user dropped Q1, Q1.1 (Nov 28, 9:14 PM PST); the user restored D1 (Nov 28, 9:20 PM PST).',
  })
  expect(await finish(store, sessionId, 'S15 logged.', TIME_ZONE)).toEqual({ text: 'S15 logged.' })
})
