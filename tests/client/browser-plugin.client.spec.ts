// @vitest-environment jsdom
/** The plugin mounts its Remote, copy, data layer and areas for one lifetime and removes them on unload. */
import { Context } from '@deepseek-ai/cordis'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { ConversationViewRegistry } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { expect, it, onTestFinished, vi } from 'vitest'
import { VIEW_ORDER, type AreaDeps } from '../../src/client/contract.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { inject, mountDecisions } from '../../src/client/mount.ts'
import { apply as clientApply } from '../../src/client/index.ts'

const areas = vi.hoisted(() => ({ calls: [] as { area: string; deps: unknown }[] }))
vi.mock('../../src/client/decisions/mount.ts', () => ({ mountDecisionsArea: (_ctx: unknown, deps: unknown) => { areas.calls.push({ area: 'decisions', deps }) } }))
vi.mock('../../src/client/qa/mount.ts', () => ({ mountQaArea: (_ctx: unknown, deps: unknown) => { areas.calls.push({ area: 'qa', deps }) } }))
vi.mock('../../src/client/on-the-go/mount.ts', () => ({ mountOnTheGoArea: (_ctx: unknown, deps: unknown) => { areas.calls.push({ area: 'on-the-go', deps }) } }))
vi.mock('../../src/client/page/mount.ts', () => ({ mountPageArea: (_ctx: unknown, deps: unknown) => { areas.calls.push({ area: 'page', deps }) } }))

const apply = (ctx: Context) => mountDecisions(ctx, { package: '@dsh-external/dsh-decisions', descriptors: [] })
const sessionId = SessionId('session-one')

function host(conversation: object = {}) {
  areas.calls.length = 0
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  const unmount = vi.fn(async () => {})
  const decisions = { answer: vi.fn() }
  ctx.provide('remote', { decisions, $mount: vi.fn(async () => unmount) })
  ctx.provide('remote.decisions', decisions)
  const locale = new LocaleRuntime(ctx)
  ctx.provide('locale', locale)
  const openSession = vi.fn()
  const services = {
    slots: {}, sessions: {}, uiConversation: { views: new ConversationViewRegistry(ctx) }, layout: {},
    conversation, uiWorkspace: { openSession }, sidebarRight: {},
  }
  for (const [name, value] of Object.entries(services)) ctx.provide(name, value)
  return { ctx, unmount, locale, openSession }
}

it('mounts the Remote, registers the copy, gives every area the same dependencies, and removes all of it on unload', async () => {
  const { ctx, unmount, locale } = host()
  const dispose = await clientApply(ctx)
  expect(areas.calls.map(call => call.area)).toEqual(['decisions', 'qa', 'on-the-go', 'page'])
  const deps = areas.calls[0]!.deps as AreaDeps
  for (const call of areas.calls) expect(call.deps).toBe(deps)
  expect(Object.keys(deps)).toEqual(['catalog', 'archives', 'bodies', 'actions', 'extensions', 'openItem'])
  expect(locale.bind('decisions')('view.decisions')).toBe('Decisions')
  expect(locale.bind('decisions')('view.qa')).toBe('Q&A')
  await dispose()
  expect(unmount).toHaveBeenCalledOnce()
  expect(locale.bind('decisions')('view.decisions')).toBe('view.decisions')
})

it('opens only the thread through the application\'s ordinary navigation', async () => {
  const order: string[] = []
  const navigating = host()
  navigating.openSession.mockImplementation(() => { order.push('thread') })
  await navigating.ctx.plugin({ inject, apply })
  ;(areas.calls[0]!.deps as AreaDeps).openItem(sessionId)
  expect(navigating.openSession).toHaveBeenCalledExactlyOnceWith(sessionId)
  expect(order).toEqual(['thread'])
})

it('unmounts the Remote when registration fails', async () => {
  const { ctx, unmount, locale } = host()
  vi.spyOn(locale, 'register').mockImplementation(() => { throw new Error('registration failed') })
  const failed = ctx.plugin({ inject, apply })
  await expect(failed.await()).rejects.toThrow('registration failed')
  await failed.dispose()
  expect(unmount).toHaveBeenCalledOnce()
})

it('ships every key in all eight locales, and puts the tabs between Chat and Trajectory', () => {
  expect(Object.keys(dictionaries)).toEqual(['en', 'zh', 'ja', 'es', 'fr', 'de', 'ru', 'pt'])
  const keys = Object.keys(dictionaries.en).sort()
  expect(keys).toEqual(expect.arrayContaining(['view.decisions', 'view.qa']))
  for (const dictionary of Object.values(dictionaries)) {
    expect(Object.keys(dictionary).sort()).toEqual(keys)
    for (const text of Object.values(dictionary)) expect(text).not.toBe('')
  }
  expect(VIEW_ORDER).toEqual({ decisions: 4, qa: 6, 'on-the-go': 8 })
})
