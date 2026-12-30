// @vitest-environment jsdom
/** Each action is one Remote request with the caller's argument and the Remote's result. */
import { Context } from '@deepseek-ai/cordis'
import { expect, it, onTestFinished, vi } from 'vitest'
import { createActions } from '../../src/client/data/actions.ts'
import { createArchiveSource } from '../../src/client/data/archive.ts'
import { createCatalogSource } from '../../src/client/data/catalog.ts'
import { itemId } from './view-read-fixtures.client.ts'

it('sends each request to its Remote method and returns the result as given', async () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  const methods = ['archive', 'archiveEntry', 'archived', 'archivedCount', 'restore', 'answer', 'cancelAnswer', 'followUp', 'ask', 'drop', 'sendChat', 'transcribe', 'agents', 'markSeen', 'enable']
  const remote = Object.fromEntries(methods.map(name => [name, vi.fn(async () => ({ ok: true, value: name }))]))
  ctx.provide('remote', { decisions: remote })
  const archives = createArchiveSource(ctx, createCatalogSource(ctx))
  const actions = createActions(ctx, archives)
  const call = async (name: string, request: object): Promise<unknown> => {
    const action: unknown = Reflect.get(actions, name)
    if (typeof action !== 'function') throw new Error(`no action ${name}`)
    return await Reflect.apply(action, actions, [request])
  }
  expect(Object.keys(actions)).toEqual(['images', 'readAloud', 'archiveSupported', ...methods])
  expect(actions.archiveSupported).toBe(false)
  onTestFinished(archives.start())
  await vi.waitFor(() => { expect(actions.archiveSupported).toBe(true) })
  for (const name of methods) {
    const request = { request: name }
    expect(await call(name, request)).toEqual({ ok: true, value: name })
    expect(remote[name]).toHaveBeenLastCalledWith(request)
  }
  remote.answer!.mockResolvedValueOnce({ ok: false, error: { code: 'gateway/internal' } } as never)
  expect(await call('answer', {})).toEqual({ ok: false, error: { code: 'gateway/internal' } })
})

it('keeps previously confirmed archive support after an item, list or count request fails', async () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  const failure = { ok: false, error: { code: 'gateway/internal', message: 'Request failed' } }
  const remote = {
    archive: vi.fn().mockResolvedValue(failure),
    archived: vi.fn().mockResolvedValue(failure),
    archivedCount: vi.fn().mockResolvedValueOnce({ ok: true, value: { decision: 0, qa: 0, log: 0 } }).mockResolvedValue(failure),
  }
  ctx.provide('remote', { decisions: remote })
  const archives = createArchiveSource(ctx, createCatalogSource(ctx))
  const actions = createActions(ctx, archives)
  onTestFinished(archives.start())
  await vi.waitFor(() => { expect(actions.archiveSupported).toBe(true) })
  expect(await actions.archive({ itemId: itemId('dui_qa_1') })).toBe(failure)
  expect(actions.archiveSupported).toBe(true)
  expect(await actions.archived({ kind: 'qa' })).toBe(failure)
  expect(await actions.archivedCount({ kind: 'qa' })).toBe(failure)
  expect(actions.archiveSupported).toBe(true)
  expect(archives.of({ kind: 'qa' }).getSnapshot().supported).toBe(true)
  expect(remote.archive).toHaveBeenCalledOnce()
})

it('keeps archive controls hidden when an older Host rejects the support probe', async () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  const failure = { ok: false, error: { code: 'gateway/invocation-unavailable', message: 'unknown method' } }
  const archivedCount = vi.fn(async () => failure)
  ctx.provide('remote', { decisions: { archivedCount } })
  const archives = createArchiveSource(ctx, createCatalogSource(ctx))
  const actions = createActions(ctx, archives)
  onTestFinished(archives.start())
  const list = archives.of({ kind: 'qa' })
  onTestFinished(list.subscribe(vi.fn()))
  await vi.waitFor(() => { expect(list.getSnapshot().status).toBe('ready') })
  expect(archivedCount).toHaveBeenCalledOnce()
  expect(actions.archiveSupported).toBe(false)
  expect(list.getSnapshot().supported).toBe(false)
})
