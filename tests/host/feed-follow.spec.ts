/** `decisions/follow`: one baseline, then one frame per stored change in write order, and the Remote reads beside it. */
import { Context } from '@deepseek-ai/cordis'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import SessionStore from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { expect, it, onTestFinished } from 'vitest'
import { MemoryMediaPool, MemoryStorageBackend } from '@dsh-checkout/storage-domain-test-memory'
import { followFrames } from '../../src/host/feed.ts'
import DecisionsService from '../../src/host/index.ts'
import type { DecisionsFollowFrame } from '../../src/host/types.ts'
import { content, one, openStore, START, two } from './store.fixture.ts'
import { remoteResultSchemas } from '../../src/host/remote-results.ts'

const brief = (frame: DecisionsFollowFrame): string => {
  switch (frame.type) {
    case 'baseline': return `baseline ${frame.threads.length} ${frame.items.map(item => item.label).join(',')}`
    case 'item': return `item ${frame.item.label} ${frame.item.state} ${frame.item.move}`
    case 'thread': return `thread ${frame.thread.sessionId} ${frame.thread.enabled ? 'enabled' : 'off'}`
    case 'item-removed': return `removed ${frame.id}`
    case 'thread-removed': return `thread removed ${frame.sessionId}`
  }
}

async function take(frames: AsyncIterator<DecisionsFollowFrame>, count: number): Promise<string[]> {
  const taken: string[] = []
  while (taken.length < count) {
    const next = await frames.next()
    if (next.done === true) break
    taken.push(brief(next.value))
  }
  return taken
}

async function service() {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(SystemPrompt, {})
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(Storage)
  const backend = new MemoryStorageBackend(new MemoryMediaPool())
  ctx.effect(() => ctx.storage.backend.register('fixture', backend))
  const facility = new DomainFacility(ctx, { backend: 'fixture' })
  ctx.effect(() => {
    const unmount = ctx.storage.mount('domain', facility)
    ctx.provide('storageDomain', facility)
    return async () => { await facility.closeAll(); unmount() }
  })
  ctx.provide('workspaceRegistry', {} as never)
  ctx.provide('sessionQuery', { observeSession: () => Promise.resolve({ [Symbol.dispose]: () => {} }) } as never)
  const plugin = await ctx.plugin(DecisionsService)
  return { decisions: ctx.decisions, plugin, ctx }
}

it('sends the catalog as a baseline, then one frame per stored change in write order', async () => {
  const { store } = await openStore()
  const existing = await store.raiseDecision(one, content(), {})
  await store.enable(two, 'skill')
  const abort = new AbortController()
  const frames = followFrames(store, abort.signal)[Symbol.asyncIterator]()
  const baseline = await frames.next()
  expect(baseline.value).toMatchObject({
    type: 'baseline',
    threads: [{ sessionId: one, enabled: false }, { sessionId: two, enabled: true }],
    items: [{ id: existing.id, label: 'D1', state: 'open', move: 'user', raisedAt: START }],
  })
  const family = await store.askQuestion(two, { question: 'What is ISTIO?', askedIn: 'view' })
  await store.recordAnswer(existing.id, { words: 'A', options: ['A'], givenIn: 'view' })
  await store.drop(family.id, 'user')
  await store.log(one, { entryKind: 'call', title: 'Rebased', text: 'Rebased.' })
  expect(await take(frames, 7)).toEqual([
    'thread session-two enabled', 'item Q1 live thread', 'item D1 answered thread', 'item Q1 dropped none', 'thread session-two enabled',
    'thread session-one off', 'item S1 logged none',
  ])
  abort.abort()
  expect(await frames.next()).toEqual({ done: true, value: undefined })
})

it('re-sends the rows of a thread whose record changed what they show', async () => {
  const { store, clock } = await openStore()
  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'view', answer: 'A service mesh.' })
  await store.raiseDecision(one, content(), {})
  const abort = new AbortController()
  const frames = followFrames(store, abort.signal)[Symbol.asyncIterator]()
  expect((await frames.next()).value).toMatchObject({ items: [{ label: 'D1' }, { label: 'Q1', unseenAnswer: true }] })
  clock.advance(1000)
  await store.markQaSeen(one)
  const [thread, item, none] = [await frames.next(), await frames.next(), Promise.race([frames.next(), Promise.resolve('idle')])]
  expect(thread.value).toMatchObject({ type: 'thread', thread: { qaSeenAt: clock.now() } })
  expect(item.value).toMatchObject({ type: 'item', item: { id: family.id, unseenAnswer: false } })
  expect(await none).toBe('idle')
  abort.abort()
})

