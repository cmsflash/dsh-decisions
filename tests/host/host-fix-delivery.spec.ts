/**
 * A message the user removes from the chat queue, a delivery that fails, a plugin unloaded mid-delivery, and requests
 * for a session that does not exist.
 */
import { expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { UserMessage } from '@deepseek-ai/dsh-llm'
import type { DecisionRecord, QaFamilyRecord } from '../../src/host/index.ts'
import { deliveryFixture, thread, type DeliveryFixture } from './delivery.fixture.ts'

const ghost = SessionId('no-such-thread')

/** A thread held in its first model call, so that what is sent to it waits in its inbox. */
async function busy(f: DeliveryFixture): Promise<() => void> {
  const release = f.model.hold()
  await f.chat('Start the long job.')
  await vi.waitFor(() => { expect(f.model.requests).toHaveLength(1) })
  return release
}

function pendingMessage(f: DeliveryFixture): UserMessage {
  const [message] = f.agent().inbox.nextStep
  if (message === undefined) throw new Error('nothing is pending')
  return message
}

it('takes the removal of a queued answer as an undo, and sends nothing after a restart', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const release = await busy(f)
  const answered = await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  expect(answered).toMatchObject({ outcome: 'recorded', item: { state: 'answered', answers: [{ delivery: { stage: 'recorded' } }] } })
  await vi.waitFor(() => { expect(f.decision(item).answers[0]!.delivery).toMatchObject({ stage: 'sent' }) })
  expect(f.agent().inbox.remove(pendingMessage(f).id)).toBe(true)
  await vi.waitFor(() => { expect(f.decision(item).state).toBe('open') })
  expect(f.decision(item).answers).toMatchObject([{ words: 'A', cancel: { kind: 'undone' } }])
  expect(f.decision(item).history.filter(entry => entry.what === 'answer_cancelled')).toMatchObject([{ by: 'user', note: 'undone' }])
  release()
  await f.settle()
  expect(f.model.userTexts()).toEqual(['Start the long job.'])
  const again = await f.service.answer({ itemId: item.id, revision: 1, option: 'B', from: 'view' })
  expect(again).toMatchObject({ outcome: 'recorded' })
  await f.settle()
  expect(f.model.userTexts().at(-1)).toBe('D1: B')

  const g = await f.restart()
  await g.settle()
  expect(g.ctx.agents.get(thread)).toBeUndefined()
  expect(g.model.requests).toEqual([])
  expect(g.decision(item).answers).toMatchObject([{ cancel: { kind: 'undone' } }, { words: 'B', delivery: { stage: 'read' } }])
})

it('takes the removal of a queued follow-up as a drop by the user, under a question and under a decision', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const release = await busy(f)
  const family = await f.store.askQuestion(thread, { question: 'What is ISTIO?', askedIn: 'chat', answer: 'A mesh.' })
  await f.service.followUp({ itemId: family.id, text: 'And on ARM?', from: 'view' })
  await vi.waitFor(() => { expect(f.agent().inbox.nextStep).toHaveLength(1) })
  f.agent().inbox.remove(pendingMessage(f).id)
  await vi.waitFor(() => { expect((f.store.item(family.id) as QaFamilyRecord).entries[1]?.dropped).toMatchObject({ by: 'user' }) })
  expect(f.store.item(family.id)).toMatchObject({ state: 'live' })

  await f.service.followUp({ itemId: item.id, text: 'Why is it a problem?', from: 'view' })
  await vi.waitFor(() => { expect(f.agent().inbox.nextStep).toHaveLength(1) })
  f.agent().inbox.remove(pendingMessage(f).id)
  await vi.waitFor(() => { expect(f.decision(item).followUps[0]?.dropped).toMatchObject({ by: 'user' }) })
  expect(f.decision(item).state).toBe('open')
  await f.store.settled()
  expect(f.store.thread(thread)?.notices.map(notice => [notice.what, notice.labels]))
    .toEqual([['asked', ['Q1.1']], ['dropped', ['Q1.1']], ['asked', ['D1.1']], ['dropped', ['D1.1']]])
  release()
  await f.settle()
  expect(f.model.userTexts()).toEqual(['Start the long job.'])

  const g = await f.restart()
  await g.settle()
  expect(g.ctx.agents.get(thread)).toBeUndefined()
})

