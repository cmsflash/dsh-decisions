/** What a cancelled turn or a Host restart lost is sent again once, and what the thread already has is never sent twice. */
import { expect, it, vi } from 'vitest'
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller/types'
import { brandString } from '@deepseek-ai/dsh-brand'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { createUserMessage, type UserMessage } from '@deepseek-ai/dsh-llm'
import { SessionId, SessionSeq, type SessionEvent } from '@deepseek-ai/dsh-session'
import type { Delivery } from '../../src/host/index.ts'
import { deliveryFixture, thread, type DeliveryFixture } from './delivery.fixture.ts'

const other = SessionId('thread-two')
const id = (text: string): SessionRequestId => brandString<SessionRequestId>(text)
const recorded = (requestId: string): Delivery => ({ requestId: id(requestId), stage: 'recorded' })
const sent = (requestId: string): Delivery => ({ requestId: id(requestId), stage: 'sent', sentAt: '2026-11-29T09:00:00.000Z' })
const message = (requestId: string, text: string): UserMessage =>
  createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user', rpcId: id(requestId) } })

/** Reject the first `times` steps that carry a delivered message, as a gate or a cancel between claim and log does. */
function loseClaims(f: DeliveryFixture, times: number, onLoss: () => void = () => {}): { readonly lost: () => number } {
  let lost = 0
  f.ctx.on('agent/pre-step', (payload, next) => {
    const ours = payload.messages.some(claimed => claimed.source.kind === 'user' && 'rpcId' in claimed.source)
    if (!ours || lost >= times) return next()
    lost += 1
    onLoss()
    return Promise.resolve({ kind: 'reject' as const })
  })
  return { lost: () => lost }
}

function turnEnds(f: DeliveryFixture): string[] {
  return f.agent().session.snapshotEvents().flatMap(event => event.type === 'turn/end' ? [event.data.reason.kind] : [])
}

it('sends an answer again once when the turn that claimed it ended without logging it', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const claims = loseClaims(f, 1)
  await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  await f.settle()
  await vi.waitFor(() => { expect(f.decision(item).answers[0]!.delivery!.stage).toBe('read') })
  expect(claims.lost()).toBe(1)
  expect(turnEnds(f)).toEqual(['blocked', 'completed'])
  expect(f.logged()).toHaveLength(1)
  expect(f.warnings).toEqual([])
})

it('re-steers the same original when a cancelled claim is discarded rather than returned', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const claims = loseClaims(f, 1, () => { f.agent().inbox.clear() })
  await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  await f.settle()
  await vi.waitFor(() => { expect(f.decision(item).answers[0]!.delivery!.stage).toBe('read') })
  expect(claims.lost()).toBe(1)
  expect(f.logged().map(message => message.content)).toEqual([[{ type: 'text', text: 'D1: A' }]])
  expect(turnEnds(f)).toEqual(['blocked', 'completed'])
  expect(f.warnings).toEqual([])
})

it('sends the Q&A input\'s text again once after a lost claim, and gives it up with a warning after a second', async () => {
  const f = await deliveryFixture()
  const claims = loseClaims(f, 1)
  expect(await f.service.ask({ sessionId: thread, text: 'What is ISTIO?', from: 'view' })).toEqual({ outcome: 'sent', item: null })
  await f.settle()
  await vi.waitFor(() => { expect(f.logged()).toHaveLength(1) })
  expect(claims.lost()).toBe(1)
  expect(f.model.userTexts()).toEqual(['QA: "What is ISTIO?"'])
  expect(f.warnings).toEqual([])

  const g = await deliveryFixture()
  loseClaims(g, 2)
  await g.service.ask({ sessionId: thread, text: 'Lost twice?', from: 'view' })
  await vi.waitFor(() => { expect(g.warnings).toHaveLength(1) })
  expect(g.warnings[0])
    .toMatch(/^decisions: dui-.* was lost twice by thread-one; nothing is stored for it, and the user must send it again\.$/u)
  await g.agent().whenIdle()
  expect(g.logged()).toEqual([])
  expect(g.agent().inbox.nextTurn).toEqual([])
  expect(g.agent().inbox.nextStep).toEqual([])
  expect(g.store.readableItems(thread)).toEqual([])
})

