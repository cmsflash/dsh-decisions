/** One thin function per request of the `decisions` Remote. */
import type { Context } from '@deepseek-ai/cordis';
import type { ArchiveSource, DecisionsActions } from '../contract.ts';
/**
 * Bind the view actions to the `decisions` Remote.
 * @param ctx - a context in which `remote.decisions` is mounted.
 * @param archives - the current connection's archive support, independent of individual request outcomes.
 * @returns the actions the views call; each resolves to the request's `RemoteResult` and never rejects for a Host failure.
 */
export declare function createActions(ctx: Context, archives: Pick<ArchiveSource, 'supported'>): DecisionsActions;
//# sourceMappingURL=actions.d.ts.map