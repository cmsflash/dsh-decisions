/** An answer given in a view is recorded first, then reaches its thread as an ordinary user message in every thread state. */
import { expect, it, vi } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session'
import { DecisionsError, type DecisionItemId } from '../../src/host/index.ts'
import { legacyCopy } from '../../src/host/archive.ts'
import { deliveryFixture, thread } from './delivery.fixture.ts'

const ANSWER_TEXT = 'D1: A'

it('resumes a cold thread, starts a turn, and marks the answer read with the stored request id and no principal', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  expect(f.ctx.agents.get(thread)).toBeUndefined()
  expect(f.store.thread(thread)?.enabled).toBe(false)
  const result = await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  if (result.outcome !== 'recorded') throw new Error(result.outcome)
  expect(result.item.state).toBe('answered')
  expect(f.store.thread(thread)).toMatchObject({ enabled: true, enabledBy: 'view' })
  await f.settle()
  const answer = f.decision(item).answers[0]!
  expect(answer).toMatchObject({ id: result.answerId, words: 'A', options: ['A'], revision: 1, givenIn: 'view' })
  expect(answer.delivery).toMatchObject({ stage: 'read' })
  expect(answer.delivery!.requestId).toMatch(/^dui-[0-9a-f-]{36}$/u)
  expect(Date.parse(answer.delivery!.sentAt!)).toBeLessThanOrEqual(Date.parse(answer.delivery!.readAt!))
  const [message] = f.logged()
  expect(message!.source).toEqual({ kind: 'user', rpcId: answer.delivery!.requestId })
  expect(message!.content).toEqual([{ type: 'text', text: ANSWER_TEXT }])
  expect(f.model.userTexts()).toEqual([ANSWER_TEXT])
  expect(f.warnings).toEqual([])
})

it('starts a turn in an idle live thread and carries typed words verbatim with the client time zone', async () => {
  const f = await deliveryFixture()
  const [first, second] = [await f.raise(), await f.raise()]
  await f.service.answer({ itemId: first.id, revision: 1, option: 'B', from: 'page' })
  await f.settle()
  expect(f.agent().status).toBe('idle')
  await f.service.answer({ itemId: second.id, revision: 1, text: '  Use GitHub directly  ', from: 'view', clientTimeZone: 'Europe/Berlin' })
  await f.settle()
  const answer = f.decision(second).answers[0]!
  expect(answer).toMatchObject({ words: 'Use GitHub directly', options: [], delivery: { stage: 'read' } })
  expect(f.logged().map(message => message.source)).toEqual([
    { kind: 'user', rpcId: f.decision(first).answers[0]!.delivery!.requestId },
    { kind: 'user', rpcId: answer.delivery!.requestId, clientTimeZone: 'Europe/Berlin' },
  ])
  expect(f.model.userTexts()[1]).toBe('D2: "Use GitHub directly"')
})

it('hands a running thread the answer at its next step', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const release = f.model.hold()
  await f.chat('Start the long job.')
  await vi.waitFor(() => { expect(f.model.requests).toHaveLength(1) })
  const result = await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  expect(result.item.answers[0]!.delivery).toMatchObject({ stage: 'recorded' })
  await vi.waitFor(() => {
    expect(f.decision(item).answers[0]!.delivery).toMatchObject({ stage: 'sent' })
    expect(f.agent().inbox.nextStep).toHaveLength(1)
  })
  expect(f.model.userTexts()).toEqual(['Start the long job.'])
  release()
  await f.settle()
  expect(f.model.requests).toHaveLength(2)
  expect(f.model.userTexts()).toEqual(['Start the long job.', ANSWER_TEXT])
  expect(f.decision(item).answers[0]!.delivery!.stage).toBe('read')
})

it('records nothing for a rewritten, closed or archived decision and says which', async () => {
  const f = await deliveryFixture()
  const [rewritten, closed, archived] = [await f.raise(), await f.raise(), await f.raise()]
  await f.store.rewriteDecision(rewritten.id, { title: 'A new title' }, {})
  await f.store.closeDecision(closed.id, 'moot', 'No longer needed.')
  expect(await f.service.answer({ itemId: rewritten.id, revision: 1, option: 'A', from: 'view' }))
    .toEqual({ outcome: 'stale', item: f.decision(rewritten) })
  expect(await f.service.answer({ itemId: closed.id, revision: 1, option: 'A', from: 'view' }))
    .toEqual({ outcome: 'not_open', item: legacyCopy(f.decision(closed)) })
  f.archived.push(thread)
  expect(await f.service.answer({ itemId: archived.id, revision: 1, option: 'A', from: 'view' }))
    .toEqual({ outcome: 'archived', item: archived })
  expect(f.store.readableItems(thread).flatMap(item => item.kind === 'decision' ? item.answers : [])).toEqual([])
  expect(f.ctx.agents.get(thread)).toBeUndefined()
  expect(f.store.thread(thread)?.enabled).toBe(false)
})

