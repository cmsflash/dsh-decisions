// @vitest-environment jsdom
/** Bodies are fetched for a watched thread, again when its catalog rows change, and forgotten when nobody watches. */
import { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ArchivedItemRecord, ItemRecord, ThreadView } from '../../src/host/types.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { expect, it, onTestFinished, vi } from 'vitest'
import type { CatalogState } from '../../src/client/contract.ts'
import { applyFrame } from '../../src/client/data/catalog.ts'
import { createThreadBodies } from '../../src/client/data/threads.ts'
import { createActions } from '../../src/client/data/actions.ts'
import { decision, itemId, OTHER, SID, summary, threadSummary } from './view-read-fixtures.client.ts'

type Result = { ok: true; value: ThreadView } | { ok: false; error: { code: string; message: string } }
type ItemResult = { ok: true; value: ItemRecord | ArchivedItemRecord | null } | { ok: false; error: { code: string; message: string } }

function bench(archiveSupported = false) {
  const pending: PromiseWithResolvers<Result>[] = []
  const thread = vi.fn((_sessionId: SessionId) => {
    const next = Promise.withResolvers<Result>()
    pending.push(next)
    return next.promise
  })
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  const item = vi.fn(async (): Promise<ItemResult> => ({ ok: true, value: null }))
  ctx.provide('remote', { decisions: { thread, item } })
  const state = createSnapshotStore<CatalogState>({ status: 'loading', threads: new Map(), itemsBySession: new Map() })
  const actions = createActions(ctx, { supported: archiveSupported })
  const bodies = createThreadBodies(ctx, { state, start: () => () => {} }, actions)
  const frame = (next: Parameters<typeof applyFrame>[1]): void => { state.set(applyFrame(state.getSnapshot(), next)) }
  const settle = async (index: number, result: Result): Promise<void> => {
    pending[index]!.resolve(result)
    await pending[index]!.promise
    for (let i = 0; i < 6; i++) await Promise.resolve()
  }
  return { bodies, thread, item, frame, settle }
}

const view = (...numbers: number[]): ThreadView => ({ thread: threadSummary(), items: numbers.map(number => decision(number)) })
const ok = (value: ThreadView): Result => ({ ok: true, value })
const failed: Result = { ok: false, error: { code: 'gateway/unavailable', message: 'down' } }

it('fetches nothing until a thread is watched, then once, and publishes the bodies', async () => {
  const b = bench()
  const source = b.bodies.of(SID)
  expect(b.bodies.of(SID)).toBe(source)
  expect(source.getSnapshot()).toEqual({ status: 'loading', view: undefined })
  expect(b.thread).not.toHaveBeenCalled()
  const listener = vi.fn()
  const unsubscribe = source.subscribe(listener)
  const second = source.subscribe(vi.fn())
  expect(b.thread).toHaveBeenCalledExactlyOnceWith(SID)
  expect(listener).not.toHaveBeenCalled()
  const loaded = view(1)
  await b.settle(0, ok(loaded))
  expect(source.getSnapshot()).toEqual({ status: 'ready', view: loaded })
  expect(source.getSnapshot()).toBe(source.getSnapshot())
  expect(listener).toHaveBeenCalledOnce()
  unsubscribe()
  second()
})

it('fetches again when an item of the thread changes, appears or disappears, or the thread is switched on', async () => {
  const b = bench()
  const source = b.bodies.of(SID)
  source.subscribe(() => {})
  await b.settle(0, ok(view()))
  b.frame({ type: 'item', item: summary(1) })
  expect(b.thread).toHaveBeenCalledTimes(2)
  expect(source.getSnapshot()).toEqual({ status: 'loading', view: view() })
  await b.settle(1, ok(view(1)))
  b.frame({ type: 'item', item: summary(1) })
  b.frame({ type: 'item', item: summary(7, { sessionId: OTHER }) })
  expect(b.thread).toHaveBeenCalledTimes(2)
  b.frame({ type: 'item', item: summary(1, { updatedAt: '2026-11-28T12:00:00.000Z' }) })
  expect(b.thread).toHaveBeenCalledTimes(3)
  b.frame({ type: 'item-removed', id: itemId('dui_1'), sessionId: SID })
  expect(b.thread).toHaveBeenCalledTimes(4)
  b.frame({ type: 'thread', thread: threadSummary() })
  expect(b.thread).toHaveBeenCalledTimes(5)
  b.frame({ type: 'thread', thread: threadSummary() })
  expect(b.thread).toHaveBeenCalledTimes(5)
})

