/** One thin function per request of the `decisions` Remote. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@dsh-external/dsh-decisions/remote'
import type { DecisionsActions } from '../contract.ts'

/**
 * Bind the view actions to the `decisions` Remote.
 * @param ctx - a context in which `remote.decisions` is mounted.
 * @returns the actions the views call; each resolves to the request's `RemoteResult` and never rejects for a Host failure.
 */
export function createActions(ctx: Context): DecisionsActions {
  const remote = ctx.remote.decisions
  return {
    answer: request => remote.answer(request),
    cancelAnswer: request => remote.cancelAnswer(request),
    followUp: request => remote.followUp(request),
    ask: request => remote.ask(request),
    markSeen: sessionId => remote.markSeen(sessionId),
    enable: sessionId => remote.enable(sessionId),
  }
}