it('leaves an answer recorded after a second loss, and the next start delivers it exactly once', async () => {
  const first = await deliveryFixture()
  const item = await first.raise()
  loseClaims(first, 2)
  await first.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  await vi.waitFor(() => { expect(first.warnings).toHaveLength(1) })
  const requestId = first.decision(item).answers[0]!.delivery!.requestId
  expect(first.warnings).toEqual([`decisions: ${requestId} was lost twice by ${thread}; it stays recorded.`])
  await first.agent().whenIdle()
  await first.store.settled()
  expect(first.decision(item).answers[0]!.delivery).toEqual({ requestId, stage: 'recorded' })
  expect(first.logged()).toEqual([])
  expect(first.agent().inbox.nextTurn).toEqual([])
  expect(first.agent().inbox.nextStep).toEqual([])

  const second = await first.restart()
  await vi.waitFor(() => { expect(second.decision(item).answers[0]!.delivery!.stage).toBe('read') })
  await second.settle()
  expect(second.logged().map(logged => logged.source)).toEqual([{ kind: 'user', rpcId: requestId }])

  const third = await second.restart()
  await third.store.settled()
  expect(third.ctx.agents.get(thread)).toBeUndefined()
  await third.chat('Anything new?')
  await third.settle()
  expect(third.logged()).toHaveLength(2)
})

it('does not send a lost answer again to a thread that was archived meanwhile', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const claims = loseClaims(f, 5, () => { f.archived.push(thread) })
  await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  await f.settle()
  await vi.waitFor(() => { expect(f.decision(item).answers[0]!.delivery!.stage).toBe('recorded') })
  await f.store.settled()
  expect(claims.lost()).toBe(1)
  expect(f.warnings).toEqual([])
  expect(f.agent().inbox.nextTurn).toEqual([])
  expect(f.agent().inbox.nextStep).toEqual([])
})

it('delivers what a crash left between record and send exactly once, across two starts', async () => {
  const crashed = await deliveryFixture()
  const [item, stopped] = [await crashed.raise(), await crashed.raise()]
  await crashed.store.log(thread, { entryKind: 'call', title: 'Rebased', text: 'Rebased on main.' })
  await crashed.store.recordAnswer(item.id, { words: 'A', options: ['A'], givenIn: 'view', delivery: recorded('dui-answer') })
  const { item: followed } = await crashed.store.addFollowUp(item.id, { question: 'Why?', askedIn: 'view', delivery: recorded('dui-follow-up') })
  const family = await crashed.store.askQuestion(thread, { question: 'What is ISTIO?', askedIn: 'page', delivery: recorded('dui-question') })
  const { answer } = await crashed.store.recordAnswer(stopped.id, { words: 'B', options: ['B'], givenIn: 'chat' })
  await crashed.store.cancelAnswer(stopped.id, answer.id, { at: answer.at, kind: 'stop', delivery: recorded('dui-stop:cancel') })
  expect(followed.kind).toBe('decision')
  const { entry: droppedEntry } = await crashed.store.addFollowUp(item.id, { question: 'Never mind?', askedIn: 'view', delivery: recorded('dui-entry') })
  await crashed.store.drop(item.id, 'user', droppedEntry.index)
  const gone = await crashed.store.askQuestion(thread, { question: 'Dropped?', askedIn: 'view', delivery: recorded('dui-family') })
  await crashed.store.drop(gone.id, 'user')

  const f = await crashed.restart()
  await vi.waitFor(() => {
    expect(JSON.stringify(f.store.readableItems(thread)).match(/"stage":"(recorded|sent)"/gu)).toHaveLength(2)
    expect(JSON.stringify(f.store.readableItems(thread)).match(/"stage":"read"/gu)).toHaveLength(4)
  }, { timeout: 5000 })
  await f.settle()
  expect(f.logged().map(logged => logged.source.kind === 'user' && 'rpcId' in logged.source ? logged.source.rpcId : '').sort())
    .toEqual(['dui-answer', 'dui-follow-up', 'dui-question', 'dui-stop:cancel'])
  expect(f.model.userTexts().sort()).toEqual(['D1 follow-up: "Why?"', 'D1: A', 'D2 retracted from B', 'Q1 follow-up: "What is ISTIO?"'])
  expect(f.store.readableItem(family.id)).toMatchObject({ entries: [{ delivery: { stage: 'read' } }] })

  const again = await f.restart()
  await again.store.settled()
  expect(again.ctx.agents.get(thread)).toBeUndefined()
  expect(again.warnings).toEqual([])
})

