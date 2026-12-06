/** When a stop order has taken effect: `cancel.stoppedAt`, written once by the Host. */
import { expect, it, vi } from 'vitest'
import type { DecisionAnswer, DecisionRecord, StoreChange } from '../../src/host/index.ts'
import { deliveryFixture, thread, type BootOptions, type DeliveryFixture } from './delivery.fixture.ts'

const READ_AT = '2026-11-29T09:00:00.000Z'

/** A decision whose answer the thread has read. */
async function answered(options: BootOptions = {}): Promise<{ f: DeliveryFixture; item: DecisionRecord; answer: DecisionAnswer }> {
  const f = await deliveryFixture(options)
  const item = await f.raise()
  const result = await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  if (result.outcome !== 'recorded') throw new Error(result.outcome)
  await f.settle()
  return { f, item, answer: f.decision(item).answers[0]! }
}

function cancelOf(f: DeliveryFixture, item: DecisionRecord): NonNullable<DecisionAnswer['cancel']> {
  const cancel = f.decision(item).answers[0]!.cancel
  if (cancel === undefined) throw new Error('the answer is not cancelled')
  return cancel
}

it('marks the stop when the turn that read the stop order ends, and tells followers', async () => {
  const { f, item, answer } = await answered()
  const changes: StoreChange[] = []
  f.store.onChange((change) => { changes.push(change) })
  expect(await f.service.cancelAnswer({ itemId: item.id, answerId: answer.id })).toMatchObject({ outcome: 'stop_sent' })
  await f.settle()
  const cancel = cancelOf(f, item)
  expect(cancel).toMatchObject({ kind: 'stop', delivery: { stage: 'read' } })
  expect(Date.parse(cancel.stoppedAt!)).toBeGreaterThanOrEqual(Date.parse(cancel.delivery!.readAt!))
  const last = changes.at(-1)?.item
  expect(last?.kind === 'decision' ? last.answers[0]!.cancel!.stoppedAt : undefined).toBe(cancel.stoppedAt)
  await f.chat('Carry on.')
  await f.settle()
  expect(cancelOf(f, item).stoppedAt).toBe(cancel.stoppedAt)
})

it('leaves the stop unmarked while the turn that read the order still runs', async () => {
  const { f, item, answer } = await answered()
  const [first, second] = [f.model.hold(), f.model.hold()]
  await f.chat('Start the long job.')
  await vi.waitFor(() => { expect(f.model.requests).toHaveLength(2) })
  await f.service.cancelAnswer({ itemId: item.id, answerId: answer.id })
  first()
  await vi.waitFor(() => { expect(cancelOf(f, item).delivery?.stage).toBe('read') })
  expect(cancelOf(f, item)).not.toHaveProperty('stoppedAt')
  second()
  await f.settle()
  expect(cancelOf(f, item).stoppedAt).toBeDefined()
})

it('marks the stop at once when the order cannot be delivered to a thread that is not running, and never again', async () => {
  const { f, item, answer } = await answered({ retries: 1, retryDelayMs: 100 })
  vi.spyOn(f.ctx.sessionController, 'prompt').mockRejectedValueOnce(new Error('writer held'))
  const result = await f.service.cancelAnswer({ itemId: item.id, answerId: answer.id })
  expect(result).toMatchObject({ outcome: 'stop_sent' })
  await vi.waitFor(() => { expect(cancelOf(f, item).stoppedAt).toBeDefined() })
  const cancel = cancelOf(f, item)
  expect(cancel).toMatchObject({ kind: 'stop', delivery: { stage: 'recorded' } })
  await vi.waitFor(() => { expect(cancelOf(f, item).delivery?.stage).toBe('read') })
  await f.settle()
  expect(cancelOf(f, item).stoppedAt).toBe(cancel.stoppedAt)
})

it('does not mark the stop when the order cannot be delivered to a running thread', async () => {
  const { f, item, answer } = await answered()
  const release = f.model.hold()
  await f.chat('Start the long job.')
  await vi.waitFor(() => { expect(f.model.requests).toHaveLength(2) })
  vi.spyOn(f.ctx.sessionController, 'prompt').mockRejectedValueOnce(new Error('writer held'))
  await f.service.cancelAnswer({ itemId: item.id, answerId: answer.id })
  expect(cancelOf(f, item)).toMatchObject({ kind: 'stop', delivery: { stage: 'recorded' } })
  expect(cancelOf(f, item)).not.toHaveProperty('stoppedAt')
  release()
  await f.settle()
})

it('marks at start-up a stop the thread read before the Host stopped, and waits for the turn end of a thread still running', async () => {
  const { f, item, answer } = await answered()
  const other = await f.raise()
  const second = (await f.store.recordAnswer(other.id, { words: 'B', options: ['B'], givenIn: 'chat' })).answer
  const read = { requestId: answer.delivery!.requestId, stage: 'read' as const, sentAt: READ_AT, readAt: READ_AT }
  await f.store.cancelAnswer(item.id, answer.id, { at: READ_AT, kind: 'stop', delivery: { ...read, requestId: `${read.requestId}:cancel` as never } })
  await f.store.cancelAnswer(other.id, second.id, { at: READ_AT, kind: 'undone' })
  const g = await f.restart()
  await vi.waitFor(() => { expect(cancelOf(g, item).stoppedAt).toBeDefined() })
  expect(g.ctx.agents.get(thread)).toBeUndefined()
  expect(g.decision(other).answers[0]!.cancel).not.toHaveProperty('stoppedAt')
  const marked = cancelOf(g, item).stoppedAt
  const h = await g.restart()
  await h.settle()
  expect(cancelOf(h, item).stoppedAt).toBe(marked)

  const third = await h.raise()
  const given = (await h.store.recordAnswer(third.id, { words: 'A', options: ['A'], givenIn: 'chat' })).answer
  const release = h.model.hold()
  await h.chat('Start the long job.')
  await vi.waitFor(() => { expect(h.model.requests).toHaveLength(1) })
  await h.store.cancelAnswer(third.id, given.id, { at: READ_AT, kind: 'stop', delivery: { ...read, requestId: 'dui-third:cancel' as never } })
  const reloaded = await h.reload()
  await new Promise<void>((resolve) => { setTimeout(resolve, 20) })
  await reloaded.store.settled()
  expect(reloaded.decision(third).answers[0]!.cancel).not.toHaveProperty('stoppedAt')
  release()
  await reloaded.settle()
  expect(reloaded.decision(third).answers[0]!.cancel!.stoppedAt).toBeDefined()
})

it('warns and carries on when the stop cannot be stored', async () => {
  const { f, item, answer } = await answered()
  const cancelAnswer = f.store.cancelAnswer.bind(f.store)
  vi.spyOn(f.store, 'cancelAnswer').mockImplementation(async (id, answerId, cancel) => {
    if (cancel.stoppedAt !== undefined) throw new Error('disk full')
    return await cancelAnswer(id, answerId, cancel)
  })
  await f.service.cancelAnswer({ itemId: item.id, answerId: answer.id })
  await f.settle()
  expect(cancelOf(f, item)).toMatchObject({ delivery: { stage: 'read' } })
  expect(cancelOf(f, item)).not.toHaveProperty('stoppedAt')
  expect(f.warnings).toEqual([expect.stringMatching(/^decisions: the stop of dua_[0-9a-f]{32} was not stored: Error: disk full$/u)])
})
