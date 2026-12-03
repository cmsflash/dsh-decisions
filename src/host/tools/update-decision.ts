/** The `update_decision` tool. */
import { defineTool, type InferArgs, type ToolDefinition, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { DecisionsError } from '../errors.ts'
import { archiveMutationSentence, isArchived } from '../archive.ts'
import { formatInstant } from '../time.ts'
import type { DecisionRecord } from '../types.ts'
import { textOutput, type ToolDeps } from './deps.ts'
import { finish, guardCaller, invalid, requireDecision, requireOpen } from './shared.ts'

/** Name the model calls the tool by. */
export const UPDATE_DECISION = 'update_decision'

const DESCRIPTION = 'Record what you do about a decision: the step you are about to take on its answer, the result, a close without an answer, or a reopening.'

const parameters = {
  id: { type: 'string', required: true, description: 'Id of the decision, such as D3.' },
  action: {
    type: 'string', enum: ['acting', 'done', 'close', 'reopen'], required: true,
    description: '`acting`: before the first step that cannot be undone; fails if the answer was retracted. `done`: nothing more is owed on the answer. `close`: the decision ends without an answer. `reopen`: an answered or closed decision is open again.',
  },
  consequence: { type: 'string', required: true, description: 'With `acting` or `done`: what you are about to do or did (commit, link, post). With `close` or `reopen`: why, in a sentence.' },
  reason: { type: 'string', enum: ['moot', 'handed_over', 'withdrawn'], description: 'Required with `close`.' },
} as const

type Args = InferArgs<typeof parameters>
type Action = (deps: ToolDeps, item: DecisionRecord, label: string, args: Args) => Promise<string>

function requireText(action: string, name: string, what: string, value: string): string {
  return value.trim() === '' ? invalid(`${action} needs ${name}: ${what}.`) : value
}

/** Refuse `acting` and `done` unless the user's latest answer stands; `done` also settles an answer the user told the thread to stop. */
function requireStandingAnswer(item: DecisionRecord, label: string, action: 'acting' | 'done', timeZone: string): void {
  const cancel = item.answers.at(-1)?.cancel
  if (item.state === 'answered') return
  if (item.state === 'open' && cancel !== undefined) {
    if (action === 'done' && cancel.kind === 'stop') return
    throw new DecisionsError(
      `${label}: the answer was cancelled ${formatInstant(cancel.at, timeZone)}. Do not act on it.`, 'DECISIONS_ANSWER_CANCELLED',
    )
  }
  if (item.state === 'open') throw new DecisionsError(`${label} is open: the user has not answered it.`, 'DECISIONS_NOT_OPEN')
  requireOpen(item, label, timeZone)
}

const ACTIONS: Record<Args['action'], Action> = {
  async acting({ store, timeZone }, item, label, args) {
    requireStandingAnswer(item, label, 'acting', timeZone)
    await store.setConsequence(item.id, 'acting', requireText('acting', 'consequence', 'what you are about to do', args.consequence))
    return `${label}: acting recorded. The answer can no longer be cancelled.`
  },
  async done({ store, timeZone }, item, label, args) {
    requireStandingAnswer(item, label, 'done', timeZone)
    await store.setConsequence(item.id, 'done', requireText('done', 'consequence', 'what you did', args.consequence))
    return item.state === 'open' ? `${label}: done. The user's cancel came too late and is marked so.` : `${label}: done.`
  },
  async close({ store, timeZone }, item, label, args) {
    requireOpen(item, label, timeZone)
    if (args.reason === undefined) invalid('close needs reason: moot, handed_over or withdrawn.')
    await store.closeDecision(item.id, args.reason, requireText('close', 'consequence', 'why, in a sentence', args.consequence))
    return `${label}: closed (${args.reason}).`
  },
  async reopen({ store, timeZone }, item, label, args) {
    if (item.state === 'open') throw new DecisionsError(`${label} is already open.`, 'DECISIONS_NOT_OPEN')
    if (item.state === 'dropped') requireOpen(item, label, timeZone)
    await store.reopenDecision(item.id, requireText('reopen', 'consequence', 'why, in a sentence', args.consequence))
    return `${label}: open again.`
  },
}

async function update(deps: ToolDeps, args: Args, exec: ToolRunContext): Promise<{ text: string }> {
  const sessionId = guardCaller(deps, exec, UPDATE_DECISION).id
  const { item, label } = requireDecision(deps.store, sessionId, args.id, true)
  if (isArchived(item)) {
    if (args.action === 'reopen' && (item.archivedReason === 'done' || item.archivedReason === 'closed')) {
      await deps.store.restore(item.id, 'thread')
      return await finish(deps.store, sessionId, `${label}: open again.`, deps.timeZone)
    }
    if (args.action === 'done' && item.archivedReason === 'done') return await finish(deps.store, sessionId, `${label}: done.`, deps.timeZone)
    if (args.action === 'close' && item.archivedReason === 'closed') return await finish(deps.store, sessionId, `${label}: closed (${item.closeReason}).`, deps.timeZone)
    throw new DecisionsError(archiveMutationSentence(label, item.archivedReason), 'DECISIONS_ARCHIVED')
  }
  return await finish(deps.store, sessionId, await ACTIONS[args.action](deps, item, label, args), deps.timeZone)
}

/**
 * Define `update_decision`.
 * @param deps - the store, the plugin context and resolved settings.
 * @returns the tool definition.
 */
export function updateDecisionTool(deps: ToolDeps): ToolDefinition {
  return defineTool({
    name: UPDATE_DECISION,
    description: DESCRIPTION,
    parameters,
    output: textOutput,
    execute: (args, exec) => update(deps, args, exec),
  })
}
