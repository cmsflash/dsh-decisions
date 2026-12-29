/** Mount the Remote, the locale namespace, the data layer and the three areas for one plugin lifetime. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '../host/remote-contribution.ts'
import type { TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol'
import type { AreaDeps, AreaMount } from './contract.ts'
import { createBridge, type DecisionsBridge } from './bridge.ts'
import { createActions } from './data/actions.ts'
import { createCatalogSource } from './data/catalog.ts'
import { createArchiveSource } from './data/archive.ts'
import { watchCatalogReadAloud } from './data/read-aloud.ts'
import { createThreadBodies } from './data/threads.ts'
import { mountDecisionsArea } from './decisions/mount.ts'
import { createViewExtensions } from './extensions.ts'
import { dictionaries, type DecisionsKey } from './locales/index.ts'
import { mountOnTheGoArea } from './on-the-go/mount.ts'
import { mountPageArea } from './page/mount.ts'
import { mountQaArea } from './qa/mount.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap { decisions: DecisionsKey }
}

declare module '@deepseek-ai/cordis' {
  interface Context { decisionsBridge: DecisionsBridge }
}

/** Registries and services available before this plugin mounts its Remote. */
export const inject = ['slots', 'locale', 'remote', 'sessions', 'conversation', 'uiWorkspace', 'layout', 'sidebarRight']

const AREAS: readonly AreaMount[] = [mountDecisionsArea, mountQaArea, mountOnTheGoArea, mountPageArea]

/**
 * Mount the Remote, then the UI for the same plugin lifetime.
 * @param ctx - Client plugin context.
 * @param contribution - Generated Remote descriptors supplied by the built entry.
 * @returns disposer removing the UI before the Remote contribution.
 */
export async function mountDecisions(ctx: Context, contribution: TypertRemoteContribution): Promise<() => Promise<void>> {
  const unmount = await ctx.remote.$mount(contribution)
  const ui = ctx.inject(['remote.decisions'], (inner) => { registerUi(inner) })
  try { await ui } catch (error) { await ui.dispose(); await unmount(); throw error }
  return async () => { await ui.dispose(); await unmount() }
}

function registerUi(ctx: Context): void {
  ctx.effect(() => ctx.locale.register('decisions', dictionaries), 'decisions: locale')
  const catalog = createCatalogSource(ctx)
  const archives = createArchiveSource(ctx, catalog)
  const actions = createActions(ctx, archives)
  ctx.effect(() => watchCatalogReadAloud(catalog, actions.readAloud!), 'decisions: read-aloud catalog lifecycle')
  const deps: AreaDeps = {
    catalog,
    archives,
    bodies: createThreadBodies(ctx, catalog, actions),
    actions,
    extensions: createViewExtensions(),
    openItem: (sessionId) => {
      ctx.uiWorkspace.openSession(sessionId)
    },
  }
  ctx.effect(() => archives.start(), 'decisions: archive refresh')
  for (const mount of AREAS) mount(ctx, deps)
  const { bridge, dispose } = createBridge(ctx, deps)
  ctx.effect(() => dispose, 'decisions: bridge outline')
  ctx.provide('decisionsBridge', bridge)
}
