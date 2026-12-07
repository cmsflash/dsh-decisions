import type { ScopeKey } from '@deepseek-ai/dsh-scope';
import type { ToolDeps } from './deps.ts';
/**
 * Determine which agents see the nine tools, persist enablement when the skill loads, and automatically inject the
 * configured skill into every human-facing top-level thread (un-nested threads and detached Reports) and every
 * already-enabled thread on step entry whenever the skill is not already visible in context.
 * @param deps - the store, the plugin context that owns the listeners, and the skill name.
 * @returns a live visibility predicate checked by the included tool source.
 */
export declare function createToolVisibility(deps: ToolDeps): (scope: ScopeKey) => boolean;
//# sourceMappingURL=enable.d.ts.map