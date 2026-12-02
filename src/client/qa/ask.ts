/** What the chat composer sends while the Q&A view is shown: a question for the thread to record. */
import type { SubmitOutcome } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { DecisionsActions } from '../contract.ts'
import { browserTimeZone } from '../shared/timeZone.ts'

/**
 * Hand the typed text to the thread as a question.
 * @param actions - the requests of the `decisions` Remote.
 * @param sessionId - the thread whose Q&A view is shown.
 * @param text - the text exactly as typed.
 * @param t - the `decisions` namespace translator.
 * @returns `success` once the thread has the message, which clears the composer; otherwise `error` with the line the
 * composer shows, and the text stays. The view shows the question when the thread records it.
 */
export async function askQuestion(
  actions: Pick<DecisionsActions, 'ask'>, sessionId: SessionId, text: string, t: TranslateNS<'decisions'>,
): Promise<SubmitOutcome> {
  try {
    const result = await actions.ask({ sessionId, text, from: 'view', clientTimeZone: browserTimeZone() })
    if (result.ok && result.value.outcome === 'sent') return { kind: 'success' }
    return { kind: 'error', text: t(result.ok && result.value.outcome === 'archived' ? 'qa.archived' : 'qa.sendFailed') }
  } catch {
    return { kind: 'error', text: t('qa.sendFailed') }
  }
}