it('keeps an answer whose queued message is edited or steered again, or was removed by this service', async () => {
  const f = await deliveryFixture()
  const [item, other] = [await f.raise(), await f.raise()]
  const release = await busy(f)
  await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  await vi.waitFor(() => { expect(f.agent().inbox.nextStep).toHaveLength(1) })
  const queued = pendingMessage(f)
  expect(f.agent().inbox.replace(queued.id, { ...queued, content: [{ type: 'text', text: 'D1: A, edited' }] })).toBe(true)
  const edited = pendingMessage(f)
  f.agent().inbox.remove(edited.id)
  f.agent().steer(edited)
  const second = await f.service.answer({ itemId: other.id, revision: 1, option: 'B', from: 'view' })
  if (second.outcome !== 'recorded') throw new Error(second.outcome)
  expect(await f.service.cancelAnswer({ itemId: other.id, answerId: second.answerId })).toMatchObject({ outcome: 'undone' })
  await new Promise<void>((resolve) => { setTimeout(resolve, 20) })
  await f.store.settled()
  expect(f.decision(item)).toMatchObject({ state: 'answered', answers: [{ delivery: { stage: 'sent' } }] })
  expect(f.decision(item).answers[0]).not.toHaveProperty('cancel')
  expect(f.decision(other).history.filter(entry => entry.what === 'answer_cancelled')).toHaveLength(1)
  release()
  await f.settle()
  expect(f.model.userTexts()).toEqual(['Start the long job.', 'D1: A, edited'])
  expect(f.decision(item).answers[0]!.delivery!.stage).toBe('read')
  expect(f.warnings).toEqual([])
})

it('leaves a removed stop order for the next start, and ignores a removal once the answer was cancelled another way', async () => {
  const f = await deliveryFixture()
  const [item, other] = [await f.raise(), await f.raise()]
  const answered = await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  if (answered.outcome !== 'recorded') throw new Error(answered.outcome)
  await f.settle()
  const release = await busy(f)
  expect(await f.service.cancelAnswer({ itemId: item.id, answerId: answered.answerId })).toMatchObject({ outcome: 'stop_sent' })
  await vi.waitFor(() => { expect(f.agent().inbox.nextStep).toHaveLength(1) })
  f.agent().inbox.remove(pendingMessage(f).id)
  const second = await f.service.answer({ itemId: other.id, revision: 1, option: 'A', from: 'view' })
  if (second.outcome !== 'recorded') throw new Error(second.outcome)
  await vi.waitFor(() => { expect(f.agent().inbox.nextStep).toHaveLength(1) })
  const queued = pendingMessage(f)
  await f.store.cancelAnswer(other.id, second.answerId, { at: '2026-11-29T09:00:00.000Z', kind: 'undone' })
  f.agent().inbox.remove(queued.id)
  release()
  await f.settle()
  expect(f.decision(item).answers[0]!.cancel).toMatchObject({ kind: 'stop', delivery: { stage: 'sent' } })
  expect(f.decision(other).history.filter(entry => entry.what === 'answer_cancelled')).toHaveLength(1)
  expect(f.warnings).toEqual([])
})

it('sends a failed delivery again after a wait, and stops once it arrives', async () => {
  const f = await deliveryFixture({ retries: 3 })
  const item = await f.raise()
  const prompt = vi.spyOn(f.ctx.sessionController, 'prompt')
  prompt.mockRejectedValueOnce(new Error('writer held')).mockRejectedValueOnce(new Error('writer held'))
  const result = await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  expect(result).toMatchObject({ outcome: 'recorded', item: { answers: [{ delivery: { stage: 'recorded' } }] } })
  await vi.waitFor(() => { expect(f.decision(item).answers[0]!.delivery!.stage).toBe('read') })
  expect(prompt).toHaveBeenCalledTimes(3)
  expect(new Set(prompt.mock.calls.map(([request]) => request.requestId)).size).toBe(1)
  expect(f.warnings).toHaveLength(2)
  expect(f.model.userTexts()).toHaveLength(1)
})