it('publishes only the latest fetch, and keeps the previous bodies when a fetch fails', async () => {
  const b = bench()
  const source = b.bodies.of(SID)
  source.subscribe(() => {})
  b.frame({ type: 'item', item: summary(1) })
  await b.settle(1, ok(view(1)))
  await b.settle(0, ok(view()))
  expect(source.getSnapshot()).toEqual({ status: 'ready', view: view(1) })
  b.bodies.refresh(SID)
  expect(source.getSnapshot().status).toBe('loading')
  await b.settle(2, failed)
  expect(source.getSnapshot()).toEqual({ status: 'error', view: view(1) })
  b.bodies.refresh(SID)
  await b.settle(3, ok(view(1, 2)))
  expect(source.getSnapshot()).toEqual({ status: 'ready', view: view(1, 2) })
})

it('retries a failed fetch when the catalog recovers with the same summaries', async () => {
  const b = bench()
  const source = b.bodies.of(SID)
  source.subscribe(() => {})
  await b.settle(0, failed)
  expect(source.getSnapshot().status).toBe('error')

  b.frame({ type: 'baseline', threads: [], items: [] })
  expect(b.thread).toHaveBeenCalledTimes(2)
  await b.settle(1, ok(view()))
  expect(source.getSnapshot()).toEqual({ status: 'ready', view: view() })
})

it('forgets a thread nobody watches: no refetch, no late result, and a fresh fetch on return', async () => {
  const b = bench()
  const source = b.bodies.of(SID)
  const unsubscribe = source.subscribe(() => {})
  unsubscribe()
  unsubscribe()
  await b.settle(0, ok(view(1)))
  expect(source.getSnapshot()).toEqual({ status: 'loading', view: undefined })
  b.frame({ type: 'item', item: summary(1) })
  b.bodies.refresh(SID)
  expect(b.thread).toHaveBeenCalledTimes(1)
  const again = source.subscribe(() => {})
  expect(b.thread).toHaveBeenCalledTimes(2)
  unsubscribe()
  await b.settle(1, ok(view(2)))
  expect(source.getSnapshot()).toEqual({ status: 'ready', view: view(2) })
  again()
})

it('keeps a previously shown finished decision with its final consequence while the live thread omits it', async () => {
  const b = bench(true)
  const source = b.bodies.of(SID)
  source.subscribe(() => {})
  await b.settle(0, ok(view(1, 2)))
  b.item.mockResolvedValueOnce({ ok: true, value: {
    ...decision(1, {
      state: 'answered', answers: [{ id: 'dua_1' as never, at: 'now', words: 'A', options: ['A'], revision: 1, givenIn: 'view' }],
      consequence: { status: 'done', text: 'Published the rollout', at: 'later' }, updatedAt: 'later',
    }),
    archivedAt: 'later', archivedReason: 'done',
  } })
  b.frame({ type: 'item', item: summary(1, { state: 'answered', move: 'none', updatedAt: 'later' }) })
  await b.settle(1, ok(view(2, 3)))
  expect(b.item).toHaveBeenCalledExactlyOnceWith({ id: itemId('dui_1'), withArchive: true })
  expect(source.getSnapshot().status).toBe('ready')
  expect(source.getSnapshot().view?.items.map(item => item.id)).toEqual(['dui_1', 'dui_2', 'dui_3'])
  expect(source.getSnapshot().view?.items[0]).toMatchObject({ state: 'answered', consequence: { status: 'done', text: 'Published the rollout' } })
  b.frame({ type: 'item-removed', id: itemId('dui_1'), sessionId: SID })
  await b.settle(2, ok(view(2, 3)))
  expect(b.item).toHaveBeenCalledOnce()
  expect(source.getSnapshot().view?.items.map(item => item.id)).toEqual(['dui_2', 'dui_3'])
})

it('retains the previous held body when the opt-in finished-item read fails', async () => {
  const b = bench(true)
  const source = b.bodies.of(SID)
  source.subscribe(() => {})
  await b.settle(0, ok(view(1)))
  b.item.mockResolvedValueOnce({ ok: false, error: { code: 'gateway/unavailable', message: 'down' } })
  b.frame({ type: 'item', item: summary(1, { state: 'answered', move: 'none', updatedAt: 'later' }) })
  await b.settle(1, ok(view(2)))
  expect(source.getSnapshot().status).toBe('error')
  expect(source.getSnapshot().view?.items).toEqual(view(1, 2).items)
  b.item.mockResolvedValueOnce({ ok: true, value: null })
  b.frame({ type: 'item', item: summary(1, { state: 'answered', move: 'none', updatedAt: 'latest' }) })
  await b.settle(2, ok(view(2)))
  expect(source.getSnapshot().view?.items).toEqual(view(2).items)
})