it('wakes a thread whose restored inbox still holds sent answers, and sends what never reached it', async () => {
  const before = await deliveryFixture()
  const [first, second, third] = [await before.raise(other), await before.raise(other), await before.raise(other)]
  await before.store.recordAnswer(first.id, { words: 'A', options: ['A'], givenIn: 'view', delivery: sent('dui-first') })
  await before.store.recordAnswer(second.id, { words: 'B', options: ['B'], givenIn: 'view', delivery: sent('dui-second') })
  await before.store.recordAnswer(third.id, { words: 'A', options: ['A'], givenIn: 'view', delivery: sent('dui-third') })
  const restored: SessionEvent = {
    type: 'agent/inbox/spliced', seq: SessionSeq(0), time: 1,
    data: { target: 'next-step', start: 0, inserted: [message('dui-first', 'D1: A'), message('dui-second', 'D2: B')] },
  }
  await before.storeSession(other, [restored])

  const f = await before.restart()
  await vi.waitFor(() => {
    expect(f.store.readableItems(other).map(item => item.kind === 'decision' && item.answers[0]!.delivery!.stage)).toEqual(['read', 'read', 'read'])
  }, { timeout: 5000 })
  await f.settle(other)
  expect(f.logged(other).map(logged => logged.source)).toEqual([
    { kind: 'user', rpcId: 'dui-first' }, { kind: 'user', rpcId: 'dui-second' }, { kind: 'user', rpcId: 'dui-third' },
  ])
  expect(f.decision(first).answers[0]!.delivery!.sentAt).toBe('2026-11-29T09:00:00.000Z')
  expect(f.warnings).toEqual([])
})

it('recovers the original from an earlier cancelled claim after a restart', async () => {
  const before = await deliveryFixture()
  const item = await before.raise(other)
  await before.store.recordAnswer(item.id, { words: 'A', options: ['A'], givenIn: 'view', delivery: sent('dui-cancelled') })
  await before.storeSession(other, [
    { type: 'agent/inbox/spliced', seq: SessionSeq(0), time: 1,
      data: { target: 'next-step', start: 0, inserted: [message('dui-cancelled', 'D1: A')] } },
    { type: 'turn/start', seq: SessionSeq(1), time: 2, data: { turn: 1 } },
    { type: 'agent/inbox/spliced', seq: SessionSeq(2), time: 3,
      data: { target: 'next-step', start: 0, removedCount: 1, inserted: [] } },
    { type: 'turn/end', seq: SessionSeq(3), time: 4, data: { turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } } },
  ] as SessionEvent[])

  const f = await before.restart()
  await vi.waitFor(() => { expect(f.decision(item).answers[0]!.delivery!.stage).toBe('read') })
  await f.settle(other)
  expect(f.logged(other).map(message => message.content)).toEqual([[{ type: 'text', text: 'D1: A' }]])
  expect(f.warnings).toEqual([])
})

