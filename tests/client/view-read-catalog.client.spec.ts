// @vitest-environment jsdom
/** The catalog applies every frame of `decisions/follow`, survives a lost connection and stops with its owner. */
import { Context } from '@deepseek-ai/cordis'
import { TestRemote } from '@deepseek-ai/dsh-client-test-runtime'
import type { DecisionsFollowFrame } from '../../src/host/types.ts'
import { expect, it, onTestFinished, vi } from 'vitest'
import type { CatalogState } from '../../src/client/contract.ts'
import { applyFrame, createCatalogSource, hasUnseenAnswer, urgencyRank, waitingOnUser } from '../../src/client/data/catalog.ts'
import { itemId, OTHER, SID, summary, threadSummary } from './view-read-fixtures.client.ts'

const EMPTY: CatalogState = { status: 'loading', threads: new Map(), itemsBySession: new Map() }

function after(...frames: DecisionsFollowFrame[]): CatalogState {
  return frames.reduce(applyFrame, EMPTY)
}

it('groups a baseline by thread and becomes ready', () => {
  const state = after({ type: 'baseline', threads: [threadSummary()], items: [summary(1), summary(2), summary(3, { sessionId: OTHER })] })
  expect(state.status).toBe('ready')
  expect([...state.threads.keys()]).toEqual([SID])
  expect(state.itemsBySession.get(SID)!.map(item => item.number)).toEqual([1, 2])
  expect(state.itemsBySession.get(OTHER)!.map(item => item.number)).toEqual([3])
})

it('adds, replaces and removes an item, and drops a thread that has none left', () => {
  const added = after({ type: 'item', item: summary(1) }, { type: 'item', item: summary(2) })
  expect(added.itemsBySession.get(SID)!.map(item => item.title)).toEqual(['Decision 1', 'Decision 2'])
  const replaced = applyFrame(added, { type: 'item', item: summary(1, { title: 'Rewritten' }) })
  expect(replaced.itemsBySession.get(SID)!.map(item => item.title)).toEqual(['Rewritten', 'Decision 2'])
  expect(added.itemsBySession.get(SID)!.map(item => item.title)).toEqual(['Decision 1', 'Decision 2'])
  const one = applyFrame(replaced, { type: 'item-removed', id: itemId('dui_1'), sessionId: SID })
  expect(one.itemsBySession.get(SID)!.map(item => item.number)).toEqual([2])
  const none = applyFrame(one, { type: 'item-removed', id: itemId('dui_2'), sessionId: SID })
  expect(none.itemsBySession.has(SID)).toBe(false)
})

it('keeps its identity when a frame removes something it does not hold', () => {
  const state = after({ type: 'item', item: summary(1) })
  expect(applyFrame(state, { type: 'item-removed', id: itemId('dui_9'), sessionId: SID })).toBe(state)
  expect(applyFrame(state, { type: 'item-removed', id: itemId('dui_1'), sessionId: OTHER })).toBe(state)
  expect(applyFrame(state, { type: 'thread-removed', sessionId: SID })).toBe(state)
})

it('adds, replaces and removes a thread', () => {
  const added = after({ type: 'thread', thread: threadSummary({ enabled: false }) })
  expect(added.threads.get(SID)!.enabled).toBe(false)
  const enabled = applyFrame(added, { type: 'thread', thread: threadSummary() })
  expect(enabled.threads.get(SID)!.enabled).toBe(true)
  expect(applyFrame(enabled, { type: 'thread-removed', sessionId: SID }).threads.size).toBe(0)
})

it('lists the decisions that wait on the user by urgency, then number', () => {
  const state = after({ type: 'baseline', threads: [], items: [
    summary(1), summary(2, { urgency: 'low' }), summary(3, { urgency: 'now' }), summary(4, { urgency: 'soon' }),
    summary(5, { urgency: 'no_clock' }), summary(6, { urgency: 'now' }), summary(7, { move: 'thread' }),
    summary(8, { kind: 'qa' }), summary(9, { sessionId: OTHER }),
  ] })
  expect(waitingOnUser(state, SID).map(item => item.number)).toEqual([3, 6, 4, 5, 2, 1])
  expect(waitingOnUser(state, OTHER).map(item => item.number)).toEqual([9])
  expect(waitingOnUser(EMPTY, SID)).toEqual([])
  expect([urgencyRank('now'), urgencyRank('low'), urgencyRank(undefined)]).toEqual([0, 3, 4])
})