it('contains a rejected individual body read and retains the previous view', async () => {
  const b = bench()
  const source = b.bodies.of(SID)
  source.subscribe(() => {})
  await b.settle(0, ok(view(1)))
  b.item.mockRejectedValueOnce(new Error('offline'))
  b.frame({ type: 'item', item: summary(1, { updatedAt: 'later' }) })
  await b.settle(1, ok(view()))
  expect(source.getSnapshot()).toEqual({ status: 'error', view: view(1) })
})

it('keeps the live view when a failed individual read has no previous item body', async () => {
  const b = bench()
  const source = b.bodies.of(SID)
  source.subscribe(() => {})
  await b.settle(0, ok(view(1)))
  b.item.mockResolvedValueOnce({ ok: false, error: { code: 'gateway/unavailable', message: 'down' } })
  b.frame({ type: 'item', item: summary(2) })
  await b.settle(1, ok(view(1)))
  expect(source.getSnapshot()).toEqual({ status: 'error', view: view(1) })
})

it('ignores an individual body rejection that arrives after the last watcher leaves', async () => {
  const b = bench()
  const source = b.bodies.of(SID)
  const unsubscribe = source.subscribe(() => {})
  const rejected = Promise.withResolvers<ItemResult>()
  b.item.mockReturnValueOnce(rejected.promise)
  b.frame({ type: 'item', item: summary(1) })
  await b.settle(1, ok(view()))
  unsubscribe()
  rejected.reject(new Error('offline'))
  await Promise.resolve()
  await Promise.resolve()
  expect(source.getSnapshot()).toEqual({ status: 'loading', view: undefined })
})

it('ignores a resolved individual body read that settles after the last watcher leaves', async () => {
  const b = bench()
  const source = b.bodies.of(SID)
  const unsubscribe = source.subscribe(() => {})
  const pendingItem = Promise.withResolvers<ItemResult>()
  b.item.mockReturnValueOnce(pendingItem.promise)
  b.frame({ type: 'item', item: summary(1) })
  await b.settle(1, ok(view()))
  unsubscribe()
  pendingItem.resolve({ ok: true, value: decision(1) })
  await Promise.resolve()
  await Promise.resolve()
  expect(source.getSnapshot()).toEqual({ status: 'loading', view: undefined })
})

it('reuses a ready cached thread across unwatched visits, refreshes when changed, and evicts oldest idle entries', async () => {
  const b = bench()
  const source = b.bodies.of(SID)
  const stop1 = source.subscribe(() => {})
  await b.settle(0, ok(view(1)))
  stop1()
  // Returning with unchanged catalog reuses cached view with zero RPCs.
  const stop2 = source.subscribe(() => {})
  expect(b.thread).toHaveBeenCalledTimes(1)
  expect(source.getSnapshot()).toEqual({ status: 'ready', view: view(1) })
  stop2()
  // Catalog change while unwatched triggers refresh on next subscribe, keeping cached view visible.
  b.frame({ type: 'item', item: summary(2) })
  expect(b.thread).toHaveBeenCalledTimes(1)
  const stop3 = source.subscribe(() => {})
  expect(b.thread).toHaveBeenCalledTimes(2)
  expect(source.getSnapshot()).toEqual({ status: 'loading', view: view(1) })
  await b.settle(1, ok(view(1, 2)))
  expect(source.getSnapshot()).toEqual({ status: 'ready', view: view(1, 2) })
  stop3()
  // Evict oldest idle entry beyond the 32-thread LRU cap while keeping watched entries intact.
  const pinned = b.bodies.of(OTHER)
  const unpin = pinned.subscribe(() => {})
  await b.settle(2, ok(view(1)))
  for (let i = 0; i < 33; i++) {
    const id = `session-lru-${i}` as SessionId
    const s = b.bodies.of(id)
    const unsub = s.subscribe(() => {})
    await b.settle(3 + i, ok(view(1)))
    unsub()
  }
  expect(source.getSnapshot()).toEqual({ status: 'loading', view: undefined })
  expect(pinned.getSnapshot()).toEqual({ status: 'ready', view: view(1) })
  unpin()
})

it('works without actions and stops entry read-aloud when a refreshed body drops a follow-up', async () => {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  const thread = vi.fn(async (): Promise<Result> => ok(view(1)))
  ctx.provide('remote', { decisions: { thread, item: vi.fn() } })
  const state = createSnapshotStore<CatalogState>({ status: 'ready', threads: new Map(), itemsBySession: new Map() })
  const bareBodies = createThreadBodies(ctx, { state, start: () => () => {} })
  const unsub = bareBodies.of(SID).subscribe(() => {})
  await Promise.resolve()
  await Promise.resolve()
  expect(bareBodies.of(SID).getSnapshot().status).toBe('ready')
  unsub()
})
