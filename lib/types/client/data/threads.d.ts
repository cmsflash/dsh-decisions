/** Item bodies per thread over `decisions/thread`. */
import type { Context } from '@deepseek-ai/cordis';
import type { CatalogSource, DecisionsActions, ThreadBodies } from '../contract.ts';
/**
 * Create the per-thread body cache.
 * @param ctx - a context in which `remote.decisions` is mounted.
 * @param catalog - the catalog whose summaries say when a thread's bodies are stale.
 * @returns the bodies of threads whose view or page row is open.
 */
export declare function createThreadBodies(ctx: Context, catalog: CatalogSource, actions?: DecisionsActions): ThreadBodies;
//# sourceMappingURL=threads.d.ts.map