// @vitest-environment jsdom
/** Old Request handling, visit-only reconnect rows and loaded archive pages across mixed versions and live changes. */
import { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import type { ArchiveScope, CatalogState } from '../../src/client/contract.ts'
import { createArchiveSource } from '../../src/client/data/archive.ts'
import { createActions } from '../../src/client/data/actions.ts'
import { applyFrame } from '../../src/client/data/catalog.ts'
import { createThreadBodies } from '../../src/client/data/threads.ts'
import { listedDecisions } from '../../src/client/decisions/format.ts'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller/types'
import type { DecisionAnswerId } from '../../src/host/types.ts'
import { archivedDecision } from './archive-fixtures.client.ts'
import { decision, SID, summary, threadSummary } from './view-read-fixtures.client.ts'

function ctxFor(remote: object): Context {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  ctx.provide('remote', { decisions: remote })
  return ctx
}

const unavailable = { ok: false, error: { code: 'gateway/invocation-unavailable', message: 'Unavailable in this Host build.' } }

it('uses item facts instead of move for a done decision whose delivery is still unread', async () => {
  const answer = {
    id: brandString<DecisionAnswerId>('answer-one'), words: 'A', options: ['A'], at: '2026-11-28T10:00:00.000Z',
    revision: 1, givenIn: 'view' as const,
    delivery: { requestId: brandString<SessionRequestId>('answer-one'), stage: 'sent' as const },
  }
  const liveDone = decision(1, {
    state: 'answered', consequence: { status: 'done', text: 'Sent.', at: '2026-11-28T10:00:00.000Z' }, answers: [answer],
  })
  const archivedCount = vi.fn(async () => ({ ok: true, value: { decision: 0, qa: 0, log: 0 } }))
  const item = vi.fn(async () => ({ ok: true, value: liveDone }))
  const ctx = ctxFor({
    thread: async () => ({ ok: true, value: { thread: threadSummary(), items: [liveDone] } }), item, archivedCount,
  })
  const state = createSnapshotStore<CatalogState>({ status: 'loading', threads: new Map(), itemsBySession: new Map() })
  const archives = createArchiveSource(ctx, { state, start: () => () => {} })
  const actions = createActions(ctx, archives)
  afterEach(archives.start())
  state.set(applyFrame(state.getSnapshot(), {
    type: 'baseline', threads: [threadSummary()], items: [summary(1, { state: 'answered', move: 'none' })],
  }))
  await vi.waitFor(() => { expect(actions.archiveSupported).toBe(true) })
  const bodies = createThreadBodies(ctx, { state, start: () => () => {} }, actions)
  const source = bodies.of(SID)
  source.subscribe(() => {})
  await vi.waitFor(() => { expect(source.getSnapshot().status).toBe('ready') })
  const record = source.getSnapshot().view?.items[0]
  expect(record).not.toHaveProperty('archivedAt')
  expect(record).not.toHaveProperty('archivedReason')
  expect(record?.kind === 'decision' ? record.answers[0]?.delivery?.stage : undefined).toBe('sent')
  expect(item).toHaveBeenCalledWith({ id: liveDone.id, withArchive: true })
  await expect(ctx.remote.decisions.archivedCount({ kind: 'decision', sessionId: SID })).resolves.toMatchObject({
    ok: true, value: { decision: 0 },
  })
})

it('retries an opt-in body read in released string form after a Host downgrade', async () => {
  const item = vi.fn()
    .mockResolvedValueOnce({ ok: false, error: { code: 'gateway/bad-request', message: 'Invalid item request' } })
    .mockResolvedValue({ ok: true, value: decision(1) })
  const thread = vi.fn(async () => ({ ok: true, value: { thread: threadSummary(), items: [decision(2)] } }))
  const archivedCount = vi.fn().mockResolvedValueOnce({ ok: true, value: { decision: 0, qa: 0, log: 0 } }).mockResolvedValue(unavailable)
  const ctx = ctxFor({ thread, item, archivedCount })
  const state = createSnapshotStore<CatalogState>({ status: 'loading', threads: new Map(), itemsBySession: new Map() })
  const archives = createArchiveSource(ctx, { state, start: () => () => {} })
  const actions = createActions(ctx, archives)
  afterEach(archives.start())
  await vi.waitFor(() => { expect(actions.archiveSupported).toBe(true) })
  state.set(applyFrame(state.getSnapshot(), {
    type: 'baseline', threads: [threadSummary()], items: [summary(1, { state: 'answered', move: 'none' }), summary(2)],
  }))
  const rejections: unknown[] = []
  const onRejection = (reason: unknown): void => { rejections.push(reason) }
  process.on('unhandledRejection', onRejection)
  onTestFinished(() => { process.off('unhandledRejection', onRejection) })
  const bodies = createThreadBodies(ctx, { state, start: () => () => {} }, actions)
  const source = bodies.of(SID)
  onTestFinished(source.subscribe(() => {}))
  state.set({ ...state.getSnapshot(), status: 'error' })
  state.set({ ...state.getSnapshot(), status: 'ready' })
  await vi.waitFor(() => {
    expect(source.getSnapshot().status).toBe('ready')
    expect(archivedCount).toHaveBeenCalledTimes(2)
    expect(actions.archiveSupported).toBe(false)
  })
  expect(source.getSnapshot().view?.items).toHaveLength(1)
  expect(rejections).toEqual([])
  expect(archives.supported).toBe(false)
  expect(item).toHaveBeenNthCalledWith(1, { id: 'dui_1', withArchive: true })
  expect(item).toHaveBeenNthCalledWith(2, 'dui_1')
  expect(item).toHaveBeenCalledTimes(2)
})

it('gates archive body reads on a new successful probe after reconnection', async () => {
  const recovering = Promise.withResolvers<{ ok: true; value: { decision: number; qa: number; log: number } }>()
  const archivedCount = vi.fn(async () => ({ ok: true, value: { decision: 0, qa: 0, log: 0 } }))
  const item = vi.fn(async () => ({ ok: true, value: null }))
  const thread = vi.fn(async () => ({ ok: true, value: { thread: threadSummary(), items: [] } }))
  const ctx = ctxFor({ thread, item, archivedCount })
  const state = createSnapshotStore<CatalogState>({
    status: 'ready', threads: new Map([[SID, threadSummary()]]), itemsBySession: new Map([[SID, [summary(1)]]]),
  })
  const archives = createArchiveSource(ctx, { state, start: () => () => {} })
  const actions = createActions(ctx, archives)
  afterEach(archives.start())
  await vi.waitFor(() => { expect(actions.archiveSupported).toBe(true) })
  const bodies = createThreadBodies(ctx, { state, start: () => () => {} }, actions)
  bodies.of(SID).subscribe(() => {})
  await vi.waitFor(() => { expect(item).toHaveBeenCalledExactlyOnceWith({ id: 'dui_1', withArchive: true }) })
  state.set({ ...state.getSnapshot(), status: 'error' })
  state.set({ ...state.getSnapshot(), status: 'error' })
  expect(actions.archiveSupported).toBe(false)
  archivedCount.mockImplementationOnce(() => recovering.promise)
  state.set({ ...state.getSnapshot(), status: 'ready', itemsBySession: new Map([[SID, [summary(1, { updatedAt: 'reconnected' })]]]) })
  await vi.waitFor(() => { expect(item).toHaveBeenNthCalledWith(2, 'dui_1') })
  await vi.waitFor(() => { expect(archivedCount).toHaveBeenCalledTimes(2) })
  expect(actions.archiveSupported).toBe(false)
  recovering.resolve({ ok: true, value: { decision: 0, qa: 0, log: 0 } })
  await vi.waitFor(() => { expect(actions.archiveSupported).toBe(true) })
  state.set({ ...state.getSnapshot(), itemsBySession: new Map([[SID, [summary(1, { updatedAt: 'after-probe' })]]]) })
  await vi.waitFor(() => { expect(item).toHaveBeenNthCalledWith(3, { id: 'dui_1', withArchive: true }) })
})

it('keeps a finished decision through a reconnect without resurrecting user-archived items', async () => {
  const done = decision(1, { state: 'answered', consequence: { status: 'done', text: 'Posted.', at: 'now' } })
  let live = [decision(1), decision(2)]
  const thread = vi.fn(async () => ({ ok: true, value: { thread: threadSummary(), items: live } }))
  const item = vi.fn(async () => ({ ok: true, value: { ...done, archivedAt: 'now', archivedReason: 'done' } }))
  const ctx = ctxFor({ thread, item })
  const state = createSnapshotStore<CatalogState>({ status: 'loading', threads: new Map(), itemsBySession: new Map() })
  const frame = (next: Parameters<typeof applyFrame>[1]): void => { state.set(applyFrame(state.getSnapshot(), next)) }
  frame({ type: 'baseline', threads: [threadSummary()], items: [summary(1), summary(2)] })
  const bodies = createThreadBodies(ctx, { state, start: () => () => {} })
  const source = bodies.of(SID)
  source.subscribe(() => {})
  const settle = async (): Promise<void> => { await new Promise(resolve => setTimeout(resolve, 20)) }
  await settle()
  live = [decision(2)]
  frame({ type: 'item', item: summary(1, { state: 'answered', move: 'none', updatedAt: 'later' }) })
  await settle()
  expect(source.getSnapshot().view!.items.map(item => item.number)).toEqual([1, 2])
  frame({ type: 'baseline', threads: [threadSummary()], items: [summary(2)] })
  await settle()
  expect(source.getSnapshot().view!.items.map(item => item.number)).toEqual([1, 2])
  expect(listedDecisions(source.getSnapshot().view!.items).map(item => item.number)).toEqual([2])
  expect(source.getSnapshot().view?.items.find(item => item.id === done.id)).toMatchObject({ state: 'answered' })
})

it('retains all loaded archive pages through an unrelated live update', async () => {
  const scope: ArchiveScope = { kind: 'decision' }
  const records = Array.from({ length: 45 }, (_, index) => archivedDecision(index + 1))
  const archived = vi.fn(async (request: { cursor?: string; limit?: number }) => {
    const offset = request.cursor === undefined ? 0 : Number(request.cursor)
    const size = request.limit ?? 20
    const items = records.slice(offset, offset + size)
    return {
      ok: true,
      value: {
        items,
        total: records.length,
        ...(offset + size < records.length ? { nextCursor: String(offset + size) } : {}),
      },
    }
  })
  const archivedCount = vi.fn(async () => ({ ok: true, value: { decision: records.length, qa: 0, log: 0 } }))
  const ctx = ctxFor({ archived, archivedCount, restore: vi.fn() })
  const state = createSnapshotStore<CatalogState>({
    status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, [summary(50)]]]),
  })
  const source = createArchiveSource(ctx, { state, start: () => () => {} })
  afterEach(source.start())
  const list = source.of(scope)
  list.subscribe(() => {})
  source.open(scope)
  await vi.waitFor(() => { expect(list.getSnapshot().items).toHaveLength(20) })
  source.more(scope)
  await vi.waitFor(() => { expect(list.getSnapshot().items).toHaveLength(40) })
  state.set({ ...state.getSnapshot(), itemsBySession: new Map([[SID, [summary(50, { updatedAt: 'later' })]]]) })
  await vi.waitFor(() => { expect(archived).toHaveBeenCalledTimes(3) })
  expect(list.getSnapshot().items).toHaveLength(40)
  expect(archivedCount).toHaveBeenCalledTimes(3)
  expect(archived.mock.calls.at(-1)?.[0]).toMatchObject({ limit: 40 })
})
