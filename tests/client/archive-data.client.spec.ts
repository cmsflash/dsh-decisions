// @vitest-environment jsdom
/** Archive count, paging, refresh and restore behavior against a fake Remote. */
import { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { createArchiveSource } from '../../src/client/data/archive.ts'
import type { ArchiveScope, CatalogSource, CatalogState } from '../../src/client/contract.ts'
import { isArchived } from '../../src/client/data/catalog.ts'
import type { ArchiveCounts, ArchiveListView, ItemRecord } from '../../src/host/types.ts'
import { archivedDecision, archivedQa } from './archive-fixtures.client.ts'
import { decision, followUp, SID, summary } from './view-read-fixtures.client.ts'
import { answer, delivery } from './view-interactive-fixtures.client.ts'

const scope: ArchiveScope = { kind: 'decision', sessionId: SID }
const globalScope: ArchiveScope = { kind: 'qa' }
const first = archivedDecision(1)
const second = archivedDecision(2)
const counts = (decision: number): ArchiveCounts => ({ decision, qa: 0, log: 0 })
const page = (items: ArchiveListView['items'], total = items.length, nextCursor?: string): ArchiveListView => ({
  items, total, ...(nextCursor === undefined ? {} : { nextCursor }),
})
const ok = <T>(value: T): { ok: true; value: T } => ({ ok: true, value })
const failed = (message: string) => ({ ok: false, error: { message } }) as never
type ListResult = { readonly ok: true; readonly value: ArchiveListView }

function catalog(items = [] as ReturnType<typeof summary>[]): CatalogState {
  return { status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, items]]) }
}

function bench() {
  const state = createSnapshotStore<CatalogState>(catalog())
  const sourceCatalog: CatalogSource = { state, start: vi.fn() }
  const archived = vi.fn()
  const archivedCount = vi.fn()
  const restore = vi.fn()
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  ctx.provide('remote', { decisions: { archived, archivedCount, restore } })
  const source = createArchiveSource(ctx, sourceCatalog)
  return { source, state, archived, archivedCount, restore }
}

afterEach(() => { vi.restoreAllMocks() })

it('detects finished records from released state fields without new frame metadata', () => {
  expect(isArchived(decision(1))).toBe(false)
  expect(isArchived(decision(1, { state: 'closed' }))).toBe(true)
  expect(isArchived(decision(1, { state: 'dropped' }))).toBe(true)
  expect(isArchived(decision(1, { state: 'answered', consequence: { status: 'done', text: 'done', at: 'now' } }))).toBe(true)
  expect(isArchived(decision(1, { state: 'answered', consequence: { status: 'done', text: 'done', at: 'now' }, followUps: [followUp(0)] }))).toBe(false)
  expect(isArchived(decision(1, { state: 'answered', answers: [answer({ delivery: delivery('sent') })], consequence: { status: 'done', text: 'done', at: 'now' } }))).toBe(false)
  expect(isArchived(decision(1, { state: 'answered', answers: [answer({ delivery: delivery('read') })], consequence: { status: 'done', text: 'done', at: 'now' } }))).toBe(true)
  expect(isArchived(decision(1, { state: 'answered' }))).toBe(false)
  expect(isArchived(summary(1, { state: 'answered', move: 'none' }))).toBe(true)
  expect(isArchived(summary(1, { kind: 'qa', state: 'dropped' }))).toBe(true)
  expect(isArchived(summary(1, { kind: 'qa', state: 'live' }))).toBe(false)
  expect(isArchived(summary(1, { kind: 'log', state: 'logged' }))).toBe(false)
})