it('recovers only local input from a seeded log and skips an ordinary untracked user message', async () => {
  const before = await deliveryFixture()
  const item = await before.raise(other)
  await before.store.recordAnswer(item.id, { words: 'A', options: ['A'], givenIn: 'view', delivery: recorded('dui-current') })
  await before.storeSession(other, [
    { type: 'agent/inbox/spliced', seq: SessionSeq(0), time: 1,
      data: { target: 'next-step', start: 0, inserted: [message('dui-inherited', 'D1: A (inherited)')] } },
    { type: 'session/end-seed', seq: SessionSeq(1), time: 2, data: { inherited: true } },
    { type: 'user/message', seq: SessionSeq(2), time: 3, surfaceOp: 'append',
      data: createUserMessage({ content: [{ type: 'text', text: 'ordinary input' }], source: { kind: 'user' } }) },
    { type: 'agent/inbox/spliced', seq: SessionSeq(3), time: 4,
      data: { target: 'next-step', start: 0, inserted: [
        message('dui-current', 'D1: A'),
        createUserMessage({ content: [{ type: 'text', text: 'Current runtime context. runtime notice' }], source: { kind: 'user' } }),
      ] } },
    { type: 'turn/start', seq: SessionSeq(4), time: 5, data: { turn: 1 } },
    { type: 'agent/inbox/spliced', seq: SessionSeq(5), time: 6,
      data: { target: 'next-step', start: 0, removedCount: 1, inserted: [] } },
    { type: 'turn/end', seq: SessionSeq(6), time: 7, data: { turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } } },
  ] as SessionEvent[], 1)

  {
    using observation = await before.ctx.sessionQuery.observeSession(other)
    expect(observation.inheritedEventCount).toBe(1)
  }
  const f = await before.restart()
  await vi.waitFor(() => { expect(f.decision(item).answers[0]!.delivery!.stage).toBe('read') })
  await f.settle(other)
  expect(f.agent(other).session.inheritedEventCount).toBe(1)
  expect(f.model.userTexts()).toEqual(['ordinary input', 'D1: A (inherited)', 'D1: A'])
  expect(f.logged(other).map(message => message.source)).toEqual([
    { kind: 'user', rpcId: 'dui-inherited' },
    { kind: 'user', rpcId: 'dui-current' },
  ])
  expect(f.warnings).toEqual([])
})

it('does not resend a delivery another reader already moved to read', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const tell = f.store.tell.bind(f.store)
  vi.spyOn(f.store, 'tell').mockImplementationOnce(async (...args) => {
    await f.store.setEntryDelivery(item.id, 1, {
      requestId: f.decision(item).followUps[0]!.delivery!.requestId,
      sentAt: '2026-11-29T09:00:00.000Z',
      readAt: '2026-11-29T09:01:00.000Z',
      stage: 'read',
    })
    await tell(...args)
  })
  const prompt = vi.spyOn(f.ctx.sessionController, 'prompt')
  expect(await f.service.followUp({ itemId: item.id, text: 'Why?', from: 'view' }))
    .toMatchObject({ outcome: 'recorded', label: 'D1.1' })
  expect(prompt).not.toHaveBeenCalled()
  expect(f.decision(item).followUps[0]!.delivery!.stage).toBe('read')
  expect(f.model.requests).toEqual([])
  expect(f.warnings).toEqual([])
})

it('marks an answer read from the log without sending, skips an archived thread, and reports a thread it cannot read', async () => {
  const before = await deliveryFixture()
  const [read, archived, missing] = [await before.raise(other), await before.raise(), await before.raise(SessionId('no-such-thread'))]
  await before.store.recordAnswer(read.id, { words: 'A', options: ['A'], givenIn: 'view', delivery: sent('dui-read') })
  await before.store.recordAnswer(archived.id, { words: 'A', options: ['A'], givenIn: 'view', delivery: recorded('dui-archived') })
  await before.store.recordAnswer(missing.id, { words: 'A', options: ['A'], givenIn: 'view', delivery: recorded('dui-missing') })
  await before.storeSession(other, [
    { type: 'turn/start', seq: SessionSeq(0), time: 800, data: { turn: 1 } },
    { type: 'user/message', seq: SessionSeq(1), time: 1200, data: message('dui-read', 'D1: A'), surfaceOp: 'append' },
    { type: 'user/message', seq: SessionSeq(2), time: 1300, surfaceOp: 'append',
      data: createUserMessage({ content: [{ type: 'text', text: 'typed' }], source: { kind: 'user' } }) },
    { type: 'turn/end', seq: SessionSeq(3), time: 1400, data: { turn: 1, reason: { kind: 'completed' } } },
  ] as SessionEvent[])

  const f = await before.restart({ archived: [thread] })
  await vi.waitFor(() => { expect(f.warnings).toHaveLength(1) })
  await vi.waitFor(() => { expect(f.decision(read).answers[0]!.delivery!.stage).toBe('read') })
  await f.store.settled()
  expect(f.warnings[0]).toMatch(/^decisions: the deliveries to no-such-thread were not checked: /u)
  expect(f.decision(read).answers[0]!.delivery).toEqual({ ...sent('dui-read'), stage: 'read', readAt: new Date(1200).toISOString() })
  expect(f.decision(archived).answers[0]!.delivery).toEqual(recorded('dui-archived'))
  expect(f.ctx.agents.get(other)).toBeUndefined()
  expect(f.ctx.agents.get(thread)).toBeUndefined()
})

