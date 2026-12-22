/** Contributions of the qa area. */
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { SubmitOutcome } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { VIEW_ORDER, type AreaMount } from '../contract.ts'
import { createOpenFile } from '../shared/openFile.ts'
import { askQuestion } from './ask.ts'
import { createPendingAsksStore, maxLiveQaNumber } from './pending-asks.ts'
import { QaView, type QaViewInjected } from './QaView.tsx'

interface QaComposerMode {
  readonly id: 'decisions-qa'
  readonly view: 'qa'
  readonly priority: 10
  readonly reuseInput: true
  placeholder(): string
  send(sessionId: SessionId, text: string, signal: AbortSignal): Promise<SubmitOutcome>
}

/**
 * Register the Q&A view, and the chat composer's Q&A mode that asks a question from it, for the plugin lifetime.
 * @param ctx - the plugin context.
 * @param deps - the shared data sources, actions and extension points.
 */
export const mountQaArea: AreaMount = (ctx, deps) => {
  const t = ctx.locale.bind('decisions')
  const openFile = createOpenFile(ctx)
  const pendingAsks = createPendingAsksStore()
  ctx.effect(() => deps.catalog.state.subscribe(() => {
    pendingAsks.reconcile(deps.catalog.state.getSnapshot())
  }), 'decisions qa: reconcile pending asks')
  const extensionHooks = {
    toolbar: deps.extensions.toolbar.entries,
    panels: deps.extensions.panels.entries,
  }
  const titleFor = (sessionId: SessionId): QaViewInjected['hooks']['title'] => ({
    getSnapshot: () => ctx.sessions.list.getSnapshot().byId[sessionId]?.title ?? '',
    subscribe: listener => ctx.sessions.list.subscribe(listener),
  })
  ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: 'qa',
    order: VIEW_ORDER.qa,
    locale: 'decisions',
    label: () => t('view.qa'),
    inject: (sessionId: SessionId): QaViewInjected => ({
      hooks: {
        catalog: deps.catalog.state,
        bodies: deps.bodies.of(sessionId),
        title: titleFor(sessionId),
        ...extensionHooks,
        archive: deps.archives.of({ kind: 'qa', sessionId }),
        pendingAsks: pendingAsks.of(sessionId),
      },
      openFile: openFile(sessionId),
      openExternalLink: (url) => { window.open(url, '_blank', 'noopener,noreferrer') },
      requests: deps.actions,
      refresh: () => { deps.bodies.refresh(sessionId) },
      openArchive: () => { deps.archives.open({ kind: 'qa', sessionId }) },
      closeArchive: () => { deps.archives.close({ kind: 'qa', sessionId }) },
      moreArchive: () => { deps.archives.more({ kind: 'qa', sessionId }) },
      restoreArchive: itemId => deps.archives.restore({ kind: 'qa', sessionId }, itemId),
    }),
  }, QaView))
  const modes: { register?: unknown } | undefined = Reflect.get(ctx.conversation, 'composerModes')
  if (typeof modes?.register !== 'function') return
  const register = modes.register as (mode: QaComposerMode) => () => void
  try {
    ctx.effect(() => register({
      id: 'decisions-qa',
      view: 'qa',
      priority: 10,
      reuseInput: true,
      placeholder: () => t('qa.composer.placeholder'),
      send: async (sessionId, text) => {
        const baseline = maxLiveQaNumber(deps.catalog.state.getSnapshot(), sessionId)
        const outcome = await askQuestion(deps.actions, sessionId, text, t)
        if (outcome.kind === 'success') pendingAsks.add(sessionId, text, baseline)
        return outcome
      },
    }), 'decisions qa: composer mode')
  } catch (_error: unknown) {
    ctx.logger.warn(`decisions: could not register the Q&A composer input; continuing without it: ${String(_error)}`)
  }
}
