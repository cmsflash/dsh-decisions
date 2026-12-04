// @vitest-environment jsdom
/** Registration of the Q&A view and of the chat composer's Q&A mode, and what that mode sends. */
import { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { ComposerMode } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { apply as installRenderer } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { resolveSlotLabel } from '@deepseek-ai/dsh-client-ui-slots/client'
import { expect, it, onTestFinished, vi } from 'vitest'
import type { CatalogState, DecisionsActions, ThreadBodiesState } from '../../src/client/contract.ts'
import { createViewExtensions } from '../../src/client/extensions.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { askQuestion } from '../../src/client/qa/ask.ts'
import { mountQaArea } from '../../src/client/qa/mount.ts'
import { QaView, type QaViewInjected } from '../../src/client/qa/QaView.tsx'
import { SID } from './view-read-fixtures.client.ts'
import { archiveDeps } from './archive-fixtures.client.ts'

const t = makeTranslate(dictionaries.en)
async function mounted(composerModes: boolean | 'throw' | 'non-function' = true) {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  const sessions = createSnapshotStore<{ byId: Record<string, { title?: string }> }>({ byId: { [SID]: { title: 'Atlas rollout' } } })
  ctx.provide('sessions', { list: sessions } as never)
  ctx.provide('locale', { bind: () => t } as never)
  await ctx.plugin({ apply: installRenderer }).await()
  ctx.slots.register({ name: 'root', children: { 'conversation.view': { kind: 'list', scope: 'root' } } } as never, () => null)
  const modes: ComposerMode[] = []
  const unregister = vi.fn()
  const warn = vi.spyOn(ctx.logger, 'warn').mockImplementation(() => {})
  const registration = composerModes === 'throw'
    ? () => { throw new Error('upstream changed the registration contract') }
    : (mode: ComposerMode) => { modes.push(mode); return unregister }
  ctx.provide('conversation', (composerModes === true || composerModes === 'throw'
    ? { composerModes: { register: registration } }
    : composerModes === 'non-function' ? { composerModes: { register: 42 } } : {}) as never)
  const catalogState = createSnapshotStore<CatalogState>({ status: 'ready', threads: new Map(), itemsBySession: new Map() })
  const bodiesSource = createSnapshotStore<ThreadBodiesState>({ status: 'loading', view: undefined })
  const archive = archiveDeps()
  const ask = vi.fn<DecisionsActions['ask']>()
  const deps = {
    catalog: { state: catalogState, start: vi.fn(() => () => {}) },
    bodies: { of: vi.fn(() => bodiesSource), refresh: vi.fn() },
    actions: { ask, markSeen: vi.fn() },
    archives: archive.source,
    extensions: createViewExtensions(),
    openItem: vi.fn(),
  }
  const fiber = ctx.plugin({ inject: ['slots', 'sessions', 'locale', 'conversation'], apply: (inner: Context) => { mountQaArea(inner, deps as never) } })
  await fiber.await()
  return { ctx, fiber, deps, sessions, catalogState, bodiesSource, ask, modes, unregister, warn }
}

it('registers the Q&A view and composer, injects their sources, and disposes both', async () => {
  const b = await mounted()
  const views = b.ctx.slots.entries('conversation.view')
  expect(views).toHaveLength(1)
  expect(views[0]!.component).toBe(QaView)
  expect(views[0]!.options).toMatchObject({ id: 'qa', order: 6 })
  expect(resolveSlotLabel(views[0]!.options.label)).toBe('Q&A')
  expect(b.modes.map(mode => [mode.id, mode.view, mode.priority, mode.reuseInput, mode.placeholder()]))
    .toEqual([['decisions-qa', 'qa', 10, true, 'Ask a question…']])
  b.ask.mockResolvedValue({ ok: true, value: { outcome: 'sent', item: null } } as never)
  expect(await b.modes[0]!.send(SID, 'Question?', new AbortController().signal)).toEqual({ kind: 'success' })
  expect(b.ask).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ sessionId: SID, text: 'Question?', from: 'view' }))
  const inject = views[0]!.inject as never as (sessionId: typeof SID) => QaViewInjected
  const face = inject(SID)
  expect(face.hooks.bodies).toBe(b.bodiesSource)
  expect(face.hooks.catalog).toBe(b.catalogState)
  expect(face.hooks.toolbar).toBe(b.deps.extensions.toolbar.entries)
  expect(face.hooks.panels).toBe(b.deps.extensions.panels.entries)
  expect(face.requests).toBe(b.deps.actions)
  expect(face.openFile).toEqual(expect.any(Function))
  expect(face.hooks.title.getSnapshot()).toBe('Atlas rollout')
  const listener = vi.fn()
  const unsubscribe = face.hooks.title.subscribe(listener)
  b.sessions.set({ byId: {} })
  expect(listener).toHaveBeenCalledOnce()
  expect(face.hooks.title.getSnapshot()).toBe('')
  unsubscribe()
  face.refresh()
  expect(b.deps.bodies.refresh).toHaveBeenCalledExactlyOnceWith(SID)
  face.openArchive()
  face.closeArchive()
  face.moreArchive()
  await face.restoreArchive('dui_qa_1' as never)
  expect(b.deps.archives.open).toHaveBeenCalledExactlyOnceWith({ kind: 'qa', sessionId: SID })
  expect(b.deps.archives.close).toHaveBeenCalledExactlyOnceWith({ kind: 'qa', sessionId: SID })
  expect(b.deps.archives.more).toHaveBeenCalledExactlyOnceWith({ kind: 'qa', sessionId: SID })
  expect(b.deps.archives.restore).toHaveBeenCalledExactlyOnceWith({ kind: 'qa', sessionId: SID }, 'dui_qa_1')
  const open = vi.fn()
  vi.stubGlobal('open', open)
  face.openExternalLink('https://example.com/')
  expect(open).toHaveBeenCalledExactlyOnceWith('https://example.com/', '_blank', 'noopener,noreferrer')
  vi.unstubAllGlobals()
  await b.fiber.dispose()
  expect(b.ctx.slots.entries('conversation.view')).toEqual([])
  expect(b.unregister).toHaveBeenCalledOnce()
})