it('reports a start-up scan that fails as a whole and keeps serving', async () => {
  const before = await deliveryFixture()
  const item = await before.raise()
  await before.store.recordAnswer(item.id, { words: 'A', options: ['A'], givenIn: 'view', delivery: recorded('dui-answer') })
  const f = await before.restart({ brokenRegistry: true })
  await vi.waitFor(() => { expect(f.warnings).toEqual(['decisions: a delivery task failed: Error: registry closed']) })
  expect(f.decision(item).answers[0]!.delivery).toEqual(recorded('dui-answer'))
})

it('does not send again to a running thread when the service reloads: the thread may hold the message unlogged', async () => {
  const before = await deliveryFixture()
  const item = await before.raise()
  const release = before.model.hold()
  await before.chat('Start the long job.')
  await vi.waitFor(() => { expect(before.model.requests).toHaveLength(1) })
  await before.store.recordAnswer(item.id, { words: 'A', options: ['A'], givenIn: 'view', delivery: recorded('dui-answer') })
  const observe = vi.spyOn(before.ctx.sessionQuery, 'observeSession')
  const f = await before.reload()
  await vi.waitFor(async () => { await expect(observe.mock.results[0]?.value).resolves.toBeDefined() })
  await f.store.settled()
  release()
  await f.agent().whenIdle()
  expect(f.decision(item).answers[0]!.delivery).toEqual(recorded('dui-answer'))
  expect(f.logged()).toHaveLength(1)
})

it('marks the in-flight answer read while leaving its decision dropped in the archive', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const release = f.model.hold()
  await f.chat('Start the long job.')
  await vi.waitFor(() => { expect(f.model.requests).toHaveLength(1) })
  await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  await vi.waitFor(() => { expect(f.agent().inbox.nextStep).toHaveLength(1) })
  await f.store.drop(item.id, 'user')
  release()
  await f.settle()
  expect(f.logged()).toHaveLength(2)
  expect(f.store.readableItem(item.id)).toMatchObject({ state: 'dropped', answers: [{ delivery: { stage: 'read' } }] })
})

it('reports a stage it could not store and still records the next one', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const release = f.model.hold()
  await f.chat('Start the long job.')
  await vi.waitFor(() => { expect(f.model.requests).toHaveLength(1) })
  vi.spyOn(f.store, 'setAnswerDelivery').mockRejectedValueOnce(new Error('disk full'))
  const result = await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  expect(result.item.answers[0]!.delivery!.stage).toBe('recorded')
  const requestId = result.item.answers[0]!.delivery!.requestId
  await vi.waitFor(() => { expect(f.warnings).toEqual([`decisions: the delivery stage of ${requestId} was not stored: Error: disk full`]) })
  release()
  await vi.waitFor(() => { expect(f.decision(item).answers[0]!.delivery!.stage).toBe('read') })
})

it('does not send a lost answer again when its decision was dropped meanwhile', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const claims = loseClaims(f, 5, () => { void f.store.drop(item.id, 'user') })
  await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  await f.settle()
  expect(claims.lost()).toBe(1)
  expect(f.logged()).toEqual([])
  expect(f.decision(item).state).toBe('dropped')
  expect(f.warnings).toEqual([])
  expect(f.agent().inbox.nextTurn).toEqual([])
  expect(f.agent().inbox.nextStep).toEqual([])
})

it('reports a thread it could not flush, and still marks the answer read when the thread logs it', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const busy = new RemoteError('session/agent-busy', 'The Session is owned by another agent.', { reason: 'owned by a subagent run' })
  vi.spyOn(f.ctx.sessionController, 'resolveAgent').mockResolvedValueOnce({ error: busy })
  await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  await f.settle()
  expect(f.warnings).toEqual([expect.stringContaining(`was not delivered to ${thread}: `)])
  expect(f.decision(item).answers[0]!.delivery!.stage).toBe('read')
})
