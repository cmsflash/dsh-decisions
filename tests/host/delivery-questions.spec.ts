/** A follow-up or a new question asked in a view is recorded under its label, then delivered to the thread. */
import { expect, it, vi } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { DecisionItemId, QaFamilyRecord } from '../../src/host/index.ts'
import { legacyCopy } from '../../src/host/archive.ts'
import { deliveryFixture, thread } from './delivery.fixture.ts'

it('records a follow-up under a decision as D1.1, leaves the decision open, and delivers it', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const result = await f.service.followUp({ itemId: item.id, text: ' Why is it a problem? ', from: 'view' })
  expect(result).toMatchObject({
    outcome: 'recorded', label: 'D1.1',
    item: { state: 'open', followUps: [{ index: 1, question: 'Why is it a problem?', askedIn: 'view' }] },
  })
  expect(f.store.thread(thread)).toMatchObject({ enabled: true, enabledBy: 'view' })
  await f.settle()
  const entry = f.decision(item).followUps[0]!
  expect(entry.delivery).toMatchObject({ stage: 'read' })
  expect(f.logged().map(message => message.source)).toEqual([{ kind: 'user', rpcId: entry.delivery!.requestId }])
  expect(f.model.userTexts()).toEqual(['D1 follow-up: "Why is it a problem?"'])
})

it('delivers the Q&A input\'s text without recording anything, and records a follow-up under a family as Q1.1', async () => {
  const f = await deliveryFixture()
  expect(await f.service.ask({ sessionId: thread, text: ' What is ISTIO?\nAnd who owns it? ', from: 'view', clientTimeZone: 'Europe/Berlin' }))
    .toEqual({ outcome: 'sent', item: null })
  await f.settle()
  expect(f.store.readableItems(thread)).toEqual([])
  expect(f.store.thread(thread)).toMatchObject({ enabled: true, enabledBy: 'view', notices: [] })
  const family = await f.store.askQuestion(thread, { question: 'What is ISTIO?', askedIn: 'chat', answer: 'A service mesh.' })
  const followed = await f.service.followUp({ itemId: family.id, text: 'And on ARM?', from: 'page', clientTimeZone: 'Europe/Berlin' })
  expect(followed).toMatchObject({ outcome: 'recorded', label: 'Q1.1' })
  expect(await f.service.ask({ sessionId: thread, text: 'Who owns it?', from: 'page' })).toEqual({ outcome: 'sent', item: null })
  await f.settle()
  expect((f.store.readableItem(family.id) as QaFamilyRecord).entries.map(entry => entry.delivery?.stage)).toEqual([undefined, 'read'])
  expect(f.logged().map(message => message.source)).toMatchObject([
    { clientTimeZone: 'Europe/Berlin' }, { clientTimeZone: 'Europe/Berlin' }, { kind: 'user' },
  ])
  expect(f.model.userTexts()).toEqual(['QA: "What is ISTIO?\nAnd who owns it?"', 'Q1 follow-up: "And on ARM?"', 'QA: "Who owns it?"'])
  expect(f.logged().every(message => 'rpcId' in message.source && message.source.rpcId.startsWith('dui-'))).toBe(true)
  expect(f.store.readableItems(thread)).toHaveLength(1)
})

it('records nothing under a dropped item or for an archived thread', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const family = await f.store.askQuestion(thread, { question: 'What is ISTIO?', askedIn: 'chat' })
  const dropped = await f.store.drop(family.id, 'user')
  expect(await f.service.followUp({ itemId: family.id, text: 'And on ARM?', from: 'view' })).toEqual({ outcome: 'not_open', item: legacyCopy(dropped) })
  f.archived.push(thread)
  expect(await f.service.followUp({ itemId: item.id, text: 'Why?', from: 'view' })).toEqual({ outcome: 'archived', item })
  expect(await f.service.ask({ sessionId: thread, text: 'Why?', from: 'view' })).toEqual({ outcome: 'archived', item: null })
  expect(f.store.readableItems(thread)).toEqual([item, dropped])
  expect(f.ctx.agents.get(thread)).toBeUndefined()
  expect(f.store.thread(thread)?.enabled).toBe(false)
})

it('refuses an empty question, an unknown item and a logged call', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const logged = await f.store.log(thread, { entryKind: 'call', title: 'Rebased', text: 'Rebased on main.' })
  const unknown = brandString<DecisionItemId>(`dui_${'0'.repeat(32)}`)
  const bad = { code: 'gateway/bad-request' }
  await expect(f.service.followUp({ itemId: item.id, text: '  ', from: 'view' })).rejects.toMatchObject({ ...bad, message: 'The question is empty.' })
  await expect(f.service.ask({ sessionId: thread, text: '', from: 'view' })).rejects.toMatchObject({ ...bad, message: 'The question is empty.' })
  await expect(f.service.followUp({ itemId: unknown, text: 'Why?', from: 'view' })).rejects.toMatchObject(bad)
  await expect(f.service.followUp({ itemId: logged.id, text: 'Why?', from: 'view' })).rejects.toMatchObject(bad)
  expect(f.store.readableItems(thread)).toEqual([item, logged])
})

it('fails the request when the Q&A input\'s text cannot be handed to the thread, and keeps nothing', async () => {
  const f = await deliveryFixture({ retries: 3 })
  const prompt = vi.spyOn(f.ctx.sessionController, 'prompt').mockRejectedValueOnce(new Error('writer held'))
  await expect(f.service.ask({ sessionId: thread, text: 'What is ISTIO?', from: 'view' })).rejects.toMatchObject({
    code: 'decisions/not-delivered', message: 'The question was not delivered to the thread. Send it again.', details: { sessionId: thread },
  })
  expect(f.warnings).toEqual([expect.stringMatching(/^decisions: dui-.* was not delivered to thread-one: Error: writer held$/u)])
  await new Promise<void>((resolve) => { setTimeout(resolve, 30) })
  expect(prompt).toHaveBeenCalledTimes(1)
  expect(f.store.readableItems(thread)).toEqual([])
  expect(await f.service.ask({ sessionId: thread, text: 'What is ISTIO?', from: 'view' })).toEqual({ outcome: 'sent', item: null })
  await f.settle()
  expect(f.model.userTexts()).toEqual(['QA: "What is ISTIO?"'])
})

it('forgets the Q&A input\'s text when the user removes it from the chat queue: nothing was recorded, nothing is sent', async () => {
  const f = await deliveryFixture()
  const release = f.model.hold()
  await f.chat('Start the long job.')
  await vi.waitFor(() => { expect(f.model.requests).toHaveLength(1) })
  await f.service.ask({ sessionId: thread, text: 'Removed soon?', from: 'view' })
  const [queued] = f.agent().inbox.nextStep
  f.agent().inbox.remove(queued!.id)
  await new Promise<void>((resolve) => { setTimeout(resolve, 20) })
  release()
  await f.settle()
  expect(f.model.userTexts()).toEqual(['Start the long job.'])
  expect(f.store.readableItems(thread)).toEqual([])
  expect(f.warnings).toEqual([])
})