it('ends a waiting stream on abort, stops listening, and sends nothing on a signal that is already aborted', async () => {
  const { store } = await openStore()
  const abort = new AbortController()
  const frames = followFrames(store, abort.signal)[Symbol.asyncIterator]()
  await frames.next()
  const waiting = frames.next()
  abort.abort()
  expect(await waiting).toEqual({ done: true, value: undefined })
  const seen: DecisionsFollowFrame[] = []
  for await (const frame of followFrames(store, abort.signal)) seen.push(frame)
  expect(seen).toEqual([])
})

it('stops listening when the reader leaves, and reports an item the store removed', async () => {
  const { store } = await openStore()
  const listeners = new Set<(change: Parameters<Parameters<typeof store.onChange>[0]>[0]) => void>()
  const subscribe = store.onChange.bind(store)
  store.onChange = (listener) => {
    listeners.add(listener)
    const off = subscribe(listener)
    return () => { listeners.delete(listener); off() }
  }
  const log = await store.log(one, { entryKind: 'call', title: 'Rebased', text: 'Rebased.' })
  const frames = followFrames(store, new AbortController().signal)[Symbol.asyncIterator]()
  await frames.next()
  expect(listeners.size).toBe(1)
  for (const listener of listeners) listener({ removedItem: log })
  expect((await frames.next()).value).toEqual({ type: 'item-removed', id: log.id, sessionId: one })
  await frames.return?.()
  expect(listeners.size).toBe(0)
})

it('follows, reads, enables and marks seen through the service', async () => {
  const { decisions } = await service()
  const abort = new AbortController()
  const frames = decisions.follow(abort.signal)[Symbol.asyncIterator]()
  const baseline = await frames.next()
  expect(baseline.value).toEqual({ type: 'baseline', threads: [], items: [] })
  expect(remoteResultSchemas.follow.parse(baseline.value)).toEqual(baseline.value)
  expect(await decisions.thread(one)).toEqual({ thread: null, items: [] })
  await decisions.enable(one)
  expect(decisions.store.thread(one)).toMatchObject({ enabled: true, enabledBy: 'view' })
  const decision = await decisions.store.raiseDecision(one, content(), {})
  expect(await decisions.item(decision.id)).toBe(decision)
  const thread = await decisions.thread(one)
  expect(thread).toEqual({
    thread: { sessionId: one, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items: [decision],
  })
  expect(remoteResultSchemas.thread.parse(thread)).toEqual(thread)
  expect(remoteResultSchemas.item.parse(decision)).toEqual(decision)
  const dropped = await decisions.drop({ itemId: decision.id })
  expect(dropped).toMatchObject({ state: 'dropped' })
  expect(await decisions.restore({ itemId: decision.id })).toMatchObject({ state: 'open' })
  await decisions.markSeen(one)
  expect(decisions.store.thread(one)?.qaSeenAt).toBeDefined()
  expect(await take(frames, 8)).toEqual([
    'thread session-one enabled', 'thread session-one enabled', 'item D1 open user', 'item D1 dropped none', 'thread session-one enabled',
    'item D1 open user', 'thread session-one enabled', 'thread session-one enabled',
  ])
  abort.abort()
  expect(await take(frames, 1)).toEqual([])
})

it('removes tool registrations on disable and restores them and a catalog stream on re-enable', async () => {
  const { decisions, plugin, ctx } = await service()
  const names = () => ctx.tools.getAll().map(tool => tool.name).filter(name => ['answer_question', 'drop_items', 'log_call', 'raise_decision', 'read_decisions', 'record_answer', 'record_question', 'restore_question', 'revise_decision', 'update_decision'].includes(name)).sort()
  expect(names()).toHaveLength(10)
  const first = decisions.follow(new AbortController().signal)[Symbol.asyncIterator]()
  expect((await first.next()).value).toMatchObject({ type: 'baseline', threads: [], items: [] })
  await plugin.dispose()
  expect(names()).toEqual([])
  const reopened = await ctx.plugin(DecisionsService)
  expect(names()).toHaveLength(10)
  const second = ctx.decisions.follow(new AbortController().signal)[Symbol.asyncIterator]()
  expect((await second.next()).value).toMatchObject({ type: 'baseline', threads: [], items: [] })
  await reopened.dispose()
})