it('clears the composer only when the thread has the question, and says why otherwise', async () => {
  const ask = vi.fn<DecisionsActions['ask']>()
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone
  ask.mockResolvedValueOnce({ ok: true, value: { outcome: 'sent', item: null } } as never)
  expect(await askQuestion({ ask }, SID, 'Two things: why, and when?', t)).toEqual({ kind: 'success' })
  expect(ask).toHaveBeenCalledExactlyOnceWith({ sessionId: SID, text: 'Two things: why, and when?', from: 'view', clientTimeZone: zone })
  ask.mockResolvedValueOnce({ ok: true, value: { outcome: 'archived', item: null } } as never)
  expect(await askQuestion({ ask }, SID, 'x', t)).toEqual({ kind: 'error', text: 'This thread is archived. Restore it to ask a question.' })
  ask.mockResolvedValueOnce({ ok: false, error: { code: 'gateway/internal' } } as never)
  expect(await askQuestion({ ask }, SID, 'x', t)).toEqual({ kind: 'error', text: 'Could not send the question. Try again.' })
  ask.mockRejectedValueOnce(Object.assign(new Error('not delivered'), { code: 'decisions/not-delivered' }))
  expect(await askQuestion({ ask }, SID, 'x', t)).toEqual({ kind: 'error', text: 'Could not send the question. Try again.' })
  ask.mockResolvedValueOnce({ ok: true, value: { outcome: 'recorded', label: 'Q1', item: null } } as never)
  expect(await askQuestion({ ask }, SID, 'x', t), 'the Host no longer records from this input').toEqual({ kind: 'error', text: 'Could not send the question. Try again.' })
})

it('mounts the Q&A view without composer modes, without creating a substitute input', async () => {
  const b = await mounted(false)
  const views = b.ctx.slots.entries('conversation.view')
  expect(views).toHaveLength(1)
  expect(views[0]!.component).toBe(QaView)
  expect(views[0]!.options).toMatchObject({ id: 'qa', order: 6 })
  expect(b.modes).toEqual([])
  expect(b.unregister).not.toHaveBeenCalled()
  await b.fiber.dispose()
  expect(b.ctx.slots.entries('conversation.view')).toEqual([])
})

it('keeps the Q&A view mounted with one clear warning when composer registration throws', async () => {
  const b = await mounted('throw')
  expect(b.ctx.slots.entries('conversation.view')).toHaveLength(1)
  expect(b.modes).toEqual([])
  expect(b.warn).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/Q&A composer input.*without it.*upstream changed/u))
})

it('keeps the Q&A view mounted without registering when composer register is not a function', async () => {
  const b = await mounted('non-function')
  expect(b.ctx.slots.entries('conversation.view')).toHaveLength(1)
  expect(b.modes).toEqual([])
  expect(b.warn).not.toHaveBeenCalled()
})
