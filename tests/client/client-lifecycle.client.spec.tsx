// @vitest-environment jsdom
/** The complete client entry can be disabled and installed again with its views and composer mode intact. */
import { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { ConversationViewRegistry, type ComposerMode } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { apply as installRenderer } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { expect, it, onTestFinished, vi } from 'vitest'
import { apply as clientApply } from '../../src/client/index.ts'
import { inject } from '../../src/client/mount.ts'
import { SID } from './view-read-fixtures.client.ts'

it('disables and re-enables the client plugin, removing and returning its views, composer mode and catalog bindings', async () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  const sessions = createSnapshotStore<{ byId: Record<string, { title?: string }> }>({ byId: { [SID]: { title: 'Atlas rollout' } } })
  const unmount = vi.fn(async () => {})
  const streamDispose = vi.fn(async () => {})
  const streamObject = {
    next: () => new Promise<never>(() => {}),
    dispose: streamDispose,
    [Symbol.asyncIterator]() { return { next: this.next } },
  }
  const stream = vi.fn(() => streamObject)
  const modes: ComposerMode[] = []
  const releases: ComposerMode[] = []
  ctx.provide('sessions', { list: sessions } as never)
  ctx.provide('remote', { decisions: {}, $mount: vi.fn(async () => unmount), $stream: stream } as never)
  ctx.provide('remote.decisions', {} as never)
  ctx.provide('locale', new LocaleRuntime(ctx) as never)
  ctx.provide('conversation', {
    composerModes: { register(mode: ComposerMode) { modes.push(mode); return () => { releases.push(mode) } } },
  } as never)
  ctx.provide('uiConversation', { views: new ConversationViewRegistry(ctx) } as never)
  ctx.provide('uiWorkspace', { openSession: vi.fn() } as never)
  ctx.provide('layout', {} as never)
  ctx.provide('sidebarRight', {} as never)
  await ctx.plugin({ apply: installRenderer }).await()
  ctx.slots.register({
    name: 'root',
    children: {
      'conversation.view': { kind: 'list', scope: 'root' },
      'conversation.input.activity': { kind: 'single', scope: 'root' },
    },
  } as never, () => null)
  const appliedAt = new Set<string>()

  const dispose = await ctx.plugin({ inject, apply: clientApply })
  expect(stream).toHaveBeenCalledOnce()
  expect(streamDispose).not.toHaveBeenCalled()
  appliedAt.add(ctx.slots.entries('conversation.view')[0]?.options.id ?? '')
  appliedAt.add(ctx.slots.entries('conversation.view')[1]?.options.id ?? '')
  appliedAt.add(ctx.slots.entries('conversation.view')[2]?.options.id ?? '')
  expect(appliedAt).toEqual(new Set(['decisions', 'qa', 'on-the-go']))
  expect(ctx.slots.entries('conversation.input.activity')).toHaveLength(1)
  expect(ctx.slots.entries('conversation.input.activity')[0]?.inject?.()).toBeDefined()
  expect(modes.map(mode => mode.id)).toEqual(['decisions-qa'])
  const catalog = ctx.locale.bind('decisions')('qa.liveCount', { count: 0 })
  expect(catalog).toBe('Live questions: 0')
  await dispose.dispose()
  expect(ctx.slots.entries('conversation.view')).toEqual([])
  expect(ctx.slots.entries('conversation.input.activity')).toEqual([])
  expect(ctx.locale.bind('decisions')('qa.liveCount', { count: 0 })).toBe('qa.liveCount')
  expect(releases.map(mode => mode.id)).toEqual(['decisions-qa'])
  expect(unmount).toHaveBeenCalledOnce()
  expect(streamDispose).toHaveBeenCalledOnce()

  const reapply = await ctx.plugin({ inject, apply: clientApply })
  expect(ctx.slots.entries('conversation.view').map(entry => entry.options.id)).toEqual(['decisions', 'qa', 'on-the-go'])
  expect(modes.map(mode => mode.id)).toEqual(['decisions-qa', 'decisions-qa'])
  expect(ctx.locale.bind('decisions')('qa.liveCount', { count: 0 })).toBe('Live questions: 0')
  await reapply.dispose()
  expect(releases.map(mode => mode.id)).toEqual(['decisions-qa', 'decisions-qa'])
  expect(unmount).toHaveBeenCalledTimes(2)
})
