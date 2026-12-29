/** Contributions of the thread-level On the Go area. */
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { VIEW_ORDER, type AreaMount } from '../contract.ts'
import { ComposerVoiceInput, type ComposerVoiceInputInjected } from '../shared/ComposerVoiceInput.tsx'
import { createOpenFile } from '../shared/openFile.ts'
import { OnTheGoView, type OnTheGoViewInjected } from './OnTheGoView.tsx'

/**
 * Register the thread-level On the Go conversation view tab and composer dictation activity for the plugin lifetime.
 * @param ctx - plugin context.
 * @param deps - shared data sources and actions.
 */
export const mountOnTheGoArea: AreaMount = (ctx, deps) => {
  const t = ctx.locale.bind('decisions')
  const openFile = createOpenFile(ctx)
  ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: 'on-the-go',
    order: VIEW_ORDER['on-the-go'],
    locale: 'decisions',
    label: () => t('view.onTheGo'),
    inject: (sessionId: SessionId): OnTheGoViewInjected => ({
      hooks: {
        catalog: deps.catalog.state,
        bodies: deps.bodies.of(sessionId),
      },
      openFile: openFile(sessionId),
      openExternalLink: (url) => { window.open(url, '_blank', 'noopener,noreferrer') },
      requests: deps.actions,
    }),
  }, OnTheGoView))
  const voiceInjected: ComposerVoiceInputInjected = {
    transcribe: deps.actions.transcribe!,
    onStartDictation: () => { deps.actions.readAloud?.pauseAll?.() },
  }
  ctx.slots.inject('conversation.input.activity', () => ctx.slots.register({
    name: 'conversation.input.activity',
    priority: 100,
    locale: 'decisions',
    inject: () => voiceInjected,
  }, ComposerVoiceInput))
}
