/** Read-only access to the open items of a thread's descendants. */
import type { Context } from '@deepseek-ai/cordis';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { ItemRecord } from './types.ts';
import type { ToolDeps } from './tools/deps.ts';
/** Explanation when a composition cannot supply the links between a Manager and its Reports. */
export declare const REPORTS_UNAVAILABLE = "Thread nesting is not available in this composition, so report items cannot be read.";
/**
 * List every descendant of one Manager from the Workspace registry's child-to-parent links.
 * @param ctx - plugin context; a composition without a registry has no descendants.
 * @param sessionId - the Manager whose descendants are wanted.
 * @returns descendant ids in registry order, each once; parent cycles terminate the walk.
 */
export declare function reportSessionIds(ctx: Context, sessionId: SessionId): SessionId[];
/**
 * Render the open decisions and live question families of every nested Report, prefixed by thread title.
 * @param deps - store, Workspace registry and session-title reader of the plugin.
 * @param sessionId - the Manager whose Reports are read.
 * @param signal - cancellation of the calling tool.
 * @param kind - optional item-kind filter; logged calls have no open state and therefore return no rows.
 * @param offset - zero-based first row.
 * @param limit - maximum rows returned.
 * @returns report rows and the total before paging.
 */
export declare function readReportItems(deps: ToolDeps, sessionId: SessionId, signal: AbortSignal, kind: ItemRecord['kind'] | undefined, offset: number, limit: number): Promise<{
    readonly text: string;
    readonly total: number;
}>;
//# sourceMappingURL=reports.d.ts.map