it('reports an unseen answer per thread', () => {
  const state = after({ type: 'baseline', threads: [], items: [summary(1, { kind: 'qa', state: 'live', unseenAnswer: true }), summary(2, { sessionId: OTHER })] })
  expect(hasUnseenAnswer(state, SID)).toBe(true)
  expect(hasUnseenAnswer(state, OTHER)).toBe(false)
  expect(hasUnseenAnswer(EMPTY, SID)).toBe(false)
})

interface StreamOptions {
  open(signal: AbortSignal): unknown
  ended(accepted: boolean): Error
  carrierFailed(error: Error): void
}

function source(frames: readonly DecisionsFollowFrame[], failure?: Error) {
  const release = Promise.withResolvers<undefined>()
  const accept = vi.fn()
  const dispose = vi.fn(async () => { release.resolve(undefined) })
  const follow = vi.fn()
  const opened: StreamOptions[] = []
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  ctx.provide('remote', {
    decisions: { follow },
    $stream: (options: StreamOptions) => {
      opened.push(options)
      return {
        async * [Symbol.asyncIterator]() {
          for (const value of frames) yield { value, accept }
          await release.promise
          if (failure !== undefined) throw failure
        },
        dispose,
      }
    },
  })
  return { catalog: createCatalogSource(ctx), opened, accept, dispose, follow, release }
}

it('follows the stream from start, accepts the baseline only, and publishes each frame', async () => {
  const b = source([{ type: 'baseline', threads: [threadSummary()], items: [summary(1)] }, { type: 'item', item: summary(2) }])
  expect(b.catalog.state.getSnapshot()).toEqual(EMPTY)
  expect(b.opened).toHaveLength(0)
  const stop = b.catalog.start()
  await vi.waitFor(() => { expect(b.catalog.state.getSnapshot().itemsBySession.get(SID)).toHaveLength(2) })
  expect(b.catalog.state.getSnapshot().status).toBe('ready')
  expect(b.accept).toHaveBeenCalledOnce()
  const signal = new AbortController().signal
  b.opened[0]!.open(signal)
  expect(b.follow).toHaveBeenCalledExactlyOnceWith(signal)
  expect(b.opened[0]!.ended(true).message).toBe('Decisions catalog stream ended')
  stop()
})

it('starts once however often it is asked, and stops when its last caller has released it', async () => {
  const b = source([])
  const first = b.catalog.start()
  const second = b.catalog.start()
  expect(b.opened).toHaveLength(1)
  first()
  first()
  expect(b.dispose).not.toHaveBeenCalled()
  second()
  expect(b.dispose).toHaveBeenCalledOnce()
  second()
  first()
  expect(b.dispose).toHaveBeenCalledOnce()
  const again = b.catalog.start()
  expect(b.opened).toHaveLength(2)
  again()
  expect(b.dispose).toHaveBeenCalledTimes(2)
})

it('marks the rows stale while the connection is lost and ready again on the next baseline', async () => {
  const b = source([{ type: 'baseline', threads: [], items: [summary(1)] }])
  const stop = b.catalog.start()
  await vi.waitFor(() => { expect(b.catalog.state.getSnapshot().status).toBe('ready') })
  b.opened[0]!.carrierFailed(new Error('connection lost'))
  expect(b.catalog.state.getSnapshot().status).toBe('error')
  expect(b.catalog.state.getSnapshot().itemsBySession.get(SID)).toHaveLength(1)
  expect(applyFrame(b.catalog.state.getSnapshot(), { type: 'baseline', threads: [], items: [] }).status).toBe('ready')
  stop()
})

