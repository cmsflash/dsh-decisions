/** One thin function per request of the `decisions` Remote. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '../../host/remote-contribution.ts'
import type { DecisionsActions } from '../contract.ts'
import { createImageSupport } from './images.ts'

/**
 * Bind the view actions to the `decisions` Remote.
 * @param ctx - a context in which `remote.decisions` is mounted.
 * @returns the actions the views call; each resolves to the request's `RemoteResult` and never rejects for a Host failure.
 */
export function createActions(ctx: Context): DecisionsActions {
  const remote = ctx.remote.decisions
  let archiveSupported = false
  let archivedSupported = false
  return {
    images: createImageSupport(ctx),
    get archiveSupported() { return archiveSupported },
    set archiveSupported(value) { archiveSupported = value },
    get archivedSupported() { return archivedSupported },
    set archivedSupported(value) { archivedSupported = value },
    archive: async (request) => {
      const result = await remote.archive(request)
      if (!result.ok) {
        archiveSupported = false
        archivedSupported = false
      }
      return result
    },
    archiveEntry: request => remote.archiveEntry(request),
    archived: async (request) => {
      const result = await remote.archived(request)
      if (!result.ok) {
        archiveSupported = false
        archivedSupported = false
      }
      return result
    },
    archivedCount: async (request) => {
      const result = await remote.archivedCount(request)
      if (!result.ok) {
        archiveSupported = false
        archivedSupported = false
      }
      return result
    },
    restore: request => remote.restore(request),
    answer: request => remote.answer(request),
    cancelAnswer: request => remote.cancelAnswer(request),
    followUp: request => remote.followUp(request),
    ask: request => remote.ask(request),
    markSeen: sessionId => remote.markSeen(sessionId),
    enable: sessionId => remote.enable(sessionId),
  }
}
