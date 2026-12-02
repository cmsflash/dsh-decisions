/** Whether the user has spoken in a thread since a given time, read from the thread's own log. */
import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { Instant } from './types.ts';
/**
 * Tell whether a message of the user's own reached a thread after a time.
 * @param ctx - the plugin context, with the session query service.
 * @param agent - the thread's live agent.
 * @param since - the time; a message logged at or before it does not count.
 * @returns whether the thread's events hold a user message after `since` that this plugin did not deliver: an answer, a
 * follow-up or a stop order sent from a view does not count. The thread's stored log is read, so the answer is the same
 * after a Host restart.
 */
export declare function userSpokeSince(ctx: Context, agent: Agent, since: Instant): Promise<boolean>;
//# sourceMappingURL=user-messages.d.ts.map