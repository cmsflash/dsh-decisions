/** Bind generated Remote descriptors to the source-tested browser lifecycle. */
import type { Context } from '@deepseek-ai/cordis'
import remote from '@dsh-external/dsh-decisions/remote'
import { mountDecisions } from './mount.ts'
export { inject } from './mount.ts'

/**
 * Mount the Decisions and Q&A views and their Remote.
 * @param ctx - Client plugin context.
 * @returns disposer for every contribution.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  return await mountDecisions(ctx, remote)
}
