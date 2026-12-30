/** One thin function per request of the `decisions` Remote. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '../../host/remote-contribution.ts'
import type { ArchiveSource, DecisionsActions } from '../contract.ts'
import { createImageSupport } from './images.ts'
import { createReadAloudSupport } from './read-aloud.ts'

/**
 * Bind the view actions to the `decisions` Remote.
 * @param ctx - a context in which `remote.decisions` is mounted.
 * @param archives - the current connection's archive support, independent of individual request outcomes.
 * @returns the actions the views call; each resolves to the request's `RemoteResult` and never rejects for a Host failure.
 */
export function createActions(ctx: Context, archives: Pick<ArchiveSource, 'supported'>): DecisionsActions {
  const remote = ctx.remote.decisions
  return {
    images: createImageSupport(ctx),
    readAloud: createReadAloudSupport(ctx),
    get archiveSupported() { return archives.supported },
    archive: request => remote.archive(request),
    archiveEntry: request => remote.archiveEntry(request),
    archived: request => remote.archived(request),
    archivedCount: request => remote.archivedCount(request),
    restore: request => remote.restore(request),
    answer: request => remote.answer(request),
    cancelAnswer: request => remote.cancelAnswer(request),
    followUp: request => remote.followUp(request),
    ask: request => remote.ask(request),
    drop: request => remote.drop(request),
    sendChat: request => remote.sendChat(request),
    transcribe: request => remote.transcribe(request),
    agents: request => remote.agents(request),
    markSeen: sessionId => remote.markSeen(sessionId),
    enable: sessionId => remote.enable(sessionId),
  }
}
