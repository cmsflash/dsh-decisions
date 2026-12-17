/** Contributions of the page area. */
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ArchiveKind, AreaMount } from '../contract.ts'
import { createOpenFile } from '../shared/openFile.ts'
import { DecisionsPage, type DecisionsPageInjected } from './DecisionsPage.tsx'
import { DecisionsPanelCount, type DecisionsPanelCountInjected } from './DecisionsPanelCount.tsx'
import { DecisionsPanelIcon } from './DecisionsPanelIcon.tsx'
import { IncludeReports } from './IncludeReports.tsx'
import { ReportItems } from './ReportItems.tsx'

const PANEL_ID = 'decisions' as MainPanelId

/**
 * Register the page area for the lifetime of the plugin context.
 * @param ctx - the plugin context.
 * @param deps - the shared data sources, actions and extension points.
 */
export const mountPageArea: AreaMount = (ctx, deps) => {
  const t = ctx.locale.bind('decisions')
  const openFile = createOpenFile(ctx)
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: 'decisions',
    inject: (): DecisionsPageInjected => ({
      hooks: {
        catalog: deps.catalog.state,
      },
      keyedHooks: {
        bodies: key => deps.bodies.of(SessionId(key)),
        archive: key => deps.archives.of({ kind: key as ArchiveKind }),
      },
      requests: deps.actions,
      refresh: (sessionId) => { deps.bodies.refresh(sessionId) },
      openArchive: (kind) => { deps.archives.open({ kind }) },
      closeArchive: (kind) => { deps.archives.close({ kind }) },
      moreArchive: (kind) => { deps.archives.more({ kind }) },
      restoreArchive: (kind, itemId) => deps.archives.restore({ kind }, itemId),
      openItem: deps.openItem,
      openFile: (sessionId, path, options) => { openFile(sessionId)(path, options) },
      openExternalLink: (url) => { window.open(url, '_blank', 'noopener,noreferrer') },
    }),
  }, DecisionsPage))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 25,
    locale: 'decisions',
    label: () => t('page.panel'),
  }, DecisionsPanelIcon))
  ctx.slots.inject('sidebar.panellist.trailing', () => ctx.slots.register({
    name: 'sidebar.panellist.trailing',
    id: PANEL_ID,
    locale: 'decisions',
    inject: (): DecisionsPanelCountInjected => ({
      hooks: { catalog: deps.catalog.state },
    }),
  }, DecisionsPanelCount))
  ctx.effect(() => {
    const toolbar = deps.extensions.toolbar.register('page-include-reports', 10, IncludeReports)
    const panel = deps.extensions.panels.register('page-report-items', 10, ReportItems)
    return () => { toolbar(); panel() }
  }, 'decisions: page extensions')
}
