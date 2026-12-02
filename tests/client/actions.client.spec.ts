// @vitest-environment jsdom
/** Each action is one Remote request with the caller's argument and the Remote's result. */
import { Context } from '@deepseek-ai/cordis'
import { expect, it, onTestFinished, vi } from 'vitest'
import { createActions } from '../../src/client/data/actions.ts'

it('sends each request to its Remote method and returns the result as given', async () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  const methods = ['answer', 'cancelAnswer', 'followUp', 'ask', 'markSeen', 'enable']
  const remote = Object.fromEntries(methods.map(name => [name, vi.fn(async () => ({ ok: true, value: name }))]))
  ctx.provide('remote', { decisions: remote })
  const actions = createActions(ctx)
  const call = async (name: string, request: object): Promise<unknown> => {
    const action: unknown = Reflect.get(actions, name)
    if (typeof action !== 'function') throw new Error(`no action ${name}`)
    return await Reflect.apply(action, actions, [request])
  }
  expect(Object.keys(actions)).toEqual(methods)
  for (const name of methods) {
    const request = { request: name }
    expect(await call(name, request)).toEqual({ ok: true, value: name })
    expect(remote[name]).toHaveBeenCalledExactlyOnceWith(request)
  }
  remote.answer!.mockResolvedValueOnce({ ok: false, error: { code: 'gateway/internal' } } as never)
  expect(await call('answer', {})).toEqual({ ok: false, error: { code: 'gateway/internal' } })
})