it('gives up after the configured retries and leaves the message recorded for the next start', async () => {
  const f = await deliveryFixture({ retries: 2 })
  const item = await f.raise()
  const prompt = vi.spyOn(f.ctx.sessionController, 'prompt').mockRejectedValue(new Error('writer held'))
  await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  await vi.waitFor(() => { expect(f.warnings).toHaveLength(4) })
  expect(prompt).toHaveBeenCalledTimes(3)
  expect(f.warnings.at(-1))
    .toMatch(/^decisions: dui-.* was not delivered to thread-one after 2 retries; it stays recorded until the next start\.$/u)
  expect(f.decision(item).answers[0]!.delivery!.stage).toBe('recorded')
  prompt.mockRestore()
  const g = await f.restart()
  await vi.waitFor(() => { expect(g.decision(item).answers[0]!.delivery!.stage).toBe('read') })
})

it('does not retry a message that was cancelled or whose thread was archived while it waited, nor after the plugin stops', async () => {
  const f = await deliveryFixture({ retries: 5, retryDelayMs: 40 })
  const [item, other, third] = [await f.raise(), await f.raise(), await f.raise()]
  const prompt = vi.spyOn(f.ctx.sessionController, 'prompt').mockRejectedValue(new Error('writer held'))
  const answered = await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  if (answered.outcome !== 'recorded') throw new Error(answered.outcome)
  expect(await f.service.cancelAnswer({ itemId: item.id, answerId: answered.answerId })).toMatchObject({ outcome: 'undone' })
  await f.service.answer({ itemId: other.id, revision: 1, option: 'A', from: 'view' })
  f.archived.push(thread)
  await new Promise<void>((resolve) => { setTimeout(resolve, 80) })
  expect(prompt).toHaveBeenCalledTimes(2)
  f.archived.length = 0
  await f.service.answer({ itemId: third.id, revision: 1, option: 'A', from: 'view' })
  const stopped = await f.restart({ controller: false })
  await new Promise<void>((resolve) => { setTimeout(resolve, 80) })
  expect(prompt).toHaveBeenCalledTimes(3)
  expect(stopped.decision(third).answers[0]!.delivery!.stage).toBe('recorded')
  expect(f.warnings).toHaveLength(3)
})

it('waits for a delivery under way before the store closes when the plugin unloads', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const release = await busy(f)
  const flushed = Promise.withResolvers<undefined>()
  const flush = f.ctx.sessions.flush.bind(f.ctx.sessions)
  let held = false
  vi.spyOn(f.ctx.sessions, 'flush').mockImplementation(async (session) => {
    held = true
    await flushed.promise
    return await flush(session)
  })
  const answering = f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  await vi.waitFor(() => { expect(held).toBe(true) })
  const reloading = f.reload()
  await new Promise<void>((resolve) => { setTimeout(resolve, 20) })
  flushed.resolve(undefined)
  expect(await answering).toMatchObject({ outcome: 'recorded' })
  const g = await reloading
  expect(g.decision(item).answers[0]!.delivery).toMatchObject({ stage: 'sent' })
  expect(f.warnings).toEqual([])
  release()
  await g.settle()
})