it('marks the rows stale after a terminal stream failure, but not when its owner stopped it', async () => {
  const failed = source([{ type: 'baseline', threads: [], items: [] }], new Error('stream ended'))
  const stopFailed = failed.catalog.start()
  await vi.waitFor(() => { expect(failed.catalog.state.getSnapshot().status).toBe('ready') })
  failed.release.resolve(undefined)
  await vi.waitFor(() => { expect(failed.catalog.state.getSnapshot().status).toBe('error') })
  stopFailed()

  const stopped = source([{ type: 'baseline', threads: [], items: [] }], new Error('disposed'))
  const stop = stopped.catalog.start()
  await vi.waitFor(() => { expect(stopped.catalog.state.getSnapshot().status).toBe('ready') })
  stop()
  await new Promise((resolve) => { setTimeout(resolve, 0) })
  expect(stopped.catalog.state.getSnapshot().status).toBe('ready')
})

function carrier(message: string): Error {
  return Object.assign(new Error(message), { code: 'gateway/carrier-lost' as const })
}

function recoveringSource() {
  const firstLost = Promise.withResolvers<undefined>()
  let reachable = false
  const follow = vi.fn((signal: AbortSignal): AsyncIterable<DecisionsFollowFrame> => ({
    async * [Symbol.asyncIterator]() {
      const opening = follow.mock.calls.length
      if (opening === 1) {
        yield { type: 'baseline', threads: [threadSummary()], items: [summary(1)] }
        await firstLost.promise
      }
      if (!reachable) throw carrier('the Host is unreachable and no offline copy exists')
      yield { type: 'baseline', threads: [threadSummary()], items: [summary(1), summary(2)] }
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
  }))
  const ctx = new Context()
  new TestRemote(ctx, { decisions: { follow } })
  onTestFinished(async () => { await ctx.fiber.dispose() })
  return { catalog: createCatalogSource(ctx), firstLost, follow, recover: () => { reachable = true } }
}

it('reopens after two offline openings exhaust the stream retry on one generation', async () => {
  vi.useFakeTimers()
  onTestFinished(() => { vi.useRealTimers() })
  const b = recoveringSource()
  const stop = b.catalog.start()
  await vi.advanceTimersByTimeAsync(0)
  expect(b.catalog.state.getSnapshot().status).toBe('ready')

  b.firstLost.reject(carrier('api gateway: Remote stream WebSocket closed'))
  await vi.advanceTimersByTimeAsync(0)
  expect(b.follow).toHaveBeenCalledTimes(2)
  expect(b.catalog.state.getSnapshot().status).toBe('error')

  b.recover()
  await vi.advanceTimersByTimeAsync(1_000)
  expect(b.follow).toHaveBeenCalledTimes(3)
  expect(b.catalog.state.getSnapshot().status).toBe('ready')
  expect(b.catalog.state.getSnapshot().itemsBySession.get(SID)).toHaveLength(2)
  stop()
})

it('caps terminal reopen back-off and stops reconnecting when released', async () => {
  vi.useFakeTimers()
  onTestFinished(() => { vi.useRealTimers() })
  const b = recoveringSource()
  const stop = b.catalog.start()
  await vi.advanceTimersByTimeAsync(0)
  b.firstLost.reject(carrier('api gateway: Remote stream WebSocket closed'))
  await vi.advanceTimersByTimeAsync(0)
  expect(b.follow).toHaveBeenCalledTimes(2)

  for (const delay of [1_000, 2_000, 4_000, 5_000, 5_000]) {
    await vi.advanceTimersByTimeAsync(delay - 1)
    const before = b.follow.mock.calls.length
    await vi.advanceTimersByTimeAsync(1)
    expect(b.follow).toHaveBeenCalledTimes(before + 2)
  }
  stop()
  const stoppedAt = b.follow.mock.calls.length
  await vi.advanceTimersByTimeAsync(60_000)
  expect(b.follow).toHaveBeenCalledTimes(stoppedAt)
})