it('fetches counts for a mounted source and refreshes only relevant live changes', async () => {
  const b = bench()
  b.archivedCount.mockImplementation(async () => ok(counts(b.archivedCount.mock.calls.length)))
  const stop = b.source.start()
  const observable = b.source.of(scope)
  expect(observable).toBe(b.source.of(scope))
  expect(b.archivedCount).not.toHaveBeenCalled()
  const listener = vi.fn()
  const releaseOne = observable.subscribe(listener)
  await vi.waitFor(() => { expect(observable.getSnapshot().total).toBe(2) })
  expect(b.archivedCount).toHaveBeenLastCalledWith({ kind: 'decision', sessionId: SID })
  const releaseTwo = observable.subscribe(vi.fn())
  expect(b.archivedCount).toHaveBeenCalledTimes(2)
  b.state.set(catalog([summary(1)]))
  await vi.waitFor(() => { expect(observable.getSnapshot().total).toBe(3) })
  expect(listener).toHaveBeenCalled()
  b.state.set(catalog([summary(1)]))
  expect(b.archivedCount).toHaveBeenCalledTimes(3)
  releaseOne()
  b.state.set(catalog([summary(1, { updatedAt: 'later' })]))
  await vi.waitFor(() => { expect(b.archivedCount).toHaveBeenCalledTimes(4) })
  b.state.set({ status: 'ready', threads: new Map(), itemsBySession: new Map() })
  await vi.waitFor(() => { expect(b.archivedCount).toHaveBeenCalledTimes(5) })
  releaseTwo()
  releaseTwo()
  b.state.set(catalog([summary(1)]))
  expect(b.archivedCount).toHaveBeenCalledTimes(5)
  stop()
  expect(b.archived).not.toHaveBeenCalled()
})

it('re-arms a count and an opened list when a frame arrives during their requests', async () => {
  const b = bench()
  let total = 0
  b.archivedCount.mockImplementation(async () => ok(counts(++total)))
  b.archived.mockImplementation(async () => ok(page([first], total)))
  const observable = b.source.of(scope)
  const release = observable.subscribe(vi.fn())
  const next = Promise.withResolvers<ArchiveCounts>()
  b.archivedCount.mockImplementationOnce(() => next.promise)
  b.source.start()
  b.source.open(scope)
  b.state.set(catalog([summary(1)]))
  next.resolve(ok(counts(1)))
  b.archivedCount.mockImplementation(async () => ok(counts(2)))
  await vi.waitFor(() => { expect(b.archivedCount).toHaveBeenCalledTimes(3) })
  await expect(b.archivedCount.mock.results[1]!.value).resolves.toEqual(ok(counts(2)))
  await vi.waitFor(() => { expect(b.archived).toHaveBeenCalledTimes(2) })
  release()
  b.state.set(catalog([summary(1, { updatedAt: 'after-unmount' })]))
  expect(b.archivedCount).toHaveBeenCalledTimes(2)
})

it('re-arms a count while a closed disclosure stays closed', async () => {
  const b = bench()
  const pending = Promise.withResolvers<ArchiveCounts>()
  b.archivedCount.mockReturnValueOnce(pending.promise).mockResolvedValue(ok(counts(2)))
  const observable = b.source.of(scope)
  observable.subscribe(vi.fn())
  b.source.start()
  b.state.set(catalog([summary(8)]))
  pending.resolve(ok(counts(1)))
  await vi.waitFor(() => { expect(observable.getSnapshot().total).toBe(2) })
  expect(b.archived).not.toHaveBeenCalled()
})

it('disables a failed count and re-probes its scope after the stream reconnects', async () => {
  const b = bench()
  b.archivedCount.mockResolvedValueOnce(ok(counts(4))).mockResolvedValueOnce(ok(counts(4)))
    .mockResolvedValueOnce(failed('old host')).mockResolvedValue(ok(counts(2)))
  const observable = b.source.of(scope)
  const release = observable.subscribe(vi.fn())
  b.source.start()
  await vi.waitFor(() => { expect(observable.getSnapshot().total).toBe(4) })
  b.state.set(catalog([summary(1)]))
  await vi.waitFor(() => { expect(b.archivedCount).toHaveBeenCalledTimes(3) })
  expect(observable.getSnapshot().total).toBe(0)
  b.state.set({ ...catalog([summary(1)]), status: 'error' })
  b.state.set(catalog([summary(1)]))
  await vi.waitFor(() => { expect(observable.getSnapshot().total).toBe(2) })
  expect(b.archivedCount).toHaveBeenCalledTimes(5)
  release()
})

