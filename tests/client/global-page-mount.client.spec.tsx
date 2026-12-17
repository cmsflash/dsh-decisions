// @vitest-environment jsdom
/** Root panel, sidebar occupant, extension ownership, icon, and disposal of the page area. */
import { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { allowAllAccess, bindSnapshotSelector, contextMenuHook, responsiveHooks, themeHooks } from '@deepseek-ai/dsh-client-test-runtime'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { resolveSlotLabel } from '@deepseek-ai/dsh-client-ui-slots/client'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { CatalogState, ThreadBodiesState } from '../../src/client/contract.ts'
import { mountDecisionsArea } from '../../src/client/decisions/mount.ts'
import type { DecisionsViewRuntimeInjected } from '../../src/client/decisions/DecisionsView.tsx'
import { createViewExtensions } from '../../src/client/extensions.ts'
import { DecisionsPage, type DecisionsPageInjected } from '../../src/client/page/DecisionsPage.tsx'
import { DecisionsPanelCount, type DecisionsPanelCountInjected, type DecisionsPanelCountProps } from '../../src/client/page/DecisionsPanelCount.tsx'
import { DecisionsPanelIcon } from '../../src/client/page/DecisionsPanelIcon.tsx'
import { IncludeReports } from '../../src/client/page/IncludeReports.tsx'
import { mountPageArea } from '../../src/client/page/mount.ts'
import { ReportItems } from '../../src/client/page/ReportItems.tsx'
import { OTHER, SID, summary } from './view-read-fixtures.client.ts'
import { EMPTY_WORKSPACES, t } from './global-page-fixtures.client.tsx'
import { archiveDeps } from './archive-fixtures.client.ts'

afterEach(cleanup)

async function mounted() {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  await ctx.plugin(SlotRegistry).await()
  ctx.slots.register({ name: 'root', children: {
    main: { kind: 'keyed', scope: 'root' },
    'sidebar.panellist': { kind: 'list', scope: 'root' },
    'sidebar.panellist.trailing': { kind: 'list', scope: 'root', inline: true },
  } } as never, () => null)
  ctx.provide('sessions', { list: createSnapshotStore({ byId: {} }), binding: () => undefined } as never)
  const openResource = vi.fn()
  ctx.provide('sidebarRight', { openResource } as never)
  ctx.provide('locale', { bind: () => t } as never)
  const catalogState = createSnapshotStore<CatalogState>({ status: 'ready', threads: new Map(), itemsBySession: new Map() })
  const bodiesSource = createSnapshotStore<ThreadBodiesState>({ status: 'loading', view: undefined })
  const archive = archiveDeps()
  const deps = {
    catalog: { state: catalogState, start: vi.fn() },
    bodies: { of: vi.fn(() => bodiesSource), refresh: vi.fn() },
    actions: { drop: vi.fn() },
    archives: archive.source,
    extensions: createViewExtensions(),
    openItem: vi.fn(),
  }
  const fiber = ctx.plugin({ inject: ['slots', 'sessions', 'locale', 'sidebarRight'], apply: (inner: Context) => { mountPageArea(inner, deps as never) } })
  await fiber.await()
  return { ctx, fiber, deps, catalogState, bodiesSource, openResource }
}

it('registers the root panel, sidebar entry and extensions, and removes them on disposal', async () => {
  const b = await mounted()
  const main = b.ctx.slots.entries('main')
  expect(main).toHaveLength(1)
  expect(main[0]?.component).toBe(DecisionsPage)
  expect(main[0]?.options).toMatchObject({ key: 'decisions' })
  expect(main[0]?.locale).toBe('decisions')
  const sidebar = b.ctx.slots.entries('sidebar.panellist')
  expect(sidebar).toHaveLength(1)
  expect(sidebar[0]?.component).toBe(DecisionsPanelIcon)
  expect(sidebar[0]?.options).toMatchObject({ id: 'decisions', order: 25 })
  expect(resolveSlotLabel(sidebar[0]?.options.label)).toBe('Decisions')
  const trailing = b.ctx.slots.entries('sidebar.panellist.trailing')
  expect(trailing).toHaveLength(1)
  expect(trailing[0]?.component).toBe(DecisionsPanelCount)
  expect(trailing[0]?.options).toMatchObject({ id: 'decisions' })
  expect(trailing[0]?.locale).toBe('decisions')
  const trailingFace = (trailing[0]?.inject as never as () => DecisionsPanelCountInjected)()
  expect(trailingFace.hooks.catalog).toBe(b.catalogState)
  expect(b.deps.catalog.start).not.toHaveBeenCalled()
  expect(b.deps.extensions.toolbar.entries.getSnapshot()).toEqual([{ id: 'page-include-reports', order: 10, value: IncludeReports }])
  expect(b.deps.extensions.panels.entries.getSnapshot()).toEqual([{ id: 'page-report-items', order: 10, value: ReportItems }])
  await b.fiber.dispose()
  expect(b.ctx.slots.entries('main')).toEqual([])
  expect(b.ctx.slots.entries('sidebar.panellist')).toEqual([])
  expect(b.ctx.slots.entries('sidebar.panellist.trailing')).toEqual([])
  expect(b.deps.extensions.toolbar.entries.getSnapshot()).toEqual([])
  expect(b.deps.extensions.panels.entries.getSnapshot()).toEqual([])
})

it('injects catalog, keyed bodies and all page actions without binding a session', async () => {
  const b = await mounted()
  const injected = b.ctx.slots.entries('main')[0]?.inject
  if (injected === undefined) throw new Error('main inject is missing')
  const face = (injected as never as () => DecisionsPageInjected)()
  expect(face.hooks.catalog).toBe(b.catalogState)
  expect(face.keyedHooks.bodies(OTHER)).toBe(b.bodiesSource)
  expect(b.deps.bodies.of).toHaveBeenCalledExactlyOnceWith(OTHER)
  expect(face.keyedHooks.archive('decision')).toBeDefined()
  expect(b.deps.archives.of).toHaveBeenCalledExactlyOnceWith({ kind: 'decision' })
  expect(face.requests).toBe(b.deps.actions)
  face.refresh(SID)
  expect(b.deps.bodies.refresh).toHaveBeenCalledExactlyOnceWith(SID)
  face.openArchive('decision')
  face.closeArchive('decision')
  face.moreArchive('decision')
  await face.restoreArchive('decision', 'dui_1' as never)
  expect(b.deps.archives.open).toHaveBeenCalledExactlyOnceWith({ kind: 'decision' })
  expect(b.deps.archives.close).toHaveBeenCalledExactlyOnceWith({ kind: 'decision' })
  expect(b.deps.archives.more).toHaveBeenCalledExactlyOnceWith({ kind: 'decision' })
  expect(b.deps.archives.restore).toHaveBeenCalledExactlyOnceWith({ kind: 'decision' }, 'dui_1')
  expect(face.openItem).toBe(b.deps.openItem)
  if (face.openFile === undefined) throw new Error('file opener is missing')
  face.openFile(SID, 'notes.md')
  expect(b.openResource).toHaveBeenCalledOnce()
  const open = vi.fn()
  vi.stubGlobal('open', open)
  face.openExternalLink('https://example.com/')
  expect(open).toHaveBeenCalledExactlyOnceWith('https://example.com/', '_blank', 'noopener,noreferrer')
  vi.unstubAllGlobals()
})

it('provides new Decisions-view runtime methods to page extensions', async () => {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  await ctx.plugin(SlotRegistry).await()
  ctx.slots.register({ name: 'root', children: { 'conversation.view': { kind: 'list', scope: 'session' } } } as never, () => null)
  const openResource = vi.fn()
  ctx.provide('sessions', {
    list: createSnapshotStore({ byId: { [SID]: { cwd: '/work', title: 'Manager' } } }),
    binding: () => undefined,
  } as never)
  ctx.provide('sidebarRight', { openResource } as never)
  ctx.provide('locale', { bind: () => t } as never)
  const catalogState = createSnapshotStore<CatalogState>({ status: 'ready', threads: new Map(), itemsBySession: new Map() })
  const bodiesSource = createSnapshotStore<ThreadBodiesState>({ status: 'loading', view: undefined })
  const archive = archiveDeps()
  const deps = {
    catalog: { state: catalogState, start: vi.fn() }, bodies: { of: vi.fn(() => bodiesSource), refresh: vi.fn() },
    actions: { enable: vi.fn() }, archives: archive.source, extensions: createViewExtensions(), openItem: vi.fn(),
  }
  const fiber = ctx.plugin({ inject: ['slots', 'sessions', 'locale', 'sidebarRight'], apply: (inner: Context) => { mountDecisionsArea(inner, deps as never) } })
  await fiber.await()
  const injected = ctx.slots.entries('conversation.view')[0]?.inject
  if (injected === undefined) throw new Error('view inject is missing')
  const face = (injected as never as (sessionId: typeof SID) => DecisionsViewRuntimeInjected)(SID)
  expect(face.keyedHooks.threadBodies(OTHER)).toBe(bodiesSource)
  face.setIncludeReports(true)
  expect(face.hooks.reportPreferences.getSnapshot()[SID]).toBe(true)
  face.refreshThread(OTHER)
  expect(deps.bodies.refresh).toHaveBeenCalledExactlyOnceWith(OTHER)
  expect(face.keyedHooks.archives(OTHER)).toBeDefined()
  face.openThreadArchive(OTHER)
  face.closeThreadArchive(OTHER)
  face.moreThreadArchive(OTHER)
  await face.restoreThreadArchive(OTHER, 'dui_1' as never)
  expect(deps.archives.of).toHaveBeenCalledWith({ kind: 'decision', sessionId: OTHER })
  expect(deps.archives.open).toHaveBeenCalledExactlyOnceWith({ kind: 'decision', sessionId: OTHER })
  expect(deps.archives.close).toHaveBeenCalledExactlyOnceWith({ kind: 'decision', sessionId: OTHER })
  expect(deps.archives.more).toHaveBeenCalledExactlyOnceWith({ kind: 'decision', sessionId: OTHER })
  expect(deps.archives.restore).toHaveBeenCalledExactlyOnceWith({ kind: 'decision', sessionId: OTHER }, 'dui_1')
  face.openFileThread(SID, 'notes.md', { line: 24 })
  expect(openResource).toHaveBeenCalledOnce()
  expect(face.openItem).toBe(deps.openItem)
  await fiber.dispose()
})

it('renders the existing checklist icon at the requested size', () => {
  const unread = (): never => { throw new Error('icon must not read application state') }
  render(<DecisionsPanelIcon size={18} active={false} usePanelInfo={unread} useSessions={unread} useWorkspaces={unread}
    useResource={unread} useSessionStatus={unread} useSessionRetainInfo={unread} useContextMenu={contextMenuHook()}
    {...responsiveHooks()} {...themeHooks()} {...allowAllAccess} />)
  expect(document.querySelector('svg')?.getAttribute('width')).toBe('18')
  expect(document.querySelector('svg')?.getAttribute('height')).toBe('18')
})

it('renders the sidebar count for non-archived user-move decisions, capped at 99+ and hidden at zero', () => {
  const catalog = createSnapshotStore<CatalogState>({ status: 'loading', threads: new Map(), itemsBySession: new Map() })
  const workspaces = createSnapshotStore<WorkspaceSnapshot>(EMPTY_WORKSPACES)
  const baseProps = {
    useCatalog: bindSnapshotSelector(catalog),
    useWorkspaces: bindSnapshotSelector(workspaces),
    wide: false,
    active: false,
    t,
  }
  const view = render(<DecisionsPanelCount {...baseProps as DecisionsPanelCountProps} />)
  expect(view.container.textContent).toBe('')

  act(() => {
    catalog.set({
      status: 'ready',
      threads: new Map(),
      itemsBySession: new Map([
        [SID, [summary(1), summary(2, { move: 'report' }), summary(3, { move: 'thread' })]],
        [OTHER, [summary(1, { sessionId: OTHER }), summary(2, { sessionId: OTHER, state: 'answered', move: 'thread' })]],
      ]),
    })
  })
  expect(view.container.querySelector('[aria-hidden="true"]')?.textContent).toBe('2')
  expect(view.container.querySelector('[data-wide]')).toBeNull()
  expect(screen.getByText('2 decisions waiting on you')).toBeTruthy()

  act(() => { workspaces.set({ ...EMPTY_WORKSPACES, archivedSessionIds: [OTHER] }) })
  expect(view.container.querySelector('[aria-hidden="true"]')?.textContent).toBe('1')
  expect(screen.getByText('1 decisions waiting on you')).toBeTruthy()

  act(() => {
    catalog.set({
      status: 'ready',
      threads: new Map(),
      itemsBySession: new Map([[SID, Array.from({ length: 105 }, (_, index) => summary(index + 1))]]),
    })
  })
  view.rerender(<DecisionsPanelCount {...{ ...baseProps, wide: true } as DecisionsPanelCountProps} />)
  expect(view.container.querySelector('[aria-hidden="true"]')?.textContent).toBe('99+')
  expect(view.container.querySelector('[data-wide]')).not.toBeNull()
  expect(screen.getByText('105 decisions waiting on you')).toBeTruthy()

  act(() => { workspaces.set({ ...EMPTY_WORKSPACES, archivedSessionIds: [SID] }) })
  expect(view.container.textContent).toBe('')
})