it('undoes an answer whose message the user removes while its delivery is still being stored', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const release = await busy(f)
  const flushed = Promise.withResolvers<undefined>()
  const flush = f.ctx.sessions.flush.bind(f.ctx.sessions)
  let held = false
  vi.spyOn(f.ctx.sessions, 'flush').mockImplementationOnce(async (session) => {
    held = true
    await flushed.promise
    return await flush(session)
  })
  const answering = f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  await vi.waitFor(() => { expect(held).toBe(true) })
  f.agent().inbox.remove(pendingMessage(f).id)
  flushed.resolve(undefined)
  await answering
  await vi.waitFor(() => { expect(f.decision(item).state).toBe('open') })
  expect(f.decision(item).answers).toMatchObject([{ delivery: { stage: 'sent' }, cancel: { kind: 'undone' } }])
  release()
  await f.settle()
  expect(f.model.userTexts()).toEqual(['Start the long job.'])
  expect(f.warnings).toEqual([])
})

it('refuses ask, enable, markSeen and import for a session that does not exist, and records nothing', async () => {
  const f = await deliveryFixture()
  const missing = { code: 'session/not-found', message: 'session "no-such-thread" not found', details: { sessionId: ghost } }
  await expect(f.service.ask({ sessionId: ghost, text: 'Anyone there?', from: 'view' })).rejects.toMatchObject(missing)
  await expect(f.service.enable(ghost)).rejects.toMatchObject(missing)
  await expect(f.service.markSeen(ghost)).rejects.toMatchObject(missing)
  await expect(f.service.importThread({
    sessionId: ghost, next: { decision: 1, qa: 1, log: 1 }, decisions: [], questions: [], legacy: { migratedAt: '2026-11-29T09:00:00.000Z' },
  })).rejects.toMatchObject(missing)
  expect(f.store.thread(ghost)).toBeUndefined()
  expect(f.store.items(ghost)).toEqual([])
  expect(f.warnings).toEqual([])
  vi.spyOn(f.ctx.sessionPersistence, 'stat').mockRejectedValueOnce(new Error('disk failed'))
  await expect(f.service.enable(ghost)).rejects.toThrow('disk failed')

  await f.service.enable(thread)
  await f.service.markSeen(thread)
  expect(f.store.thread(thread)).toMatchObject({ enabled: true })
  expect(f.ctx.agents.get(thread)).toBeUndefined()
})

it('starts no thread for a drop, a restore, a read, an export or the history', async () => {
  const f = await deliveryFixture()
  const item: DecisionRecord = await f.raise()
  await f.service.drop({ itemId: item.id })
  await f.service.restore({ itemId: item.id })
  await f.service.thread(thread)
  await f.service.item(item.id)
  await f.service.history({ sessionId: thread })
  await f.service.exportMarkdown({ sessionId: thread, what: 'decisions' })
  expect(f.ctx.agents.get(thread)).toBeUndefined()
  expect(f.model.requests).toEqual([])
})

it('checks cold session existence via persistence stat without reading the full session log', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const observe = vi.spyOn(f.ctx.sessionQuery, 'observeSession')
  const stat = vi.spyOn(f.ctx.sessionPersistence, 'stat')
  await f.service.archive({ itemId: item.id })
  await f.service.restore({ itemId: item.id })
  await f.service.enable(thread)
  expect(observe).not.toHaveBeenCalled()
  expect(stat).toHaveBeenCalledWith(thread)
  expect(f.ctx.agents.get(thread)).toBeUndefined()
  // Live session in memory (without an agent) skips stat too.
  stat.mockClear()
  vi.spyOn(f.ctx.sessions, 'get').mockReturnValueOnce({} as never)
  await f.service.archive({ itemId: item.id })
  expect(stat).not.toHaveBeenCalled()
  expect(observe).not.toHaveBeenCalled()
})

it('refuses a time zone the Host does not know when the plugin loads', async () => {
  const { default: Decisions } = await import('../../src/host/index.ts')
  const Config = Decisions.Config
  expect(() => Config.parse({ timeZone: 'Mars/Olympus' })).toThrow('timeZone must be an IANA zone name such as America/Los_Angeles')
  expect(Config.parse({ timeZone: 'America/Los_Angeles' })).toMatchObject({ timeZone: 'America/Los_Angeles', deliveryRetries: 3, deliveryRetryDelayMs: 2000 })
})