it('loads no bodies before opening, then pages without duplicating an item', async () => {
  const b = bench()
  b.archivedCount.mockResolvedValue(ok(counts(2)))
  const observable = b.source.of(scope)
  const release = observable.subscribe(vi.fn())
  b.source.more(scope)
  expect(b.archived).not.toHaveBeenCalled()
  const firstPage = Promise.withResolvers<ListResult>()
  b.archived.mockReturnValueOnce(firstPage.promise)
  b.source.open(scope)
  b.source.open(scope)
  await vi.waitFor(() => { expect(b.archived).toHaveBeenCalledOnce() })
  expect(observable.getSnapshot().status).toBe('loading')
  firstPage.resolve(ok(page([first], 2, 'next')))
  await vi.waitFor(() => { expect(observable.getSnapshot()).toMatchObject({ status: 'ready', loadError: null }) })
  expect(observable.getSnapshot().nextCursor).toBe('next')
  const secondPage = Promise.withResolvers<ListResult>()
  b.archived.mockReturnValueOnce(secondPage.promise)
  b.source.more(scope)
  b.source.more(scope)
  await vi.waitFor(() => { expect(b.archived).toHaveBeenCalledTimes(2) })
  expect(observable.getSnapshot().loadingMore).toBe(true)
  secondPage.resolve(ok(page([first, second], 2)))
  await vi.waitFor(() => { expect(observable.getSnapshot().items.map(item => item.id)).toEqual([first.id, second.id]) })
  expect(observable.getSnapshot().total).toBe(2)
  expect(observable.getSnapshot().nextCursor).toBeUndefined()
  b.source.more(scope)
  expect(b.archived).toHaveBeenCalledTimes(2)
  expect(b.archived.mock.calls.map(call => call[0])).toEqual([
    { kind: 'decision', sessionId: SID }, { kind: 'decision', sessionId: SID, cursor: 'next' },
  ])
  release()
})

it('shows first and next page errors, retries each one, and contains thrown values', async () => {
  const b = bench()
  b.archivedCount.mockResolvedValue(ok(counts(1)))
  b.archived.mockResolvedValueOnce(failed('first failed'))
  const observable = b.source.of(scope)
  observable.subscribe(vi.fn())
  b.source.open(scope)
  await vi.waitFor(() => { expect(observable.getSnapshot().status).toBe('error') })
  expect(observable.getSnapshot()).toMatchObject({ loadError: undefined, errorPage: 'first' })
  b.archived.mockResolvedValueOnce(ok(page([first], 1, 'next'))).mockResolvedValueOnce(failed('next failed'))
  b.source.open(scope)
  await vi.waitFor(() => { expect(observable.getSnapshot().items).toHaveLength(1) })
  b.source.more(scope)
  await vi.waitFor(() => { expect(observable.getSnapshot()).toMatchObject({ status: 'ready', loadError: undefined, errorPage: 'next', loadingMore: false }) })
  b.source.more(scope)
  b.archived.mockRejectedValueOnce('thrown text')
  b.source.open(scope)
  await vi.waitFor(() => { expect(observable.getSnapshot().loadError).toBeUndefined() })
  const changed = Promise.withResolvers<ListResult>()
  b.archived.mockReturnValueOnce(changed.promise)
  const before = b.archived.mock.calls.length
  b.source.open(scope)
  b.state.set(catalog([summary(9)]))
  b.archived.mockResolvedValue(failed('stream changed during failure'))
  changed.resolve(failed('stream changed during failure'))
  await vi.waitFor(() => { expect(observable.getSnapshot().loadError).toBeUndefined() })
  await vi.waitFor(() => { expect(b.archived).toHaveBeenCalledTimes(before + 2) })
})

it('refreshes only an opened list on live changes and starts it afresh after a close', async () => {
  const b = bench()
  b.archivedCount.mockResolvedValue(ok(counts(1)))
  b.archived.mockImplementation(async () => ok(page([first], 1)))
  const observable = b.source.of(scope)
  const release = observable.subscribe(vi.fn())
  b.source.start()
  b.source.open(scope)
  await vi.waitFor(() => { expect(b.archived).toHaveBeenCalledOnce() })
  b.state.set(catalog([summary(1)]))
  await vi.waitFor(() => { expect(b.archived).toHaveBeenCalledTimes(2) })
  b.source.close(scope)
  b.state.set(catalog([summary(1, { updatedAt: 'closed' })]))
  await vi.waitFor(() => { expect(observable.getSnapshot().total).toBe(1) })
  expect(b.archived).toHaveBeenCalledTimes(2)
  b.source.open(scope)
  await vi.waitFor(() => { expect(b.archived).toHaveBeenCalledTimes(3) })
  release()
})

