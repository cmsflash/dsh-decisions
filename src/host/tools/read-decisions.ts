/** The `read_decisions` tool. */
import { defineTool, type InferArgs, type ToolDefinition, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { renderItem, renderList } from '../render.ts'
import { readReportItems, REPORTS_UNAVAILABLE } from '../reports.ts'
import type { ItemRecord } from '../types.ts'
import { textOutput, type ToolDeps } from './deps.ts'
import { finish, guardCaller, invalid, requireItem } from './shared.ts'

/** Name the model calls the tool by. */
export const READ_DECISIONS = 'read_decisions'

const DESCRIPTION = 'List decisions, questions and logged calls with their ids, or read one in full.'

const parameters = {
  id: { type: 'string', description: 'Returns that item in full, in the layout the user sees.' },
  state: { type: 'string', enum: ['open', 'answered', 'closed', 'all'], description: '`open` (default), `answered`, `closed` or `all`.' },
  kind: { type: 'string', enum: ['decision', 'qa', 'log'], description: '`decision`, `qa` or `log`.' },
  scope: { type: 'string', enum: ['own', 'reports'], description: '`own` (default), or `reports`: open items of threads nested under this one, read only.' },
  limit: { type: 'integer', description: 'Page size (default 20, at most 50).' },
  cursor: { type: 'string', description: 'The cursor from the previous page.' },
} as const

type Args = InferArgs<typeof parameters>
type State = NonNullable<Args['state']>

const DEFAULT_LIMIT = 20
const MAX_LIMIT = 50

const IN_STATE: Record<State, (item: ItemRecord) => boolean> = {
  open: item => item.kind !== 'log' && (item.state === 'open' || item.state === 'live'),
  answered: item => item.kind === 'decision' && item.state === 'answered',
  closed: item => item.kind !== 'log' && (item.state === 'closed' || item.state === 'dropped'),
  all: () => true,
}

function offsetOf(cursor: string | undefined): number {
  if (cursor === undefined) return 0
  return /^[1-9]\d*$/u.test(cursor) ? Number(cursor) : invalid('cursor is not one read_decisions returned. Omit it to start from the first item.')
}

async function read(deps: ToolDeps, args: Args, exec: ToolRunContext): Promise<{ text: string }> {
  const { store, timeZone } = deps
  const sessionId = guardCaller(deps, exec, READ_DECISIONS).id
  const done = (text: string): Promise<{ text: string }> => finish(store, sessionId, text, timeZone)
  if (args.scope === 'reports') {
    if (deps.ctx.get('workspaceRegistry') === undefined) return await done(REPORTS_UNAVAILABLE)
    const offset = offsetOf(args.cursor)
    const limit = Math.min(Math.max(args.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT)
    const result = await readReportItems(deps, sessionId, exec.signal, args.kind, offset, limit)
    if (result.total === 0) return await done('No open items in nested threads.')
    if (result.text === '') return await done(`No items from ${offset + 1} on; ${result.total} match.`)
    const end = Math.min(offset + limit, result.total)
    const more = end < result.total ? `\nMore: call read_decisions again with cursor "${end}".` : ''
    return await done(`Report items ${offset + 1} to ${end} of ${result.total}.\n${result.text}${more}`)
  }
  const thread = store.threadOrDefault(sessionId)
  if (args.id !== undefined) return await done(renderItem(requireItem(store, sessionId, args.id).item, thread, timeZone))
  const state = args.state ?? 'open'
  // Log entries have no state: they are listed when asked for by kind or with `all`.
  const matches = (state === 'open' ? store.items(sessionId) : store.readableItems(sessionId))
    .filter(item => args.kind === undefined ? IN_STATE[state](item) : item.kind === args.kind && (item.kind === 'log' || IN_STATE[state](item)))
  const offset = offsetOf(args.cursor)
  const page = matches.slice(offset, offset + Math.min(Math.max(args.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT))
  if (page.length === 0) {
    return await done(matches.length === 0 ? 'No items match in this thread.' : `No items from ${offset + 1} on; ${matches.length} match.`)
  }
  const end = offset + page.length
  const more = end < matches.length ? `\nMore: call read_decisions again with cursor "${end}".` : ''
  return await done(`Items ${offset + 1} to ${end} of ${matches.length}.\n${renderList(page, thread, timeZone)}${more}`)
}

/**
 * Define `read_decisions`.
 * @param deps - the store, the plugin context and resolved settings.
 * @returns the tool definition.
 */
export function readDecisionsTool(deps: ToolDeps): ToolDefinition {
  return defineTool({
    name: READ_DECISIONS,
    description: DESCRIPTION,
    parameters,
    output: textOutput,
    execute: (args, exec) => read(deps, args, exec),
  })
}
