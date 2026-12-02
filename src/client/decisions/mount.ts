/** Contributions of the decisions area. */
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { VIEW_ORDER, type AreaMount } from '../contract.ts'
import { createReportPreferenceStore } from '../page/report-state.ts'
import { createOpenFile } from '../shared/openFile.ts'
import { DecisionsView, type DecisionsViewRuntimeInjected } from './DecisionsView.tsx'
import { createDecisionsViewStore } from './view-store.ts'

/**
 * Register the decisions area for the lifetime of the plugin context.
 * @param ctx - the plugin context.
 * @param deps - the shared data sources, actions and extension points.
 */
export const mountDecisionsArea: AreaMount = (ctx, deps) => {
  const t = ctx.locale.bind('decisions')
  const openFile = createOpenFile(ctx)
  const store = createDecisionsViewStore()
  const reports = createReportPreferenceStore()
  ctx.effect(() => deps.catalog.start(), 'decisions: catalog')
  ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: 'decisions',
    order: VIEW_ORDER.decisions,
    locale: 'decisions',
    store,
    label: () => t('view.decisions'),
    inject: (sessionId: SessionId): DecisionsViewRuntimeInjected => ({
      hooks: {
        catalog: deps.catalog.state,
        bodies: deps.bodies.of(sessionId),
        title: {
          getSnapshot: () => ctx.sessions.list.getSnapshot().byId[sessionId]?.title ?? '',
          subscribe: listener => ctx.sessions.list.subscribe(listener),
        },
        toolbar: deps.extensions.toolbar.entries,
        panels: deps.extensions.panels.entries,
        archive: deps.archives.of({ kind: 'decision', sessionId }),
        reportPreferences: reports.state,
      },
      keyedHooks: {
        threadBodies: key => deps.bodies.of(SessionId(key)),
        archives: key => deps.archives.of({ kind: 'decision', sessionId: SessionId(key) }),
      },
      setIncludeReports: (included) => { reports.set(sessionId, included) },
      openFile: openFile(sessionId),
      openFileThread: (id, path, options) => { openFile(id)(path, options) },
      openItem: deps.openItem,
      openExternalLink: (url) => { window.open(url, '_blank', 'noopener,noreferrer') },
      requests: deps.actions,
      refresh: () => { deps.bodies.refresh(sessionId) },
      openArchive: () => { deps.archives.open({ kind: 'decision', sessionId }) },
      closeArchive: () => { deps.archives.close({ kind: 'decision', sessionId }) },
      moreArchive: () => { deps.archives.more({ kind: 'decision', sessionId }) },
      restoreArchive: itemId => deps.archives.restore({ kind: 'decision', sessionId }, itemId),
      refreshThread: (id) => { deps.bodies.refresh(id) },
      openThreadArchive: (id) => { deps.archives.open({ kind: 'decision', sessionId: id }) },
      closeThreadArchive: (id) => { deps.archives.close({ kind: 'decision', sessionId: id }) },
      moreThreadArchive: (id) => { deps.archives.more({ kind: 'decision', sessionId: id }) },
      restoreThreadArchive: (id, itemId) => deps.archives.restore({ kind: 'decision', sessionId: id }, itemId),
    }),
  }, DecisionsView))
}
