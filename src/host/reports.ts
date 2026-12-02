/** Read-only access to the open items of a thread's descendants. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-session-query'
import type {} from '@deepseek-ai/dsh-workspace'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { renderList } from './render.ts'
import type { ItemRecord } from './types.ts'
import type { ToolDeps } from './tools/deps.ts'

/** Explanation when a composition cannot supply the links between a Manager and its Reports. */
export const REPORTS_UNAVAILABLE = 'Thread nesting is not available in this composition, so report items cannot be read.'

/**
 * List every descendant of one Manager from the Workspace registry's child-to-parent links.
 * @param ctx - plugin context; a composition without a registry has no descendants.
 * @param sessionId - the Manager whose descendants are wanted.
 * @returns descendant ids in registry order, each once; parent cycles terminate the walk.
 */
export function reportSessionIds(ctx: Context, sessionId: SessionId): SessionId[] {
  const parents = ctx.get('workspaceRegistry')?.sessionParents ?? {}
  const descendants: SessionId[] = []
  for (const child of Object.keys(parents) as SessionId[]) {
    if (child === sessionId) continue
    const seen = new Set<SessionId>()
    let current: SessionId | undefined = child
    while (current !== undefined && !seen.has(current)) {
      if (current === sessionId) {
        descendants.push(child)
        break
      }
      seen.add(current)
      current = parents[current]
    }
  }
  return descendants
}

function open(item: ItemRecord): boolean {
  return item.kind !== 'log' && (item.state === 'open' || item.state === 'live')
}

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
export async function readReportItems(
  deps: ToolDeps, sessionId: SessionId, signal: AbortSignal, kind: ItemRecord['kind'] | undefined, offset: number, limit: number,
): Promise<{ readonly text: string; readonly total: number }> {
  const ids = reportSessionIds(deps.ctx, sessionId)
  const titles = await deps.ctx.sessionQuery.readTitleSnapshots(ids, signal)
  const titleById = new Map(titles.map(result => [result.sessionId,
    result.status === 'fulfilled' ? result.value.title?.title ?? result.sessionId : result.sessionId]))
  const rows: { readonly sessionId: SessionId; readonly item: ItemRecord }[] = []
  for (const id of ids) {
    for (const item of deps.store.items(id)) {
      if (open(item) && (kind === undefined || item.kind === kind)) rows.push({ sessionId: id, item })
    }
  }
  const page = rows.slice(offset, offset + limit)
  const text = page.map(({ sessionId, item }) => {
    const line = renderList([item], deps.store.threadOrDefault(item.sessionId), deps.timeZone)
    return `${titleById.get(sessionId) ?? sessionId} ${line}`
  }).join('\n')
  return { text, total: rows.length }
}
