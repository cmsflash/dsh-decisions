/** Registers the nine tools and automatic skill loading for human-facing threads. */
import type { Context } from '@deepseek-ai/cordis';
import type { ToolDeps } from './deps.ts';
export type { ToolDeps } from './deps.ts';
/**
 * Register the tools for the lifetime of the plugin context. They are declared automatically to every human-facing
 * top-level thread (un-nested threads and detached Reports) and to any attached Report that loads the skill or is
 * switched on from a view, while staying hidden from subagents and unenabled attached Reports.
 * @param ctx - the plugin context that owns the registrations.
 * @param deps - the store and resolved settings.
 */
export declare function registerTools(ctx: Context, deps: ToolDeps): void;
//# sourceMappingURL=index.d.ts.map