// @vitest-environment jsdom
/** Each action is one Remote request with the caller's argument and the Remote's result. */
import { Context } from '@deepseek-ai/cordis'
import { expect, it, onTestFinished, vi } from 'vitest'
import { createActions } from '../../src/client/data/actions.ts'

it('sends each request to its Remote method and returns the result as given', async () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  const methods = ['archive', 'archived', 'archivedCount', 'restore', 'answer', 'cancelAnswer', 'followUp', 'ask', 'markSeen', 'enable']
  const remote = Object.fromEntries(methods.map(name => [name, vi.fn(async () => ({ ok: true, value: name }))]))
  ctx.provide('remote', { decisions: remote })
  const actions = createActions(ctx)
  const call = async (name: string, request: object): Promise<unknown> => {
    const action: unknown = Reflect.get(actions, name)
    if (typeof action !== 'function') throw new Error(`no action ${name}`)
    return await Reflect.apply(action, actions, [request])
  }
  expect(Object.keys(actions)).toEqual(['archiveSupported', 'archivedSupported', ...methods])
  expect(actions.archiveSupported).toBe(true)
  expect(actions.archivedSupported).toBe(true)
  for (const name of methods) {
    const request = { request: name }
    expect(await call(name, request)).toEqual({ ok: true, value: name })
    expect(remote[name]).toHaveBeenCalledTimes(name === 'archivedCount' ? 2 : 1)
    expect(remote[name]).toHaveBeenLastCalledWith(request)
  }
  remote.answer!.mockResolvedValueOnce({ ok: false, error: { code: 'gateway/internal' } } as never)
  expect(await call('answer', {})).toEqual({ ok: false, error: { code: 'gateway/internal' } })
})

it('marks archive controls unsupported when an older Host lacks either new method', () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  ctx.provide('remote', { decisions: { archivedCount: vi.fn() } })
  const actions = createActions(ctx)
  expect(actions.archiveSupported).toBe(false)
  expect(actions.archivedSupported).toBe(false)
})

it('keeps archive support when the count fails for a reason other than an unsupported Host method', async () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  const failure = { ok: false, error: { code: 'gateway/internal', message: 'temporary failure' } }
  ctx.provide('remote', { decisions: {
    archive: vi.fn(async () => failure), archived: vi.fn(async () => failure), archivedCount: vi.fn(async () => failure),
  } as never })
  const actions = createActions(ctx)
  await actions.archivedCount({ kind: 'decision' })
  expect(actions.archiveSupported).toBe(true)
  expect(actions.archivedSupported).toBe(true)
})

it('turns archive support off after an unknown-method response instead of showing broken controls', async () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  const failure = { ok: false, error: { code: 'gateway/invocation-unavailable', message: 'unknown method' } }
  ctx.provide('remote', { decisions: {
    archive: vi.fn(async () => failure), archived: vi.fn(async () => failure), archivedCount: vi.fn(async () => failure),
  } as never })
  const actions = createActions(ctx)
  expect(actions.archiveSupported).toBe(true)
  expect(actions.archivedSupported).toBe(true)
  await actions.archivedCount({ kind: 'decision' })
  expect(actions.archiveSupported).toBe(false)
  expect(actions.archivedSupported).toBe(false)
  await actions.archive({ itemId: 'dui_1' as never })
  await actions.archived({ kind: 'decision' })
  expect(actions.archiveSupported).toBe(false)
  expect(actions.archivedSupported).toBe(false)
})
