/** Registers the nine tools with the one condition that declares them to a thread. */
import type { Context } from '@deepseek-ai/cordis';
import type { ToolDeps } from './deps.ts';
export type { ToolDeps } from './deps.ts';
/**
 * Register the tools for the lifetime of the plugin context. They are declared only to a top-level thread whose
 * record is enabled, so a thread that keeps no decisions pays no prompt tokens: the registry is included once, and
 * an agent's own set of the tools is filled when its thread turns enabled.
 * @param ctx - the plugin context that owns the registrations.
 * @param deps - the store and resolved settings.
 */
export declare function registerTools(ctx: Context, deps: ToolDeps): void;
//# sourceMappingURL=index.d.ts.map