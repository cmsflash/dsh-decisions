/** After a stop cancel, `record_answer` waits for the user's own next message: read from the thread's real log. */
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { ToolExecutionToken, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { expect, it } from 'vitest'
import type { DecisionRecord } from '../../src/host/index.ts'
import { userSpokeSince } from '../../src/host/user-messages.ts'
import { deliveryFixture, thread, type DeliveryFixture } from './delivery.fixture.ts'

let calls = 0

/** Call `record_answer` as the thread's model would. */
async function recordAnswer(f: DeliveryFixture, words: string): Promise<string> {
  const tool = f.ctx.tools.get('record_answer', f.agent())
  const callId = ToolCallId(`guard-call-${++calls}`)
  const args = { id: 'D1', words, options: ['A'] }
  const exec: ToolRunContext = {
    callId, rootCallId: callId, name: 'record_answer', arguments: args, signal: new AbortController().signal,
    token: Symbol('call') as ToolExecutionToken, agent: f.agent(), deferContext: () => undefined, concludeTurn: () => undefined,
  }
  return (await tool!.execute(args, exec) as { text: string }).text
}

/** A decision whose answer the thread read and the user then cancelled. */
async function stopped(): Promise<{ f: DeliveryFixture; item: DecisionRecord }> {
  const f = await deliveryFixture()
  const item = await f.raise()
  await f.store.enable(thread, 'view')
  const answered = await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  if (answered.outcome !== 'recorded') throw new Error(answered.outcome)
  await f.settle()
  expect(await f.service.cancelAnswer({ itemId: item.id, answerId: f.decision(item).answers[0]!.id })).toMatchObject({ outcome: 'stop_sent' })
  await f.settle()
  expect(f.decision(item)).toMatchObject({ state: 'open', answers: [{ cancel: { kind: 'stop', delivery: { stage: 'read' } } }] })
  return { f, item }
}

it('refuses the cancelled answer while the log holds only this plugin\'s own messages, and accepts it after the user types anything', async () => {
  const { f, item } = await stopped()
  const cancelledAt = f.decision(item).answers[0]!.cancel!.at
  expect(f.logged().map(message => 'rpcId' in message.source ? message.source.rpcId.replace(/^dui-[0-9a-f-]{36}/u, 'dui-<id>') : ''))
    .toEqual(['dui-<id>', 'dui-<id>:cancel'])
  await expect(recordAnswer(f, 'D1: A')).rejects.toMatchObject({ code: 'DECISIONS_ANSWER_CANCELLED' })
  await f.service.followUp({ itemId: item.id, text: 'Why A?', from: 'view' })
  await f.settle()
  expect(f.logged()).toHaveLength(3)
  expect(await userSpokeSince(f.ctx, f.agent(), cancelledAt), 'a follow-up sent from the view is the plugin\'s message').toBe(false)
  await expect(recordAnswer(f, 'D1: A')).rejects.toThrow(/^D1: the user cancelled the answer "A" .+, and D1 is open\. Do not act on that answer/u)
  expect(f.decision(item).state).toBe('open')
  await f.chat('ok')
  await f.settle()
  expect(await userSpokeSince(f.ctx, f.agent(), cancelledAt)).toBe(true)
  expect(await userSpokeSince(f.ctx, f.agent(), new Date(Date.now() + 60_000).toISOString()), 'a time after the message').toBe(false)
  expect((await recordAnswer(f, 'A after all')).split('\n')).toEqual([
    'D1: answer recorded ("A after all", option A).', '',
    expect.stringMatching(/^Since your last call: the user answered D1 in the Decisions view \("A", option A: "Post the reply\."\) /u),
  ])
  expect(f.decision(item)).toMatchObject({ state: 'answered', answers: [{ cancel: { kind: 'stop' } }, { words: 'A after all', givenIn: 'chat' }] })
})

it('gives the same answers after a Host restart, from the stored log', async () => {
  const { f: before, item } = await stopped()
  const cancelledAt = before.decision(item).answers[0]!.cancel!.at
  const f = await before.restart()
  await f.service.followUp({ itemId: item.id, text: 'Still there?', from: 'view' })
  await f.settle()
  expect(await userSpokeSince(f.ctx, f.agent(), cancelledAt)).toBe(false)
  await expect(recordAnswer(f, 'D1: A')).rejects.toMatchObject({ code: 'DECISIONS_ANSWER_CANCELLED' })
  await f.chat('Use A.')
  await f.settle()
  const after = await f.restart()
  await after.service.followUp({ itemId: item.id, text: 'And now?', from: 'view' })
  await after.settle()
  expect(await userSpokeSince(after.ctx, after.agent(), cancelledAt)).toBe(true)
  expect((await recordAnswer(after, 'Use A.')).split('\n')[0]).toBe('D1: answer recorded ("Use A.", option A).')
})