it('reports a rewrite or a close that lands between the check and the write', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const record = vi.spyOn(f.store, 'recordAnswer')
  record.mockRejectedValueOnce(new DecisionsError('D1 was rewritten.', 'DECISIONS_STALE_REVISION'))
  expect(await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })).toEqual({ outcome: 'stale', item })
  record.mockRejectedValueOnce(new DecisionsError('D1 is not open.', 'DECISIONS_NOT_OPEN'))
  expect(await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })).toEqual({ outcome: 'not_open', item })
  record.mockRejectedValueOnce(new Error('disk full'))
  await expect(f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })).rejects.toThrow('disk full')
})

it('refuses a malformed request before anything is recorded', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const family = await f.store.askQuestion(thread, { question: 'What is ISTIO?', askedIn: 'chat' })
  const logged = await f.store.log(thread, { entryKind: 'call', title: 'Rebased', text: 'Rebased on main.' })
  const bad = { code: 'gateway/bad-request' }
  const unknown = brandString<DecisionItemId>(`dui_${'0'.repeat(32)}`)
  await expect(f.service.answer({ itemId: unknown, revision: 1, option: 'A', from: 'view' }))
    .rejects.toMatchObject({ ...bad, message: `No item has the id ${unknown}.` })
  await expect(f.service.answer({ itemId: family.id, revision: 1, option: 'A', from: 'view' }))
    .rejects.toMatchObject({ ...bad, message: `The item ${family.id} is not a decision.` })
  await expect(f.service.answer({ itemId: logged.id, revision: 1, option: 'A', from: 'view' }))
    .rejects.toMatchObject({ ...bad, message: `The item ${logged.id} is a logged call, not a decision or a question.` })
  for (const request of [{}, { option: 'A', text: 'and more' }, { text: '   ' }]) {
    await expect(f.service.answer({ itemId: item.id, revision: 1, from: 'view', ...request }))
      .rejects.toMatchObject({ ...bad, message: 'Give either option or text, and not an empty text; images go with text only.' })
  }
  await expect(f.service.answer({ itemId: item.id, revision: 1, option: 'C', from: 'view' }))
    .rejects.toMatchObject({ ...bad, message: 'D1 has no option C.' })
  expect(f.decision(item)).toEqual(item)
})

it('keeps the answer recorded when the thread cannot be reached, and refuses every action before sessions can be activated', async () => {
  const f = await deliveryFixture()
  const item = await f.raise(SessionId('no-such-thread'))
  const result = await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  expect(result).toMatchObject({ outcome: 'recorded', item: { state: 'answered', answers: [{ delivery: { stage: 'recorded' } }] } })
  await vi.waitFor(() => { expect(f.warnings).toEqual([expect.stringMatching(/^decisions: dui-.* was not delivered to no-such-thread: /u)]) })

  const early = await f.restart({ controller: false })
  const notReady = { code: 'gateway/internal', message: 'Session activation is not ready.' }
  await expect(early.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })).rejects.toMatchObject(notReady)
  await expect(early.service.cancelAnswer({ itemId: item.id, answerId: result.item.answers[0]!.id })).rejects.toMatchObject(notReady)
  await expect(early.service.followUp({ itemId: item.id, text: 'Why?', from: 'view' })).rejects.toMatchObject(notReady)
  await expect(early.service.ask({ sessionId: thread, text: 'Why?', from: 'view' })).rejects.toMatchObject(notReady)
})

it('does not admit an answer whose item was archived between its store write and delivery', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const prompt = vi.spyOn(f.ctx.sessionController, 'prompt')
  const tell = f.store.tell.bind(f.store)
  vi.spyOn(f.store, 'tell').mockImplementationOnce(async (...args) => {
    await f.store.archive(item.id)
    await tell(...args)
  })
  const result = await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  expect(result).toMatchObject({ outcome: 'recorded', item: { state: 'answered', answers: [{ delivery: { stage: 'recorded' } }] } })
  expect(result.item).not.toHaveProperty('archivedAt')
  expect(prompt).not.toHaveBeenCalled()
  expect(f.model.userTexts()).toEqual([])
  expect(f.store.archivedItem(item.id)).toBeDefined()
})
