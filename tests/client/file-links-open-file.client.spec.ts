// @vitest-environment jsdom
/** The Decisions registration opens item file links in the thread's file viewer. */
import { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { expect, it, onTestFinished, vi } from 'vitest'
import type { CatalogState } from '../../src/client/contract.ts'
import type { DecisionsViewInjected } from '../../src/client/decisions/DecisionsView.tsx'
import { mountDecisionsArea } from '../../src/client/decisions/mount.ts'
import { createViewExtensions } from '../../src/client/extensions.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { archiveDeps } from './archive-fixtures.client.ts'

const SID = SessionId('session-one')

async function mounted(options: {
  readonly current?: string | null | undefined
  readonly cwd?: string | undefined
  readonly attached?: boolean | undefined
  readonly listed?: boolean | undefined
} = {}) {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  await ctx.plugin(SlotRegistry).await()
  ctx.slots.register({ name: 'root', children: { 'conversation.view': { kind: 'list', scope: 'session' } } } as never, () => null)
  let current = options.current
  const byId: Record<string, { title?: string; cwd?: string | undefined }> = options.listed === false ? {} : { [SID]: { title: 'Atlas rollout', cwd: options.cwd } }
  const sessions = {
    list: createSnapshotStore({ byId }),
    binding: vi.fn(() => options.attached === false ? undefined : {
      session: { projections: { faceOf: (name: string) => {
        expect(name).toBe('workingDirectory')
        return { getSnapshot: () => current }
      } } },
    }),
  }
  const openResource = vi.fn()
  ctx.provide('sessions', sessions as never)
  ctx.provide('sidebarRight', { openResource } as never)
  ctx.provide('locale', { bind: () => makeTranslate(dictionaries.en) } as never)
  const catalog = createSnapshotStore<CatalogState>({ status: 'ready', threads: new Map(), itemsBySession: new Map() })
  const bodies = createSnapshotStore({ status: 'loading', view: undefined })
  const archive = archiveDeps()
  const deps = {
    catalog: { state: catalog, start: vi.fn() },
    bodies: { of: vi.fn(() => bodies), refresh: vi.fn() },
    actions: { enable: vi.fn() },
    archives: archive.source,
    extensions: createViewExtensions(),
    openItem: vi.fn(),
  }
  const fiber = ctx.plugin({ inject: ['slots', 'sessions', 'locale', 'sidebarRight'], apply: (inner: Context) => { mountDecisionsArea(inner, deps as never) } })
  await fiber.await()
  const inject = ctx.slots.entries('conversation.view')[0]!.inject as never as (sessionId: typeof SID) => DecisionsViewInjected
  return {
    face: inject(SID),
    openResource,
    setCurrent(value: string | null | undefined): void { current = value },
  }
}

it('injects an item file-link opener that opens the absolute path in the file viewer at its line', async () => {
  const b = await mounted({ current: '/work/current', cwd: '/work' })
  b.face.openFile!('/workspaces/example/report.md', { line: 24 })
  expect(b.openResource).toHaveBeenCalledExactlyOnceWith(
    'dsh-resource://file/session/session-one//workspaces/example/report.md',
    { params: { line: 24 } },
  )
})

it('resolves a relative item link against the working directory current at click time', async () => {
  const b = await mounted({ current: '/work/first', cwd: '/work' })
  b.setCurrent('/work/second')
  b.face.openFile!('report.md')
  expect(b.openResource).toHaveBeenCalledExactlyOnceWith('dsh-resource://file/session/session-one//work/second/report.md')
})

it('leaves a relative item link Workspace-rooted without a retained working-directory projection', async () => {
  const b = await mounted({ attached: false, listed: false })
  b.face.openFile!('report.md', {})
  expect(b.openResource).toHaveBeenCalledExactlyOnceWith('dsh-resource://file/session/session-one/report.md')
})