it('restores once, removes and counts down on success, and keeps the row with the Host reason on failure', async () => {
  const b = bench()
  b.archivedCount.mockResolvedValue(ok(counts(1)))
  b.archived.mockImplementation(async () => ok(page([first], 1)))
  const observable = b.source.of(scope)
  observable.subscribe(vi.fn())
  b.source.open(scope)
  await vi.waitFor(() => { expect(observable.getSnapshot().items).toHaveLength(1) })
  const pending = Promise.withResolvers<{ readonly ok: true; readonly value: ItemRecord }>()
  b.restore.mockReturnValueOnce(pending.promise)
  const restoring = b.source.restore(scope, first.id)
  expect(observable.getSnapshot().restoring.has(first.id)).toBe(true)
  expect(await b.source.restore(scope, first.id)).toBe(false)
  expect(b.restore).toHaveBeenCalledOnce()
  pending.resolve(ok(decision(1)))
  expect(await restoring).toBe(true)
  expect(observable.getSnapshot()).toMatchObject({ total: 0, items: [] })
  expect(observable.getSnapshot().restoring.size).toBe(0)

  b.source.open(scope)
  await vi.waitFor(() => { expect(observable.getSnapshot().items).toHaveLength(1) })
  b.restore.mockResolvedValueOnce({ ok: false, error: { code: 'gateway/bad-request', message: 'restore the thread first' } })
  expect(await b.source.restore(scope, first.id)).toBe(false)
  expect(observable.getSnapshot().items).toHaveLength(1)
  expect(observable.getSnapshot().restoreErrors.get(first.id)).toBe('gateway/bad-request')
  b.restore.mockRejectedValueOnce(new Error('offline'))
  expect(await b.source.restore(scope, first.id)).toBe(false)
  expect(observable.getSnapshot().restoreErrors.get(first.id)).toBe('gateway/internal')
})

it('uses the same optional-scope filter for global count and list requests', async () => {
  const b = bench()
  b.archivedCount.mockResolvedValue(ok({ decision: 0, qa: 3, log: 0 }))
  b.archived.mockResolvedValue(ok(page([archivedQa(1)], 3)))
  b.state.set(catalog([summary(1)]))
  const observable = b.source.of(globalScope)
  observable.subscribe(vi.fn())
  b.source.open(globalScope)
  await vi.waitFor(() => { expect(observable.getSnapshot().items).toHaveLength(1) })
  expect(b.archivedCount).toHaveBeenLastCalledWith({ kind: 'qa' })
  expect(b.archived).toHaveBeenCalledExactlyOnceWith({ kind: 'qa' })
  expect(observable.getSnapshot().total).toBe(3)
})

it('treats an unknown archive method as an empty archive on an older Host', async () => {
  const b = bench()
  b.archivedCount.mockResolvedValue({ ok: false, error: { code: 'gateway/invocation-unavailable', message: 'unknown method' } })
  b.archived.mockResolvedValue({ ok: false, error: { code: 'gateway/invocation-unavailable', message: 'unknown method' } })
  const observable = b.source.of(scope)
  observable.subscribe(vi.fn())
  await vi.waitFor(() => { expect(observable.getSnapshot().total).toBe(0) })
  b.source.open(scope)
  await vi.waitFor(() => { expect(observable.getSnapshot().status).toBe('ready') })
  expect(observable.getSnapshot().items).toEqual([])
})

it('retries a thrown first-page failure after the stream changes during the request', async () => {
  const b = bench()
  b.archivedCount.mockResolvedValue(ok(counts(1)))
  const observable = b.source.of(scope)
  observable.subscribe(vi.fn())
  const pending = Promise.withResolvers<ListResult>()
  b.archived.mockReturnValueOnce(pending.promise)
  const before = b.archived.mock.calls.length
  b.source.open(scope)
  await vi.waitFor(() => { expect(b.archived).toHaveBeenCalledTimes(before + 1) })
  b.state.set(catalog([summary(9)]))
  b.archived.mockRejectedValue(new Error('stream changed in flight'))
  pending.reject(new Error('stream changed in flight'))
  await vi.waitFor(() => { expect(observable.getSnapshot().loadError).toBeUndefined() })
  await vi.waitFor(() => { expect(b.archived).toHaveBeenCalledTimes(before + 2) })
})
